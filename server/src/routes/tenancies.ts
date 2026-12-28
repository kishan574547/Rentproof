import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../lib/asyncHandler";
import { parseBody, isoDateString, paiseField } from "../lib/validate";
import { requireMembership, getProfile } from "../lib/access";
import { createOrReuseInvitation } from "../lib/invites";
import { audit } from "../lib/audit";
import { getDb } from "../lib/firebase";
import { notFound, conflict } from "../lib/errors";
import { requireAuth } from "../middleware/auth";
import type { Tenancy, Role } from "@rentproof/shared";

export const tenanciesRouter = Router();

const createSchema = z
  .object({
    propertyLabel: z.string().trim().min(1, "Property name is required").max(120),
    address: z.string().trim().max(300).optional(),
    depositPaise: paiseField,
    moveInDate: isoDateString,
    expectedMoveOutDate: isoDateString.optional(),
    side: z.enum(["owner", "tenant"], { message: "Choose owner or tenant" }),
  })
  .refine((d) => !d.expectedMoveOutDate || d.expectedMoveOutDate >= d.moveInDate, {
    message: "Expected move-out must be on or after move-in",
    path: ["expectedMoveOutDate"],
  });

const uid = (req: { user?: { uid: string } }) => req.user!.uid;

/** GET /api/tenancies — every tenancy the caller belongs to. */
tenanciesRouter.get(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const me = uid(req);
    const db = getDb();
    const [asOwner, asTenant] = await Promise.all([
      db.collection("tenancies").where("ownerId", "==", me).get(),
      db.collection("tenancies").where("tenantId", "==", me).get(),
    ]);

    const rows = [
      ...asOwner.docs.map((d) => ({ id: d.id, ...d.data(), role: "owner" as Role })),
      ...asTenant.docs.map((d) => ({ id: d.id, ...d.data(), role: "tenant" as Role })),
    ] as (Tenancy & { id: string; role: Role })[];

    // Attach the other party's display name (small N — fine to fetch each).
    const withNames = await Promise.all(
      rows.map(async (t) => {
        const otherUid = t.role === "owner" ? t.tenantId : t.ownerId;
        const other = otherUid ? await getProfile(otherUid) : null;
        return {
          ...t,
          otherParty: other ? { displayName: other.displayName } : null,
        };
      }),
    );
    withNames.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json({ tenancies: withNames });
  }),
);

/** POST /api/tenancies — create a tenancy and mint the invite link. */
tenanciesRouter.post(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const input = parseBody(createSchema, req.body);
    const me = uid(req);
    const now = new Date().toISOString();

    const data: Omit<Tenancy, "id"> = {
      propertyLabel: input.propertyLabel,
      address: input.address,
      depositPaise: input.depositPaise,
      currency: "INR",
      moveInDate: input.moveInDate,
      expectedMoveOutDate: input.expectedMoveOutDate,
      ownerId: input.side === "owner" ? me : "",
      tenantId: input.side === "tenant" ? me : "",
      status: "pending_invite",
      createdAt: now,
      updatedAt: now,
    };

    const ref = getDb().collection("tenancies").doc();
    await ref.set(data);
    const tenancy = { id: ref.id, ...data };

    // The invite is always for the OTHER side.
    const inviteRole: Role = input.side === "owner" ? "tenant" : "owner";
    const invite = await createOrReuseInvitation(ref.id, inviteRole, me);

    await audit(ref.id, me, "tenancy.created", "tenancy", ref.id, {
      side: input.side,
      depositPaise: input.depositPaise,
    });
    await audit(ref.id, me, "invitation.created", "invitation", invite.id, { role: inviteRole });

    res.status(201).json({ tenancy, invite });
  }),
);

/** GET /api/tenancies/:id — detail + caller's role + member names. */
tenanciesRouter.get(
  "/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { tenancy, role } = await requireMembership(req.params.id, uid(req));
    const [owner, tenant] = await Promise.all([
      getProfile(tenancy.ownerId),
      tenancy.tenantId ? getProfile(tenancy.tenantId) : Promise.resolve(null),
    ]);
    res.json({
      tenancy,
      role,
      members: {
        owner: owner ? { uid: owner.uid, displayName: owner.displayName } : null,
        tenant: tenant ? { uid: tenant.uid, displayName: tenant.displayName } : null,
      },
    });
  }),
);

/**
 * POST /api/tenancies/:id/invite — (re)issue the invite link while the
 * tenancy is still waiting for the other person. Returns the same
 * active link if one is already valid.
 */
tenanciesRouter.post(
  "/:id/invite",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { tenancy } = await requireMembership(req.params.id, uid(req));
    if (tenancy.status !== "pending_invite") {
      throw conflict("This tenancy already has both sides", "ALREADY_JOINED");
    }
    const inviteRole: Role = tenancy.ownerId ? "tenant" : "owner";
    const invite = await createOrReuseInvitation(tenancy.id, inviteRole, uid(req));
    await audit(tenancy.id, uid(req), "invitation.created", "invitation", invite.id, {
      role: inviteRole,
    });
    res.status(201).json({ invite });
  }),
);
