import crypto from "crypto";
import { getDb } from "./firebase";
import type { Invitation, Role } from "@rentproof/shared";

export const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

/**
 * Creates (or reuses) the single active invite for a tenancy.
 * The invitation document ID IS the token, so lookups are a direct
 * get() — no query needed, and tokens are unguessable (256 bits).
 * Old expired invites are marked expired; a newer invite revokes
 * any still-active older ones so only one link works at a time.
 */
export async function createOrReuseInvitation(
  tenancyId: string,
  role: Role,
  invitedBy: string,
): Promise<Invitation & { id: string }> {
  const db = getDb();
  const col = db.collection("invitations");
  const now = Date.now();

  const existing = await col.where("tenancyId", "==", tenancyId).where("status", "==", "active").get();
  const docs = existing.docs.map((d) => ({ id: d.id, ...d.data() }) as Invitation & { id: string });

  const valid = docs.filter((d) => new Date(d.expiresAt).getTime() > now);
  const stale = docs.filter((d) => new Date(d.expiresAt).getTime() <= now);

  // Housekeeping: mark past-due invites expired.
  for (const d of stale) {
    await col.doc(d.id).update({ status: "expired" });
  }
  if (valid.length > 0) return valid[0];

  // Any still-active doc for this tenancy gets revoked before we mint
  // a fresh token (shouldn't normally happen, but keeps it single-link).
  for (const d of docs) {
    await col.doc(d.id).update({ status: "revoked" });
  }

  const token = crypto.randomBytes(32).toString("base64url");
  const invite: Invitation = {
    id: token,
    tenancyId,
    token,
    role,
    invitedBy,
    status: "active",
    expiresAt: new Date(now + INVITE_TTL_MS).toISOString(),
    createdAt: new Date().toISOString(),
  };
  await col.doc(token).set(invite);
  return invite;
}
