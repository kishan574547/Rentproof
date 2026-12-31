import crypto from "crypto";
import { getDb } from "./firebase";
import { env, frontendUrl } from "../config/env";
import { ApiError } from "./errors";
import type { Invitation, Role, Tenancy } from "@rentproof/shared";

export const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export type CanonicalInviteStatus = "not_sent" | "pending" | "joined" | "expired" | "cancelled";

/**
 * SHA-256 hex digest of an invite token.
 * We store ONLY this hash in Firestore — never the plaintext token.
 */
export function hashInviteToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken.trim()).digest("hex");
}

/**
 * Builds `<FRONTEND_URL>/invite#<token>`.
 * Uses URL fragment `#<token>` so the token is never sent in HTTP Referer
 * headers or CDN access logs, and strictly rejects localhost in production.
 */
export function buildInviteUrl(rawToken: string): string {
  if (env.NODE_ENV === "production" && /localhost|127\.0\.0\.1|0\.0\.0\.0/i.test(frontendUrl)) {
    throw new ApiError(500, "INVALID_FRONTEND_URL", "FRONTEND_URL cannot be localhost in production");
  }
  return `${frontendUrl}/invite#${rawToken}`;
}

export function computeInviteStatus(
  invite: Invitation | null,
  tenancy: Tenancy,
  nowMs = Date.now(),
): CanonicalInviteStatus {
  const bothSidesFilled = Boolean(tenancy.ownerId?.trim() && tenancy.tenantId?.trim());
  if (bothSidesFilled || tenancy.status !== "pending_invite") {
    return "joined";
  }
  if (!invite) return "not_sent";
  if (invite.status === "joined" || invite.status === "accepted") return "joined";
  if (invite.status === "cancelled" || invite.status === "revoked") return "cancelled";
  if (invite.status === "expired" || new Date(invite.expiresAt).getTime() <= nowMs) return "expired";
  if (invite.sentAt || invite.status === "pending") return "pending";
  return "not_sent";
}

export function isOpenInvite(inv: Invitation, nowMs = Date.now()): boolean {
  return (
    ["not_sent", "pending", "active"].includes(inv.status) &&
    new Date(inv.expiresAt).getTime() > nowMs
  );
}

/**
 * Mints a fresh single-use 256-bit random invite token, cancels any prior
 * open invites for this tenancy, and stores ONLY the SHA-256 hash in Firestore.
 * The raw token & `<FRONTEND_URL>/invite#<token>` URL are returned once to the caller.
 */
export async function mintNewInvitation(
  tenancyId: string,
  role: Role,
  invitedBy: string,
  markSent = false,
): Promise<{
  invite: Invitation;
  rawToken: string;
  inviteUrl: string;
}> {
  const db = getDb();
  const col = db.collection("invitations");
  const now = Date.now();
  const nowIso = new Date(now).toISOString();

  const existing = await col.where("tenancyId", "==", tenancyId).get();
  const batch = db.batch();
  let hasUpdates = false;

  for (const d of existing.docs) {
    const data = d.data() as Invitation;
    if (["not_sent", "pending", "active"].includes(data.status)) {
      const expired = new Date(data.expiresAt).getTime() <= now;
      batch.update(d.ref, {
        status: expired ? "expired" : "cancelled",
        ...(expired ? {} : { cancelledAt: nowIso }),
      });
      hasUpdates = true;
    }
  }
  if (hasUpdates) {
    await batch.commit();
  }

  // 32 random bytes = 256 bits of CSPRNG entropy (43 base64url chars)
  const rawToken = crypto.randomBytes(32).toString("base64url");
  const tokenHash = hashInviteToken(rawToken);

  const invite: Invitation = {
    id: tokenHash,
    tenancyId,
    tokenHash,
    role,
    invitedBy,
    status: markSent ? "pending" : "not_sent",
    ...(markSent ? { sentAt: nowIso } : {}),
    expiresAt: new Date(now + INVITE_TTL_MS).toISOString(),
    createdAt: nowIso,
  };

  await col.doc(tokenHash).set(invite);

  return {
    invite,
    rawToken,
    inviteUrl: buildInviteUrl(rawToken),
  };
}

/**
 * Returns the latest invitation record (metadata only — never a raw token)
 * and its canonical status: not_sent | pending | joined | expired | cancelled.
 */
export async function getTenancyInviteState(tenancy: Tenancy & { id: string }): Promise<{
  status: CanonicalInviteStatus;
  invite: Omit<Invitation, "tokenHash"> | null;
  role: Role;
}> {
  const role: Role = tenancy.ownerId?.trim() ? "tenant" : "owner";
  const db = getDb();
  const col = db.collection("invitations");
  const snap = await col.where("tenancyId", "==", tenancy.id).get();
  const now = Date.now();

  if (snap.empty) {
    return {
      status: computeInviteStatus(null, tenancy, now),
      invite: null,
      role,
    };
  }

  const docs = snap.docs
    .map((d) => ({ id: d.id, ...d.data() }) as Invitation)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  // Mark any past-due open invites expired in Firestore
  for (const d of docs) {
    if (["not_sent", "pending", "active"].includes(d.status) && new Date(d.expiresAt).getTime() <= now) {
      await col.doc(d.id).update({ status: "expired" });
      d.status = "expired";
    }
  }

  const latest = docs[0];
  const status = computeInviteStatus(latest, tenancy, now);
  const { tokenHash: _omit, ...publicMeta } = latest;
  void _omit;

  return {
    status,
    invite: { ...publicMeta, status },
    role: latest.role ?? role,
  };
}

/** Marks the current active invite as sent ("pending"). */
export async function markTenancyInviteSent(tenancyId: string): Promise<CanonicalInviteStatus> {
  const db = getDb();
  const col = db.collection("invitations");
  const snap = await col.where("tenancyId", "==", tenancyId).get();
  const now = Date.now();
  const nowIso = new Date(now).toISOString();

  const docs = snap.docs
    .map((d) => ({ id: d.id, ...d.data() }) as Invitation)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const open = docs.find((d) => isOpenInvite(d, now));
  if (!open) {
    throw new ApiError(409, "NO_ACTIVE_INVITE", "No active invite link — create a new link first");
  }

  if (open.status !== "pending" || !open.sentAt) {
    await col.doc(open.id).update({
      status: "pending",
      sentAt: open.sentAt ?? nowIso,
    });
  }
  return "pending";
}

/** Cancels any currently active invite for this tenancy ("cancelled"). */
export async function cancelTenancyInvite(tenancyId: string): Promise<CanonicalInviteStatus> {
  const db = getDb();
  const col = db.collection("invitations");
  const snap = await col.where("tenancyId", "==", tenancyId).get();
  const now = Date.now();
  const nowIso = new Date(now).toISOString();

  const batch = db.batch();
  let changed = false;
  for (const d of snap.docs) {
    const inv = d.data() as Invitation;
    if (["not_sent", "pending", "active"].includes(inv.status)) {
      const expired = new Date(inv.expiresAt).getTime() <= now;
      batch.update(d.ref, {
        status: expired ? "expired" : "cancelled",
        ...(expired ? {} : { cancelledAt: nowIso }),
      });
      changed = true;
    }
  }
  if (changed) {
    await batch.commit();
  }
  return "cancelled";
}
