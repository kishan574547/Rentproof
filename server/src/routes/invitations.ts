import { Router } from "express";
import { asyncHandler } from "../lib/asyncHandler";
import { getDb } from "../lib/firebase";
import { requireMembership } from "../lib/access";
import { audit } from "../lib/audit";
import { gone, notFound, conflict } from "../lib/errors";
import { requireAuth } from "../middleware/auth";
import type { Invitation, Tenancy, Role } from "@rentproof/shared";

export const invitationsRouter = Router();
invitationsRouter.use(requireAuth);

const uid = (req: { user?: { uid: string } }) => req.user!.uid;

type InviteDoc = Invitation & { id: string };

async function loadInvite(token: string): Promise<InviteDoc> {
  const snap = await getDb().collection("invitations").doc(token).get();
  if (!snap.exists) throw notFound("Invite link not found");
  return { id: snap.id, ...snap.data() } as InviteDoc;
}

/** Shared validation: invite exists, is active, unexpired, tenancy pending. */
async function validateInvite(token: string) {
  const invite = await loadInvite(token);
  if (invite.status === "accepted") throw gone("This invite has already been used", "INVITE_USED");
  if (invite.status === "revoked") throw gone("This invite was replaced by a newer link", "INVITE_REVOKED");
  if (invite.status === "expired" || new Date(invite.expiresAt).getTime() <= Date.now()) {
    throw gone("This invite link has expired", "INVITE_EXPIRED");
  }
  const tSnap = await getDb().collection("tenancies").doc(invite.tenancyId).get();
  if (!tSnap.exists) throw notFound("Tenancy not found");
  const tenancy = { id: tSnap.id, ...tSnap.data() } as Tenancy & { id: string };
  if (tenancy.status !== "pending_invite") {
    throw conflict("This tenancy is no longer waiting for an invite", "ALREADY_JOINED");
  }
  return { invite, tenancy };
}

/** GET /api/invitations/:token — preview what the invitee is joining. */
invitationsRouter.get(
  "/:token",
  asyncHandler(async (req, res) => {
    const { invite, tenancy } = await validateInvite(req.params.token);
    // If the caller is already a member, say so instead of erroring.
    const membership = await requireMembership(tenancy.id, uid(req)).catch(() => null);
    res.json({
      invite: {
        role: invite.role as Role,
        expiresAt: invite.expiresAt,
        tenancyId: tenancy.id,
      },
      tenancy: {
        propertyLabel: tenancy.propertyLabel,
        depositPaise: tenancy.depositPaise,
        currency: tenancy.currency,
        moveInDate: tenancy.moveInDate,
        expectedMoveOutDate: tenancy.expectedMoveOutDate ?? null,
      },
      alreadyMember: membership !== null,
    });
  }),
);

/** POST /api/invitations/:token/accept — join the tenancy on the invited side. */
invitationsRouter.post(
  "/:token/accept",
  asyncHandler(async (req, res) => {
    const { invite, tenancy } = await validateInvite(req.params.token);
    const me = uid(req);

    // Refuse if this user is already on the tenancy (either side).
    const existing = await requireMembership(tenancy.id, me).catch(() => null);
    if (existing) throw conflict("You have already joined this tenancy", "ALREADY_MEMBER");

    const field = invite.role === "owner" ? "ownerId" : "tenantId";
    const now = new Date().toISOString();

    // Transaction: re-check invite validity inside so two simultaneous
    // accepts can't both win.
    const db = getDb();
    const invRef = db.collection("invitations").doc(invite.id);
    const tRef = db.collection("tenancies").doc(tenancy.id);
    await db.runTransaction(async (tx) => {
      const [invSnap, tSnap] = await Promise.all([tx.get(invRef), tx.get(tRef)]);
      const inv = invSnap.data() as Invitation | undefined;
      const t = tSnap.data() as Tenancy | undefined;
      if (!inv || inv.status !== "active" || new Date(inv.expiresAt).getTime() <= Date.now()) {
        throw gone("This invite is no longer valid", "INVITE_USED");
      }
      if (!t || t.status !== "pending_invite" || (field === "ownerId" ? t.ownerId : t.tenantId)) {
        throw conflict("This tenancy is no longer waiting for an invite", "ALREADY_JOINED");
      }
      tx.update(invRef, { status: "accepted", acceptedBy: me, acceptedAt: now });
      tx.update(tRef, {
        [field]: me,
        status: "move_in_open",
        updatedAt: now,
      });
    });

    await audit(tenancy.id, me, "invitation.accepted", "invitation", invite.id, {
      role: invite.role,
    });
    await audit(tenancy.id, me, "tenancy.joined", "tenancy", tenancy.id, { role: invite.role });

    res.json({ ok: true, tenancyId: tenancy.id });
  }),
);
