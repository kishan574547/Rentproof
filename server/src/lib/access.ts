import { getDb } from "./firebase";
import { forbidden, notFound } from "./errors";
import type { Tenancy, Role, Profile } from "@rentproof/shared";

export interface Membership {
  tenancy: Tenancy & { id: string };
  role: Role;
}

/**
 * THE central permission check. Every tenancy-scoped route calls this.
 * Returns null-safe result; requireMembership throws:
 *   - 404 if the tenancy doesn't exist
 *   - 403 if it exists but this user is neither owner nor tenant
 */
export async function getMembership(
  tenancyId: string,
  uid: string,
): Promise<Membership | null> {
  const snap = await getDb().collection("tenancies").doc(tenancyId).get();
  if (!snap.exists) return null;
  const tenancy = { id: snap.id, ...snap.data() } as Tenancy & { id: string };
  if (tenancy.ownerId === uid) return { tenancy, role: "owner" };
  if (tenancy.tenantId === uid) return { tenancy, role: "tenant" };
  return null;
}

export async function requireMembership(
  tenancyId: string,
  uid: string,
): Promise<Membership> {
  const snap = await getDb().collection("tenancies").doc(tenancyId).get();
  if (!snap.exists) throw notFound("Tenancy not found");
  const tenancy = { id: snap.id, ...snap.data() } as Tenancy & { id: string };
  if (tenancy.ownerId === uid) return { tenancy, role: "owner" };
  if (tenancy.tenantId === uid) return { tenancy, role: "tenant" };
  // Exists, but caller is an outsider — this is the "no access" case.
  throw forbidden("You are not a member of this tenancy");
}

export async function getProfile(uid: string): Promise<(Profile & { id: string }) | null> {
  if (!uid || !uid.trim()) return null;
  const snap = await getDb().collection("profiles").doc(uid).get();
  if (!snap.exists) return null;
  return { id: snap.id, ...snap.data() } as Profile & { id: string };
}
