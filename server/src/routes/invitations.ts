import { Router } from "express";
import rateLimit from "express-rate-limit";
import { asyncHandler } from "../lib/asyncHandler";
import { getDb } from "../lib/firebase";
import { getProfile } from "../lib/access";
import { hashInviteToken } from "../lib/invites";
import { audit } from "../lib/audit";
import { notifyUser } from "../lib/notify";
import { gone, notFound, conflict, ApiError } from "../lib/errors";
import { requireAuth, optionalAuth } from "../middleware/auth";
import type { Invitation, Tenancy, Role } from "@rentproof/shared";

export const invitationsRouter = Router();

const invitePreviewLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: "draft-7",
  legacyHeaders: false,
});

const uid = (req: { user?: { uid: string } }) => req.user!.uid;

type InviteDoc = Invitation & { id: string };

async function loadInviteByRawToken(rawToken: string): Promise<{ invite: InviteDoc; tokenHash: string }> {
  const trimmed = rawToken.trim();
  if (!trimmed || trimmed.length < 16) {
    throw notFound("This invite link is invalid or incomplete.");
  }
  const tokenHash = hashInviteToken(trimmed);
  const snap = await getDb().collection("invitations").doc(tokenHash).get();
  if (!snap.exists) {
    throw notFound("This invite link is invalid or could not be found.");
  }
  return {
    invite: { id: snap.id, ...snap.data() } as InviteDoc,
    tokenHash,
  };
}

function assertInviteUsable(invite: InviteDoc, tenancy: Tenancy & { id: string }, callerUid?: string) {
  if (invite.status === "joined" || invite.status === "accepted") {
    throw gone("This invite link has already been used. Each link works only once.", "INVITE_USED");
  }
  if (invite.status === "cancelled" || invite.status === "revoked") {
    throw gone(
      "This invite link was cancelled or replaced by a newer link. Ask the sender for a fresh link.",
      "INVITE_CANCELLED",
    );
  }
  if (invite.status === "expired" || new Date(invite.expiresAt).getTime() <= Date.now()) {
    throw gone(
      "This invite link has expired (invite links expire after 7 days). Ask the sender to create a new link.",
      "INVITE_EXPIRED",
    );
  }

  // Self-invite check: creator / existing member of the other side cannot accept their own link
  if (callerUid) {
    if (callerUid === invite.invitedBy) {
      throw conflict(
        "You created this invite — you cannot join your own tenancy as both owner and tenant.",
        "SELF_INVITE",
      );
    }
    const otherSideUid = invite.role === "owner" ? tenancy.tenantId : tenancy.ownerId;
    if (otherSideUid && otherSideUid === callerUid) {
      throw conflict(
        "You are already on the other side of this tenancy — you cannot fill both roles.",
        "SELF_INVITE",
      );
    }
  }

  // Filled role / third-person check
  const roleField = invite.role === "owner" ? "ownerId" : "tenantId";
  const currentHolder = tenancy[roleField]?.trim();
  if (currentHolder) {
    if (callerUid && currentHolder === callerUid) {
      throw conflict("You have already joined this tenancy.", "ALREADY_MEMBER");
    }
    throw conflict(
      `The ${invite.role} role for this tenancy is already filled — a third person cannot join.`,
      "ROLE_FILLED",
    );
  }

  if (tenancy.status !== "pending_invite") {
    throw conflict(
      "This tenancy already has both members — a third person cannot join.",
      "ROLE_FILLED",
    );
  }
}

/**
 * GET /api/invitations/:token — public/optional-auth limited preview.
 * Returns ONLY who invited, property name, and role offered (no deposit,
 * no address, no internal UIDs).
 */
invitationsRouter.get(
  "/:token",
  invitePreviewLimiter,
  optionalAuth,
  asyncHandler(async (req, res) => {
    const { invite, tokenHash } = await loadInviteByRawToken(req.params.token);

    // Proactively mark expired in Firestore if past TTL
    if (
      ["not_sent", "pending", "active"].includes(invite.status) &&
      new Date(invite.expiresAt).getTime() <= Date.now()
    ) {
      await getDb().collection("invitations").doc(tokenHash).update({ status: "expired" });
      invite.status = "expired";
    }

    const tSnap = await getDb().collection("tenancies").doc(invite.tenancyId).get();
    if (!tSnap.exists) throw notFound("Tenancy not found");
    const tenancy = { id: tSnap.id, ...tSnap.data() } as Tenancy & { id: string };

    const callerUid = req.user?.uid;
    assertInviteUsable(invite, tenancy, callerUid);

    const inviterProfile = await getProfile(invite.invitedBy).catch(() => null);
    const invitedByName = inviterProfile?.displayName || "A RentProof member";

    res.json({
      invite: {
        role: invite.role as Role,
        expiresAt: invite.expiresAt,
        status: invite.sentAt || invite.status === "pending" ? "pending" : "not_sent",
      },
      preview: {
        invitedByName,
        propertyLabel: tenancy.propertyLabel,
        roleOffered: invite.role as Role,
      },
      authenticated: Boolean(callerUid),
    });
  }),
);

/**
 * POST /api/invitations/:token/accept — [Join tenancy].
 * Runs as a single Firestore transaction so two concurrent callers can
 * NEVER both consume the same single-use invite or overwrite a filled role.
 */
invitationsRouter.post(
  "/:token/accept",
  requireAuth,
  asyncHandler(async (req, res) => {
    const trimmed = req.params.token.trim();
    if (!trimmed || trimmed.length < 16) {
      throw new ApiError(404, "NOT_FOUND", "Invalid invite token");
    }
    const tokenHash = hashInviteToken(trimmed);
    const me = uid(req);
    const now = new Date().toISOString();

    const db = getDb();
    const invRef = db.collection("invitations").doc(tokenHash);

    let joinedTenancyId = "";
    let joinedRole: Role = "tenant";
    let invitedByUid = "";
    let propertyLabel = "";

    await db.runTransaction(async (tx) => {
      const invSnap = await tx.get(invRef);
      if (!invSnap.exists) {
        throw notFound("This invite link is invalid or could not be found.");
      }
      const inv = { id: invSnap.id, ...invSnap.data() } as InviteDoc;

      const tRef = db.collection("tenancies").doc(inv.tenancyId);
      const tSnap = await tx.get(tRef);
      if (!tSnap.exists) {
        throw notFound("Tenancy not found");
      }
      const t = { id: tSnap.id, ...tSnap.data() } as Tenancy & { id: string };

      // Re-validate every rule atomically inside the transaction
      assertInviteUsable(inv, t, me);

      const field = inv.role === "owner" ? "ownerId" : "tenantId";
      tx.update(invRef, {
        status: "joined",
        acceptedBy: me,
        acceptedAt: now,
      });
      tx.update(tRef, {
        [field]: me,
        status: "move_in_open",
        updatedAt: now,
      });

      joinedTenancyId = t.id;
      joinedRole = inv.role;
      invitedByUid = inv.invitedBy;
      propertyLabel = t.propertyLabel;
    });

    const joiner = await getProfile(me).catch(() => null);

    await audit(joinedTenancyId, me, "invitation.accepted", "invitation", tokenHash.slice(0, 16), {
      role: joinedRole,
    });
    await audit(joinedTenancyId, me, "tenancy.joined", "tenancy", joinedTenancyId, { role: joinedRole });

    await notifyUser({
      userId: invitedByUid,
      tenancyId: joinedTenancyId,
      type: "success",
      title: `${joiner?.displayName || "Your counterparty"} joined ${propertyLabel}`,
      message: `Joined as ${joinedRole}. The tenant can now build and submit the move-in checklist.`,
      actionUrl: `/tenancies/${joinedTenancyId}`,
    });

    res.json({ ok: true, tenancyId: joinedTenancyId, role: joinedRole });
  }),
);

/**
 * POST /api/invitations/:token/decline — [Decline].
 * Signed-in recipient declines the invitation; marks link cancelled and notifies sender.
 */
invitationsRouter.post(
  "/:token/decline",
  requireAuth,
  asyncHandler(async (req, res) => {
    const trimmed = req.params.token.trim();
    if (!trimmed || trimmed.length < 16) {
      throw notFound("Invalid invite token");
    }
    const tokenHash = hashInviteToken(trimmed);
    const me = uid(req);
    const now = new Date().toISOString();

    const db = getDb();
    const invRef = db.collection("invitations").doc(tokenHash);

    let tenancyId = "";
    let invitedByUid = "";
    let propertyLabel = "";
    let roleOffered: Role = "tenant";

    await db.runTransaction(async (tx) => {
      const invSnap = await tx.get(invRef);
      if (!invSnap.exists) throw notFound("Invite link not found");
      const inv = { id: invSnap.id, ...invSnap.data() } as InviteDoc;

      const tRef = db.collection("tenancies").doc(inv.tenancyId);
      const tSnap = await tx.get(tRef);
      if (!tSnap.exists) throw notFound("Tenancy not found");
      const t = { id: tSnap.id, ...tSnap.data() } as Tenancy & { id: string };

      assertInviteUsable(inv, t, me);

      tx.update(invRef, {
        status: "cancelled",
        declinedBy: me,
        cancelledAt: now,
      });

      tenancyId = t.id;
      invitedByUid = inv.invitedBy;
      propertyLabel = t.propertyLabel;
      roleOffered = inv.role;
    });

    const decliner = await getProfile(me).catch(() => null);
    await audit(tenancyId, me, "invitation.declined", "invitation", tokenHash.slice(0, 16), {
      role: roleOffered,
    });

    await notifyUser({
      userId: invitedByUid,
      tenancyId,
      type: "warning",
      title: `Invite declined for ${propertyLabel}`,
      message: `${decliner?.displayName || "The recipient"} declined the ${roleOffered} invite. You can create a new link anytime.`,
      actionUrl: `/tenancies/${tenancyId}/invite`,
    });

    res.json({ ok: true, status: "cancelled" });
  }),
);
