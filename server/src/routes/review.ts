import { Router } from "express";
import { z } from "zod";
import { getDb } from "../lib/firebase";
import { parseBody } from "../lib/validate";
import { asyncHandler } from "../lib/asyncHandler";
import { audit } from "../lib/audit";
import { forbidden, conflict } from "../lib/errors";
import { requireAuth } from "../middleware/auth";
import { tenancyCtx, loadItem } from "./checklist";
import type { Response as ItemResponse, Tenancy } from "@rentproof/shared";

export const reviewRouter = Router();

const uid = (req: { user?: { uid: string } }) => req.user!.uid;

const conditionSchema = z.enum(["excellent", "good", "fair", "poor", "damaged"]);

const respondSchema = z
  .object({
    action: z.enum(["accept", "dispute"]),
    note: z.string().trim().max(500).optional(),
    proposedCondition: conditionSchema.optional(),
  })
  .refine((d) => d.action === "accept" || (d.note && d.note.length > 0), {
    message: "A dispute needs a note explaining the issue",
    path: ["note"],
  });

type RespDoc = ItemResponse & { id: string };

/** Latest response per item for a given reviewer role. */
function latestByItem(docs: FirebaseFirestore.QueryDocumentSnapshot[]): Map<string, RespDoc> {
  const map = new Map<string, RespDoc>();
  for (const d of docs) {
    const r = { id: d.id, ...(d.data() as Omit<ItemResponse, "id">) } as RespDoc;
    const cur = map.get(r.itemId);
    if (!cur || r.seq > cur.seq) map.set(r.itemId, r);
  }
  return map;
}

/**
 * POST /api/items/:itemId/respond — the OWNER accepts or disputes one
 * move-in item. Responses are append-only; the newest seq wins.
 * When every item's latest owner response is "accepted", the whole
 * move-in record locks permanently.
 */
reviewRouter.post(
  "/items/:itemId/respond",
  requireAuth,
  asyncHandler(async (req, res) => {
    const item = await loadItem(req.params.itemId);
    const ctx = await tenancyCtx(item.tenancyId, uid(req));

    if (ctx.role !== "owner") {
      throw forbidden("Only the owner reviews the move-in checklist");
    }
    if (ctx.tenancy.status === "move_in_locked") {
      throw conflict("This record is locked and can no longer change", "LOCKED");
    }
    if (ctx.tenancy.status !== "awaiting_owner_review") {
      throw conflict("The checklist is not awaiting review right now", "REVIEW_NOT_OPEN");
    }

    const input = parseBody(respondSchema, req.body);
    const db = getDb();
    const now = new Date().toISOString();

    // Idempotent: accepting an already-accepted item is a no-op.
    const prior = await db
      .collection("responses")
      .where("itemId", "==", item.id)
      .where("reviewerId", "==", uid(req))
      .get();
    const latestMine = latestByItem(prior.docs).get(item.id);
    if (input.action === "accept" && latestMine?.status === "accepted") {
      return res.json({ ok: true, unchanged: true });
    }

    const seq = prior.docs.reduce((max, d) => Math.max(max, (d.data().seq as number) ?? 0), -1) + 1;
    const docId = `${item.id}_${uid(req)}_${seq}`;
    await db.collection("responses").doc(docId).set({
      tenancyId: item.tenancyId,
      itemId: item.id,
      roomId: item.roomId,
      reviewerId: uid(req),
      reviewerRole: "owner",
      status: input.action === "accept" ? "accepted" : "disputed",
      note: input.note,
      proposedCondition: input.action === "dispute" ? input.proposedCondition : undefined,
      seq,
      createdAt: now,
      updatedAt: now,
    } satisfies Omit<ItemResponse, "id">);

    await audit(item.tenancyId, uid(req), `item.${input.action === "accept" ? "accepted" : "disputed"}`, "item", item.id, {
      note: input.note,
    });

    // Recompute: did the owner just accept the LAST outstanding item?
    const [itemsSnap, ownerRespSnap] = await Promise.all([
      db.collection("items").where("tenancyId", "==", item.tenancyId).get(),
      db.collection("responses").where("tenancyId", "==", item.tenancyId).where("reviewerRole", "==", "owner").get(),
    ]);
    const latestOwner = latestByItem(ownerRespSnap.docs);
    const allAccepted =
      itemsSnap.size > 0 &&
      itemsSnap.docs.every((d) => latestOwner.get(d.id)?.status === "accepted");
    const anyDisputed = itemsSnap.docs.some((d) => latestOwner.get(d.id)?.status === "disputed");

    const tenancyRef = db.collection("tenancies").doc(item.tenancyId);
    if (allAccepted) {
      await tenancyRef.update({
        status: "move_in_locked",
        lockedAt: now,
        updatedAt: now,
      } satisfies Partial<Tenancy>);
      await audit(item.tenancyId, uid(req), "tenancy.locked", "tenancy", item.tenancyId, {});
      return res.json({ ok: true, locked: true });
    }

    await tenancyRef.update({
      status: anyDisputed ? "move_in_disputed" : "awaiting_owner_review",
      updatedAt: now,
    });
    res.json({ ok: true, locked: false, disputed: anyDisputed });
  }),
);
