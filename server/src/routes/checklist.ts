import { Router } from "express";
import { z } from "zod";
import { getDb } from "../lib/firebase";
import { requireMembership } from "../lib/access";
import { parseBody } from "../lib/validate";
import { asyncHandler } from "../lib/asyncHandler";
import { audit } from "../lib/audit";
import { forbidden, conflict, notFound } from "../lib/errors";
import { requireAuth } from "../middleware/auth";
import type { Room, Item, Tenancy, Role, ItemCondition } from "@rentproof/shared";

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
    const [roomsSnap, itemsSnap, photosSnap, responsesSnap] = await Promise.all([
      db.collection("rooms").where("tenancyId", "==", ctx.tenancy.id).get(),
      db.collection("items").where("tenancyId", "==", ctx.tenancy.id).get(),
      db.collection("photos").where("tenancyId", "==", ctx.tenancy.id).get(),
      db.collection("responses").where("tenancyId", "==", ctx.tenancy.id).get(),
    ]);

    // Latest owner response per item (highest seq wins).
    const ownerLatest = new Map<string, Record<string, unknown>>();
    for (const d of responsesSnap.docs) {
      const r = d.data();
      if (r.reviewerRole !== "owner") continue;
      const cur = ownerLatest.get(r.itemId);
      if (!cur || (r.seq ?? 0) > (cur.seq as number)) ownerLatest.set(r.itemId, r);
    }

    const photosByItem = new Map<string, unknown[]>();
    for (const d of photosSnap.docs) {
      const p = d.data();
      const list = photosByItem.get(p.itemId) ?? [];
      list.push({
        id: d.id,
        sha256: p.sha256,
        contentType: p.contentType,
        uploadedAt: p.uploadedAt,
        uploadedBy: p.uploadedBy,
      });
      photosByItem.set(p.itemId, list);
    }

    const itemsByRoom = new Map<string, unknown[]>();
    for (const d of itemsSnap.docs) {
      const item = { id: d.id, ...(d.data() as Omit<Item, "id">) } as Item & { id: string };
      const list = itemsByRoom.get(item.roomId) ?? [];
      const ownerResp = ownerLatest.get(d.id);
      list.push({
        ...item,
        photos: photosByItem.get(d.id) ?? [],
        latestOwnerResponse: ownerResp
          ? {
              status: ownerResp.status,
              note: ownerResp.note ?? null,
              proposedCondition: ownerResp.proposedCondition ?? null,
              createdAt: ownerResp.createdAt,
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

    // Delete the room, its items, and their photo records (best-effort
    // Cloudinary cleanup happens in photos.ts helpers).
    const db = getDb();
    const itemsSnap = await db.collection("items").where("roomId", "==", room.id).get();
    const photosSnap = await db.collection("photos").where("roomId", "==", room.id).get();
    const batch = db.batch();
    photosSnap.docs.forEach((d) => batch.delete(d.ref));
    itemsSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(db.collection("rooms").doc(room.id));
    await batch.commit();
    await audit(room.tenancyId, uid(req), "room.deleted", "room", room.id, {});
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
    res.status(201).json({ item: { id: ref.id, ...item, photos: [] } });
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
    await getDb()
      .collection("items")
      .doc(item.id)
      .update({ ...patch, updatedAt: new Date().toISOString() });
    await audit(item.tenancyId, uid(req), "item.updated", "item", item.id, { fields: Object.keys(patch) });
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
    await audit(item.tenancyId, uid(req), "item.deleted", "item", item.id, {});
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
    });
    res.json({ ok: true, status: "awaiting_owner_review" });
  }),
);
