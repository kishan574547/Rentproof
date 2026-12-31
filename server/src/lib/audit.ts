import { getDb } from "./firebase";
import { getProfile } from "./access";
import type { AuditLog } from "@rentproof/shared";

/**
 * Append-only audit trail. Every meaningful action writes one doc here.
 * History is added to, never overwritten — so we only ever .add().
 */
export async function audit(
  tenancyId: string,
  actorId: string,
  action: string,
  entityType: string,
  entityId: string,
  detail?: Record<string, unknown>,
): Promise<void> {
  const profile = await getProfile(actorId).catch(() => null);
  const doc: Omit<AuditLog, "id"> = {
    tenancyId,
    actorId,
    actorName: profile?.displayName || undefined,
    action,
    entityType,
    entityId,
    detail,
    createdAt: new Date().toISOString(),
  };
  await getDb()
    .collection("tenancies")
    .doc(tenancyId)
    .collection("audit_log")
    .add(doc);
}
