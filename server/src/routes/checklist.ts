import { Router } from "express";
import { z } from "zod";
import { getDb } from "../lib/firebase";
import { requireMembership } from "../lib/access";
import { parseBody, assertNoSensitiveData } from "../lib/validate";
import { asyncHandler } from "../lib/asyncHandler";
import { audit } from "../lib/audit";
import { notifyUser } from "../lib/notify";
import { destroyPhoto, destroyVideo } from "../lib/cloudinary";
import { forbidden, conflict, notFound } from "../lib/errors";
import { requireAuth } from "../middleware/auth";
import type { Room, Item, Tenancy, Role, ItemCondition, ItemComment } from "@rentproof/shared";

export const checklistRouter = Router();

const uid = (req: { user?: { uid: string } }) => req.user!.uid;

/** Statuses where the tenant may still build/edit the move-in checklist. */
export const EDITABLE = new Set(["move_in_open", "move_in_disputed"]);

const conditionSchema = z.enum(["excellent", "good", "fair", "poor", "damaged"]);

export interface Ctx {
  tenancy: Tenancy & { id: string };
  role: Role;
}

export async function tenancyCtx(tenancyId: string, userId: string): Promise<Ctx> {
  const m = await requireMembership(tenancyId, userId);
  return { tenancy: m.tenancy, role: m.role };
}

/** Only the tenant edits the checklist, and only before it locks. */
export function assertTenantEditable(ctx: Ctx) {
  if (ctx.role !== "tenant") {
    throw forbidden("Only the tenant builds the move-in checklist");
  }
  if (!EDITABLE.has(ctx.tenancy.status)) {
    throw conflict("This checklist is locked and can no longer be edited", "CHECKLIST_LOCKED");
  }
}

async function loadRoom(roomId: string) {
  const snap = await getDb().collection("rooms").doc(roomId).get();
  if (!snap.exists) throw notFound("Room not found");
  return { id: snap.id, ...snap.data() } as Room & { id: string };
}

export async function loadItem(itemId: string) {
  const snap = await getDb().collection("items").doc(itemId).get();
  if (!snap.exists) throw notFound("Item not found");
  return { id: snap.id, ...snap.data() } as Item & { id: string };
}

// ── Read: full checklist for a tenancy (any member) ──────────────
checklistRouter.get(
  "/tenancies/:id/checklist",
  requireAuth,
  asyncHandler(async (req, res) => {
    const ctx = await tenancyCtx(req.params.id, uid(req));
    const db = getDb();
    const tenancyRef = db.collection("tenancies").doc(ctx.tenancy.id);

    const [roomsSnap, itemsSnap, photosSnap, responsesSnap, commentsSnap] = await Promise.all([
      db.collection("rooms").where("tenancyId", "==", ctx.tenancy.id).get(),
      db.collection("items").where("tenancyId", "==", ctx.tenancy.id).get(),
      db.collection("photos").where("tenancyId", "==", ctx.tenancy.id).get(),
      db.collection("responses").where("tenancyId", "==", ctx.tenancy.id).get(),
      tenancyRef.collection("item_comments").get(),
    ]);

    // Latest owner response per item (highest seq wins).
    const ownerLatest = new Map<string, Record<string, unknown>>();
    for (const d of responsesSnap.docs) {
      const r = d.data();
      if (r.reviewerRole !== "owner") continue;
      const cur = ownerLatest.get(r.itemId);
      if (!cur || (r.seq ?? 0) > ((cur.seq as number) ?? -1)) ownerLatest.set(r.itemId, r);
    }

    const photosByItem = new Map<
      string,
      {
        id: string;
        phase: "move_in" | "move_out";
        sha256: string;
        contentType: string;
        byteSize: number;
        uploadedAt: string;
        uploadedBy: string;
        duration: number;
        isVideo: boolean;
      }[]
    >();
    for (const d of photosSnap.docs) {
      const p = d.data();
      const list = photosByItem.get(p.itemId) ?? [];
      const contentType = String(p.contentType ?? "image/jpeg");
      list.push({
        id: d.id,
        phase: p.phase === "move_out" ? "move_out" : "move_in",
        sha256: String(p.sha256 ?? ""),
        contentType,
        byteSize: Number(p.byteSize ?? 0),
        uploadedAt: String(p.uploadedAt ?? ""),
        uploadedBy: String(p.uploadedBy ?? ""),
        duration: Number(p.duration ?? 0),
        isVideo: contentType.startsWith("video/"),
      });
      photosByItem.set(p.itemId, list);
    }
    for (const list of photosByItem.values()) {
      list.sort((a, b) => a.uploadedAt.localeCompare(b.uploadedAt));
    }

    const moveInCommentsByItem = new Map<string, ItemComment[]>();
    const comparisonCommentsByItem = new Map<string, ItemComment[]>();
    for (const d of commentsSnap.docs) {
      const c = { id: d.id, ...d.data() } as ItemComment;
      const target = c.phase === "comparison" ? comparisonCommentsByItem : moveInCommentsByItem;
      const list = target.get(c.itemId) ?? [];
      list.push(c);
      target.set(c.itemId, list);
    }
    for (const list of moveInCommentsByItem.values()) {
      list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    }
    for (const list of comparisonCommentsByItem.values()) {
      list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    }

    const itemsByRoom = new Map<string, unknown[]>();
    const sortedItemDocs = [...itemsSnap.docs].sort(
      (a, b) => ((a.data().sortOrder as number) ?? 0) - ((b.data().sortOrder as number) ?? 0),
    );
    for (const d of sortedItemDocs) {
      const item = { id: d.id, ...(d.data() as Omit<Item, "id">) } as Item & { id: string };
      const list = itemsByRoom.get(item.roomId) ?? [];
      const ownerResp = ownerLatest.get(d.id);
      const isStale = Boolean(
        ownerResp &&
          ownerResp.status === "accepted" &&
          item.updatedAt &&
          ownerResp.createdAt &&
          item.updatedAt > String(ownerResp.createdAt),
      );
      list.push({
        ...item,
        photos: photosByItem.get(d.id) ?? [],
        comments: moveInCommentsByItem.get(d.id) ?? [],
        comparisonComments: comparisonCommentsByItem.get(d.id) ?? [],
        latestOwnerResponse: ownerResp
          ? {
              status: isStale ? "needs_re_review" : ownerResp.status,
              note: ownerResp.note ?? null,
              proposedCondition: ownerResp.proposedCondition ?? null,
              createdAt: ownerResp.createdAt,
              stale: isStale,
            }
          : null,
      });
      itemsByRoom.set(item.roomId, list);
    }

    const rooms = roomsSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }) as Room & { id: string })
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((r) => ({ ...r, items: (itemsByRoom.get(r.id) ?? []) as Item[] }));

    res.json({
      tenancy: ctx.tenancy,
      role: ctx.role,
      editable: ctx.role === "tenant" && EDITABLE.has(ctx.tenancy.status),
      rooms,
    });
  }),
);

// ── Rooms ────────────────────────────────────────────────────────
const roomSchema = z.object({ name: z.string().trim().min(1).max(80) });

checklistRouter.post(
  "/tenancies/:id/rooms",
  requireAuth,
  asyncHandler(async (req, res) => {
    const ctx = await tenancyCtx(req.params.id, uid(req));
    assertTenantEditable(ctx);
    const { name } = parseBody(roomSchema, req.body);
    assertNoSensitiveData(name);
    const db = getDb();
    const count = (await db.collection("rooms").where("tenancyId", "==", ctx.tenancy.id).get()).size;
    const ref = db.collection("rooms").doc();
    const room: Omit<Room, "id"> = {
      tenancyId: ctx.tenancy.id,
      name,
      sortOrder: count,
      createdBy: uid(req),
      createdAt: new Date().toISOString(),
    };
    await ref.set(room);
    await audit(ctx.tenancy.id, uid(req), "room.created", "room", ref.id, { name });
    res.status(201).json({ room: { id: ref.id, ...room } });
  }),
);

checklistRouter.patch(
  "/rooms/:roomId",
  requireAuth,
  asyncHandler(async (req, res) => {
    const room = await loadRoom(req.params.roomId);
    const ctx = await tenancyCtx(room.tenancyId, uid(req));
    assertTenantEditable(ctx);
    const { name } = parseBody(roomSchema, req.body);
    assertNoSensitiveData(name);
    await getDb().collection("rooms").doc(room.id).update({ name });
    await audit(room.tenancyId, uid(req), "room.renamed", "room", room.id, { name });
    res.json({ ok: true });
  }),
);

checklistRouter.delete(
  "/rooms/:roomId",
  requireAuth,
  asyncHandler(async (req, res) => {
    const room = await loadRoom(req.params.roomId);
    const ctx = await tenancyCtx(room.tenancyId, uid(req));
    assertTenantEditable(ctx);

    const db = getDb();
    const itemsSnap = await db.collection("items").where("roomId", "==", room.id).get();
    const itemIdSet = new Set(itemsSnap.docs.map((d) => d.id));
    const tenancyPhotosSnap =
      itemIdSet.size > 0
        ? await db.collection("photos").where("tenancyId", "==", room.tenancyId).get()
        : null;
    const matchingPhotos = tenancyPhotosSnap
      ? tenancyPhotosSnap.docs.filter((d) => itemIdSet.has(String(d.data().itemId ?? "")))
      : [];

    const batch = db.batch();
    matchingPhotos.forEach((d) => batch.delete(d.ref));
    itemsSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(db.collection("rooms").doc(room.id));
    await batch.commit();

    // Best-effort private Cloudinary cleanup
    await Promise.all(
      matchingPhotos.map((d) => {
        const p = d.data();
        const pubId = String(p.cloudinaryPublicId ?? "");
        if (!pubId) return Promise.resolve();
        return String(p.contentType ?? "").startsWith("video/")
          ? destroyVideo(pubId)
          : destroyPhoto(pubId);
      }),
    );

    await audit(room.tenancyId, uid(req), "room.deleted", "room", room.id, { name: room.name });
    res.json({ ok: true });
  }),
);

// ── Items ────────────────────────────────────────────────────────
const itemSchema = z.object({
  name: z.string().trim().min(1).max(120),
  condition: conditionSchema,
  note: z.string().trim().max(500).optional(),
});

checklistRouter.post(
  "/rooms/:roomId/items",
  requireAuth,
  asyncHandler(async (req, res) => {
    const room = await loadRoom(req.params.roomId);
    const ctx = await tenancyCtx(room.tenancyId, uid(req));
    assertTenantEditable(ctx);
    const input = parseBody(itemSchema, req.body);
    assertNoSensitiveData(input.name);
    assertNoSensitiveData(input.note);

    const db = getDb();
    const count = (await db.collection("items").where("roomId", "==", room.id).get()).size;
    const ref = db.collection("items").doc();
    const now = new Date().toISOString();
    const item: Omit<Item, "id"> = {
      roomId: room.id,
      tenancyId: ctx.tenancy.id,
      roomName: room.name,
      name: input.name,
      condition: input.condition as ItemCondition,
      note: input.note,
      sortOrder: count,
      createdBy: uid(req),
      createdAt: now,
      updatedAt: now,
    };
    await ref.set(item);
    await audit(ctx.tenancy.id, uid(req), "item.created", "item", ref.id, { name: input.name });
    res.status(201).json({ item: { id: ref.id, ...item, photos: [], comments: [], comparisonComments: [] } });
  }),
);

const itemPatchSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  condition: conditionSchema.optional(),
  note: z.string().trim().max(500).optional(),
});

checklistRouter.patch(
  "/items/:itemId",
  requireAuth,
  asyncHandler(async (req, res) => {
    const item = await loadItem(req.params.itemId);
    const ctx = await tenancyCtx(item.tenancyId, uid(req));
    assertTenantEditable(ctx);
    const patch = parseBody(itemPatchSchema, req.body);
    assertNoSensitiveData(patch.name);
    assertNoSensitiveData(patch.note);
    await getDb()
      .collection("items")
      .doc(item.id)
      .update({ ...patch, updatedAt: new Date().toISOString() });
    await audit(item.tenancyId, uid(req), "item.updated", "item", item.id, {
      name: patch.name ?? item.name,
      fields: Object.keys(patch),
    });
    res.json({ ok: true });
  }),
);

checklistRouter.delete(
  "/items/:itemId",
  requireAuth,
  asyncHandler(async (req, res) => {
    const item = await loadItem(req.params.itemId);
    const ctx = await tenancyCtx(item.tenancyId, uid(req));
    assertTenantEditable(ctx);
    const db = getDb();
    const photosSnap = await db.collection("photos").where("itemId", "==", item.id).get();
    const batch = db.batch();
    photosSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(db.collection("items").doc(item.id));
    await batch.commit();

    await Promise.all(
      photosSnap.docs.map((d) => {
        const p = d.data();
        const pubId = String(p.cloudinaryPublicId ?? "");
        if (!pubId) return Promise.resolve();
        return String(p.contentType ?? "").startsWith("video/")
          ? destroyVideo(pubId)
          : destroyPhoto(pubId);
      }),
    );

    await audit(item.tenancyId, uid(req), "item.deleted", "item", item.id, { name: item.name });
    res.json({ ok: true });
  }),
);

// ── Submit checklist for owner review ────────────────────────────
checklistRouter.post(
  "/tenancies/:id/submit-checklist",
  requireAuth,
  asyncHandler(async (req, res) => {
    const ctx = await tenancyCtx(req.params.id, uid(req));
    // Duplicate submit is harmless — report current state, don't error.
    if (ctx.tenancy.status === "awaiting_owner_review") {
      return res.json({ ok: true, status: "awaiting_owner_review", unchanged: true });
    }
    assertTenantEditable(ctx);

    const db = getDb();
    const [roomsSnap, itemsSnap, responsesSnap] = await Promise.all([
      db.collection("rooms").where("tenancyId", "==", ctx.tenancy.id).get(),
      db.collection("items").where("tenancyId", "==", ctx.tenancy.id).get(),
      db.collection("responses").where("tenancyId", "==", ctx.tenancy.id).get(),
    ]);
    if (roomsSnap.empty || itemsSnap.empty) {
      throw conflict("Add at least one room and one item before submitting", "CHECKLIST_EMPTY");
    }

    // The tenant's submission IS their acceptance of each item's
    // recorded condition — written as append-only responses, one new
    // seq per item per submit (so resubmits after disputes supersede).
    const tenantSeq = new Map<string, number>();
    for (const d of responsesSnap.docs) {
      const r = d.data();
      if (r.reviewerId === uid(req)) {
        tenantSeq.set(r.itemId, Math.max(tenantSeq.get(r.itemId) ?? 0, r.seq + 1));
      }
    }

    const wasDisputed = ctx.tenancy.status === "move_in_disputed";
    const now = new Date().toISOString();
    const batch = db.batch();
    roomsSnap.docs.forEach((d) => {
      if (!d.data().submittedAt) batch.update(d.ref, { submittedAt: now });
    });
    for (const d of itemsSnap.docs) {
      const item = d.data();
      const seq = tenantSeq.get(d.id) ?? 0;
      batch.set(db.collection("responses").doc(`${d.id}_${uid(req)}_${seq}`), {
        tenancyId: ctx.tenancy.id,
        itemId: d.id,
        roomId: item.roomId,
        reviewerId: uid(req),
        reviewerRole: "tenant",
        status: "accepted",
        seq,
        createdAt: now,
        updatedAt: now,
      });
    }
    batch.update(db.collection("tenancies").doc(ctx.tenancy.id), {
      status: "awaiting_owner_review",
      updatedAt: now,
    });
    await batch.commit();
    await audit(ctx.tenancy.id, uid(req), "checklist.submitted", "tenancy", ctx.tenancy.id, {
      rooms: roomsSnap.size,
      items: itemsSnap.size,
      resubmitted: wasDisputed,
    });

    await notifyUser({
      userId: ctx.tenancy.ownerId,
      tenancyId: ctx.tenancy.id,
      type: "info",
      title: wasDisputed
        ? `Updated move-in checklist resubmitted for ${ctx.tenancy.propertyLabel}`
        : `Move-in checklist submitted for ${ctx.tenancy.propertyLabel}`,
      message: `Please review ${itemsSnap.size} item(s) across ${roomsSnap.size} room(s) and accept or dispute each one.`,
      actionUrl: `/tenancies/${ctx.tenancy.id}/review`,
    });

    res.json({ ok: true, status: "awaiting_owner_review" });
  }),
);
