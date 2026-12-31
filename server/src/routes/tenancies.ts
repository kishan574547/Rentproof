import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../lib/asyncHandler";
import { parseBody, isoDateString, paiseField, assertNoSensitiveData } from "../lib/validate";
import { requireMembership, getProfile } from "../lib/access";
import {
  mintNewInvitation,
  getTenancyInviteState,
  markTenancyInviteSent,
  cancelTenancyInvite,
} from "../lib/invites";
import { audit } from "../lib/audit";
import { getDb } from "../lib/firebase";
import { conflict } from "../lib/errors";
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

    const withNames = await Promise.all(
      rows.map(async (t) => {
        const otherUid = t.role === "owner" ? t.tenantId : t.ownerId;
        const other = otherUid && otherUid.trim() ? await getProfile(otherUid) : null;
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

/**
 * POST /api/tenancies — either owner or tenant creates a tenancy and
 * mints an initial single-use hashed invite (status: "not_sent").
 * The plaintext token & `<FRONTEND_URL>/invite#<token>` are returned ONLY
 * in this creation response; Firestore stores ONLY the SHA-256 hash.
 */
tenanciesRouter.post(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const input = parseBody(createSchema, req.body);
    assertNoSensitiveData(input.propertyLabel);
    assertNoSensitiveData(input.address);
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

    const inviteRole: Role = input.side === "owner" ? "tenant" : "owner";
    const minted = await mintNewInvitation(ref.id, inviteRole, me, false);

    await audit(ref.id, me, "tenancy.created", "tenancy", ref.id, {
      side: input.side,
      depositPaise: input.depositPaise,
      propertyLabel: input.propertyLabel,
    });
    await audit(ref.id, me, "invitation.created", "invitation", minted.invite.id.slice(0, 16), {
      role: inviteRole,
      status: "not_sent",
    });

    res.status(201).json({
      tenancy,
      invite: {
        id: minted.invite.id,
        tenancyId: ref.id,
        role: inviteRole,
        status: minted.invite.status,
        expiresAt: minted.invite.expiresAt,
        createdAt: minted.invite.createdAt,
        // Returned once in HTTP response only — never stored in Firestore
        token: minted.rawToken,
        inviteUrl: minted.inviteUrl,
      },
      inviteUrl: minted.inviteUrl,
    });
  }),
);

/** GET /api/tenancies/:id — detail + caller's role + member names + invite state. */
tenanciesRouter.get(
  "/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { tenancy, role } = await requireMembership(req.params.id, uid(req));
    const [owner, tenant, inviteState] = await Promise.all([
      tenancy.ownerId && tenancy.ownerId.trim() ? getProfile(tenancy.ownerId) : Promise.resolve(null),
      tenancy.tenantId && tenancy.tenantId.trim() ? getProfile(tenancy.tenantId) : Promise.resolve(null),
      getTenancyInviteState(tenancy),
    ]);
    res.json({
      tenancy,
      role,
      members: {
        owner: owner ? { uid: owner.uid, displayName: owner.displayName } : null,
        tenant: tenant ? { uid: tenant.uid, displayName: tenant.displayName } : null,
      },
      inviteState,
    });
  }),
);

/**
 * GET /api/tenancies/:id/invite — returns current invite status
 * (not_sent | pending | joined | expired | cancelled) without any raw token.
 */
tenanciesRouter.get(
  "/:id/invite",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { tenancy } = await requireMembership(req.params.id, uid(req));
    const state = await getTenancyInviteState(tenancy);
    res.json(state);
  }),
);

/**
 * POST /api/tenancies/:id/invite — [Create new link]: cancels any older open
 * link, mints a fresh 7-day single-use token (stored only as SHA-256 hash),
 * and returns `<FRONTEND_URL>/invite#<token>` once.
 */
tenanciesRouter.post(
  "/:id/invite",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { tenancy } = await requireMembership(req.params.id, uid(req));
    const bothFilled = Boolean(tenancy.ownerId?.trim() && tenancy.tenantId?.trim());
    if (tenancy.status !== "pending_invite" || bothFilled) {
      throw conflict("This tenancy already has both sides", "ALREADY_JOINED");
    }
    const markSent = Boolean(req.body?.markSent);
    const inviteRole: Role = tenancy.ownerId?.trim() ? "tenant" : "owner";
    const minted = await mintNewInvitation(tenancy.id, inviteRole, uid(req), markSent);
    await audit(tenancy.id, uid(req), "invitation.created", "invitation", minted.invite.id.slice(0, 16), {
      role: inviteRole,
      status: minted.invite.status,
    });
    res.status(201).json({
      invite: {
        id: minted.invite.id,
        tenancyId: tenancy.id,
        role: inviteRole,
        status: minted.invite.status,
        expiresAt: minted.invite.expiresAt,
        createdAt: minted.invite.createdAt,
        sentAt: minted.invite.sentAt,
        token: minted.rawToken,
        inviteUrl: minted.inviteUrl,
      },
      inviteUrl: minted.inviteUrl,
    });
  }),
);

/** POST /api/tenancies/:id/invite/send — marks active invite as "pending" (sent). */
tenanciesRouter.post(
  "/:id/invite/send",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { tenancy } = await requireMembership(req.params.id, uid(req));
    if (tenancy.status !== "pending_invite") {
      throw conflict("This tenancy already has both sides", "ALREADY_JOINED");
    }
    const status = await markTenancyInviteSent(tenancy.id);
    await audit(tenancy.id, uid(req), "invitation.sent", "tenancy", tenancy.id, {});
    res.json({ ok: true, status });
  }),
);

/** POST /api/tenancies/:id/invite/cancel — [Cancel invite]: invalidates active link. */
tenanciesRouter.post(
  "/:id/invite/cancel",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { tenancy } = await requireMembership(req.params.id, uid(req));
    if (tenancy.status !== "pending_invite") {
      throw conflict("Both sides have already joined — invite cannot be cancelled", "ALREADY_JOINED");
    }
    const status = await cancelTenancyInvite(tenancy.id);
    await audit(tenancy.id, uid(req), "invitation.cancelled", "tenancy", tenancy.id, {});
    res.json({ ok: true, status });
  }),
);
