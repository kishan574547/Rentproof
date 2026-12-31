import { Router } from "express";
import { z } from "zod";
import { getDb } from "../lib/firebase";
import { getProfile } from "../lib/access";
import { parseBody, assertNoSensitiveData } from "../lib/validate";
import { asyncHandler } from "../lib/asyncHandler";
import { audit } from "../lib/audit";
import { notifyUser } from "../lib/notify";
import { forbidden, conflict } from "../lib/errors";
import { requireAuth } from "../middleware/auth";
import { tenancyCtx, loadItem } from "./checklist";
import type { Response as ItemResponse, Tenancy, ItemComment } from "@rentproof/shared";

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
    message: "Disputing an item requires a comment explaining the issue",
    path: ["note"],
  });

const commentSchema = z.object({
  text: z.string().trim().min(1, "Comment cannot be empty").max(500),
  phase: z.enum(["move_in", "comparison"]).default("move_in"),
});

type RespDoc = ItemResponse & { id: string };

/** Latest response per item for a given reviewer. */
function latestByItem(docs: FirebaseFirestore.QueryDocumentSnapshot[]): Map<string, RespDoc> {
  const map = new Map<string, RespDoc>();
  for (const d of docs) {
    const r = { id: d.id, ...(d.data() as Omit<ItemResponse, "id">) } as RespDoc;
    const cur = map.get(r.itemId);
    if (!cur || r.seq > cur.seq) map.set(r.itemId, r);
  }
  return map;
}

function isCurrentAcceptance(resp: RespDoc | undefined, itemUpdatedAt?: string): boolean {
  if (!resp || resp.status !== "accepted") return false;
  if (!itemUpdatedAt) return true;
  return resp.createdAt >= itemUpdatedAt;
}

function isActiveUnresolvedDispute(resp: RespDoc | undefined, itemUpdatedAt?: string): boolean {
  if (!resp || resp.status !== "disputed") return false;
  if (!itemUpdatedAt) return true;
  return resp.createdAt >= itemUpdatedAt;
}

async function notifyBothOnLock(tenancy: Tenancy & { id: string }): Promise<void> {
  await Promise.all([
    notifyUser({
      userId: tenancy.tenantId,
      tenancyId: tenancy.id,
      type: "success",
      title: `Move-in record locked for ${tenancy.propertyLabel}`,
      message: "All move-in items have been accepted. The move-in record is now permanently locked.",
      actionUrl: `/tenancies/${tenancy.id}/review`,
    }),
    notifyUser({
      userId: tenancy.ownerId,
      tenancyId: tenancy.id,
      type: "success",
      title: `Move-in record locked for ${tenancy.propertyLabel}`,
      message: "You accepted all move-in items. Both sides now share a permanently locked move-in record.",
      actionUrl: `/tenancies/${tenancy.id}/review`,
    }),
  ]);
}

/**
 * POST /api/items/:itemId/respond — OWNER accepts or disputes one move-in item.
 * Responses are append-only (seq increments). When all items are accepted,
 * the record locks permanently and both owner and tenant are notified.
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
    if (["move_in_locked", "move_out_open", "deductions_open", "settled"].includes(ctx.tenancy.status)) {
      throw conflict("This record is locked and can no longer change", "LOCKED");
    }
    if (!["awaiting_owner_review", "move_in_disputed"].includes(ctx.tenancy.status)) {
      throw conflict("The checklist has not been submitted for review yet", "REVIEW_NOT_OPEN");
    }

    const input = parseBody(respondSchema, req.body);
    assertNoSensitiveData(input.note);
    const db = getDb();
    const now = new Date().toISOString();

    const prior = await db
      .collection("responses")
      .where("itemId", "==", item.id)
      .where("reviewerId", "==", uid(req))
      .get();
    const latestMine = latestByItem(prior.docs).get(item.id);

    // While tenancy is in move_in_disputed, an item already disputed by the owner
    // awaits tenant correction & resubmit before the owner can re-review that item.
    // Other unreviewed items on the page can still be reviewed immediately.
    if (
      ctx.tenancy.status === "move_in_disputed" &&
      isActiveUnresolvedDispute(latestMine, item.updatedAt)
    ) {
      throw conflict(
        "Waiting for the tenant to update and resubmit this disputed item",
        "REVIEW_NOT_OPEN",
      );
    }

    // Idempotent: accepting an already-accepted item that hasn't been modified since is a no-op.
    if (input.action === "accept" && isCurrentAcceptance(latestMine, item.updatedAt)) {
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

    await audit(
      item.tenancyId,
      uid(req),
      `item.${input.action === "accept" ? "accepted" : "disputed"}`,
      "item",
      item.id,
      {
        name: item.name,
        note: input.note,
      },
    );

    const [itemsSnap, ownerRespSnap] = await Promise.all([
      db.collection("items").where("tenancyId", "==", item.tenancyId).get(),
      db
        .collection("responses")
        .where("tenancyId", "==", item.tenancyId)
        .where("reviewerRole", "==", "owner")
        .get(),
    ]);
    const latestOwner = latestByItem(ownerRespSnap.docs);
    const allAccepted =
      itemsSnap.size > 0 &&
      itemsSnap.docs.every((d) =>
        isCurrentAcceptance(latestOwner.get(d.id), d.data().updatedAt as string | undefined),
      );
    const anyDisputed = itemsSnap.docs.some((d) => latestOwner.get(d.id)?.status === "disputed");

    const tenancyRef = db.collection("tenancies").doc(item.tenancyId);
    if (allAccepted) {
      await tenancyRef.update({
        status: "move_in_locked",
        lockedAt: now,
        updatedAt: now,
      } satisfies Partial<Tenancy>);
      await audit(item.tenancyId, uid(req), "tenancy.locked", "tenancy", item.tenancyId, {});
      await notifyBothOnLock(ctx.tenancy);
      return res.json({ ok: true, locked: true });
    }

    await tenancyRef.update({
      status: anyDisputed ? "move_in_disputed" : "awaiting_owner_review",
      updatedAt: now,
    });

    if (input.action === "dispute") {
      await notifyUser({
        userId: ctx.tenancy.tenantId,
        tenancyId: item.tenancyId,
        type: "warning",
        title: `Item disputed: ${item.name}`,
        message: `Owner disputed "${item.name}"${input.note ? `: ${input.note}` : ""}. Update the photo or details, add a comment, and resubmit.`,
        actionUrl: `/tenancies/${item.tenancyId}/checklist`,
      });
    }

    res.json({ ok: true, locked: false, disputed: anyDisputed });
  }),
);

/**
 * POST /api/tenancies/:id/accept-all-reviewed — [Accept all reviewed].
 * Owner accepts all non-disputed items in a single atomic batch. If no
 * disputed items remain, locks the move-in record and notifies both sides.
 */
reviewRouter.post(
  "/tenancies/:id/accept-all-reviewed",
  requireAuth,
  asyncHandler(async (req, res) => {
    const ctx = await tenancyCtx(req.params.id, uid(req));

    if (ctx.role !== "owner") {
      throw forbidden("Only the owner reviews the move-in checklist");
    }
    if (["move_in_locked", "move_out_open", "deductions_open", "settled"].includes(ctx.tenancy.status)) {
      throw conflict("This record is locked and can no longer change", "LOCKED");
    }
    if (!["awaiting_owner_review", "move_in_disputed"].includes(ctx.tenancy.status)) {
      throw conflict("The checklist has not been submitted for review yet", "REVIEW_NOT_OPEN");
    }

    const db = getDb();
    const [itemsSnap, ownerRespSnap] = await Promise.all([
      db.collection("items").where("tenancyId", "==", ctx.tenancy.id).get(),
      db
        .collection("responses")
        .where("tenancyId", "==", ctx.tenancy.id)
        .where("reviewerRole", "==", "owner")
        .get(),
    ]);

    if (itemsSnap.empty) {
      throw conflict("No items in checklist to accept", "CHECKLIST_EMPTY");
    }

    const maxSeqByItem = new Map<string, number>();
    for (const d of ownerRespSnap.docs) {
      const r = d.data();
      if (r.reviewerId === uid(req)) {
        const cur = maxSeqByItem.get(r.itemId) ?? -1;
        maxSeqByItem.set(r.itemId, Math.max(cur, Number(r.seq ?? 0)));
      }
    }
    const latestOwner = latestByItem(ownerRespSnap.docs);

    const now = new Date().toISOString();
    const batch = db.batch();
    let acceptedNow = 0;
    let disputedRemaining = 0;

    for (const d of itemsSnap.docs) {
      const itemData = d.data();
      const updatedAt = itemData.updatedAt as string | undefined;
      const latest = latestOwner.get(d.id);

      // Keep actively disputed items disputed until the tenant updates & resubmits
      if (latest?.status === "disputed" && (ctx.tenancy.status === "move_in_disputed" || isActiveUnresolvedDispute(latest, updatedAt))) {
        disputedRemaining++;
        continue;
      }

      if (isCurrentAcceptance(latest, updatedAt)) {
        continue;
      }

      const nextSeq = (maxSeqByItem.get(d.id) ?? -1) + 1;
      maxSeqByItem.set(d.id, nextSeq);
      const docId = `${d.id}_${uid(req)}_${nextSeq}`;
      batch.set(db.collection("responses").doc(docId), {
        tenancyId: ctx.tenancy.id,
        itemId: d.id,
        roomId: String(itemData.roomId ?? ""),
        reviewerId: uid(req),
        reviewerRole: "owner",
        status: "accepted",
        seq: nextSeq,
        createdAt: now,
        updatedAt: now,
      } satisfies Omit<ItemResponse, "id">);
      acceptedNow++;
    }

    const shouldLock = disputedRemaining === 0;
    const tenancyRef = db.collection("tenancies").doc(ctx.tenancy.id);

    if (shouldLock) {
      batch.update(tenancyRef, {
        status: "move_in_locked",
        lockedAt: now,
        updatedAt: now,
      });
    } else {
      batch.update(tenancyRef, {
        status: "move_in_disputed",
        updatedAt: now,
      });
    }

    await batch.commit();

    if (acceptedNow > 0) {
      await audit(ctx.tenancy.id, uid(req), "checklist.accepted_all_reviewed", "tenancy", ctx.tenancy.id, {
        acceptedCount: acceptedNow,
        locked: shouldLock,
      });
    }

    if (shouldLock) {
      await audit(ctx.tenancy.id, uid(req), "tenancy.locked", "tenancy", ctx.tenancy.id, {});
      await notifyBothOnLock(ctx.tenancy);
    }

    res.json({
      ok: true,
      acceptedCount: acceptedNow,
      locked: shouldLock,
      disputedRemaining,
    });
  }),
);

/**
 * POST /api/items/:itemId/comments — append-only comment on an item
 * during move-in review/resubmit (phase="move_in") or move-out comparison (phase="comparison").
 */
reviewRouter.post(
  "/items/:itemId/comments",
  requireAuth,
  asyncHandler(async (req, res) => {
    const item = await loadItem(req.params.itemId);
    const ctx = await tenancyCtx(item.tenancyId, uid(req));
    const input = parseBody(commentSchema, req.body);
    assertNoSensitiveData(input.text);

    if (input.phase === "move_in") {
      if (["move_in_locked", "move_out_open", "deductions_open", "settled", "cancelled"].includes(ctx.tenancy.status)) {
        throw conflict("Move-in record is locked; move-in comments can no longer be added", "LOCKED");
      }
    } else {
      if (!["move_in_locked", "move_out_open", "deductions_open"].includes(ctx.tenancy.status)) {
        throw conflict("Comparison comments can only be added after move-in is locked", "INVALID_STATE");
      }
    }

    const profile = await getProfile(uid(req));
    const now = new Date().toISOString();
    const ref = getDb()
      .collection("tenancies")
      .doc(item.tenancyId)
      .collection("item_comments")
      .doc();

    const phase: "move_in" | "comparison" = input.phase ?? "move_in";
    const comment: ItemComment = {
      id: ref.id,
      tenancyId: item.tenancyId,
      itemId: item.id,
      phase,
      authorId: uid(req),
      authorRole: ctx.role,
      authorName: profile?.displayName || (ctx.role === "owner" ? "Owner" : "Tenant"),
      text: input.text,
      createdAt: now,
    };

    await ref.set(comment);
    await audit(item.tenancyId, uid(req), "item.commented", "item", item.id, {
      name: item.name,
      phase,
    });

    const otherUid = ctx.role === "owner" ? ctx.tenancy.tenantId : ctx.tenancy.ownerId;
    await notifyUser({
      userId: otherUid,
      tenancyId: item.tenancyId,
      type: "info",
      title: `New comment on ${item.name}`,
      message: `${comment.authorName}: "${input.text.slice(0, 120)}"`,
      actionUrl:
        phase === "comparison"
          ? `/tenancies/${item.tenancyId}/compare`
          : ctx.role === "owner"
            ? `/tenancies/${item.tenancyId}/checklist`
            : `/tenancies/${item.tenancyId}/review`,
    });

    res.status(201).json({ comment });
  }),
);
