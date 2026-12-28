/**
 * RentProof shared data model.
 * Imported by BOTH the client (for types/display) and the server (for
 * validation and Firestore writes). Keep it free of server-only imports.
 *
 * RULES FOR THIS FILE:
 * - All money is stored as WHOLE PAISE (integer). ₹1 = 100 paise.
 *   Never use floats for money. Convert only at the display layer.
 * - Records are append-only where noted: history is added, never
 *   overwritten. Corrections create new entries.
 */

// ── Roles ─────────────────────────────────────────────────────────
export type Role = "owner" | "tenant";

// ── Enums / unions ────────────────────────────────────────────────
export type TenancyStatus =
  | "pending_invite" // created, invite sent, other side hasn't joined
  | "move_in_open" // both joined, checklist being built
  | "awaiting_owner_review" // tenant submitted, owner hasn't responded
  | "move_in_disputed" // owner disputed at least one item
  | "move_in_locked" // both sides accepted everything — immutable
  | "move_out_open" // move-out capture in progress
  | "deductions_open" // deductions proposed / under review
  | "settled" // PDF generated / balances acknowledged
  | "cancelled";

export type ItemCondition =
  | "excellent"
  | "good"
  | "fair"
  | "poor"
  | "damaged";

export type ResponseStatus = "pending" | "accepted" | "disputed" | "corrected";

export type DeductionStatus = "proposed" | "accepted" | "disputed";

export type InvitationStatus = "active" | "accepted" | "expired" | "revoked";

// ── Documents ─────────────────────────────────────────────────────
// Firestore paths:
//   profiles/{uid}
//   tenancies/{tenancyId}
//   invitations/{invitationId}
//   rooms/{roomId}                     (top-level; has tenancyId)
//   items/{itemId}                     (top-level; has roomId + tenancyId)
//   photos/{photoId}                   (top-level; has itemId + tenancyId)
//   responses/{responseId}               (top-level; append-only versions)
//   tenancies/{tenancyId}/deductions/{deductionId}
//   tenancies/{tenancyId}/audit_log/{logId}
//   tenancies/{tenancyId}/move_out/{itemId}   (move-out capture per item)

export interface Profile {
  uid: string;
  displayName: string;
  email: string;
  createdAt: string; // ISO timestamp, server-written
}

export interface Tenancy {
  id: string;
  propertyLabel: string; // e.g. "Flat 402, Sunrise Apartments"
  address?: string; // optional, free text — never collect ID docs
  depositPaise: number; // whole paise, integer >= 0
  currency: "INR";
  moveInDate: string; // ISO date YYYY-MM-DD
  expectedMoveOutDate?: string;
  actualMoveOutDate?: string;
  ownerId: string; // Firebase Auth uid
  tenantId?: string; // filled when invite accepted
  status: TenancyStatus;
  lockedAt?: string; // ISO timestamp once move-in record locks
  createdAt: string;
  updatedAt: string; // server-written only
}

export interface Invitation {
  id: string;
  tenancyId: string;
  token: string; // random, single-use, sent in link /invite/:token
  role: Role; // which side the invitee will fill
  invitedBy: string; // uid
  status: InvitationStatus;
  expiresAt: string; // ISO timestamp
  acceptedBy?: string; // uid of person who joined
  createdAt: string;
}

export interface Room {
  id: string;
  tenancyId: string;
  name: string; // e.g. "Bedroom", "Kitchen"
  sortOrder: number;
  createdBy: string; // uid
  createdAt: string;
  submittedAt?: string; // ISO — when checklist was submitted for review
}

export interface Item {
  id: string;
  roomId: string;
  tenancyId: string; // denormalized for easy permission checks
  roomName?: string; // denormalized for display without extra reads
  name: string; // e.g. "Wall — north side", "Fridge"
  condition: ItemCondition;
  note?: string; // free text, max ~500 chars enforced by Zod
  sortOrder: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  // Move-in items become immutable once tenancy.status === "move_in_locked"
}

export interface Photo {
  id: string;
  itemId: string;
  tenancyId: string;
  phase: "move_in" | "move_out";
  /**
   * Cloudinary public_id — we store this, NOT a permanent URL.
   * URLs are generated on-demand by the backend after a permission
   * check (authenticated delivery / signed URL), never stored.
   */
  cloudinaryPublicId: string;
  /** SHA-256 hex digest of the original uploaded file bytes. */
  sha256: string;
  contentType: string; // image/jpeg | image/png | image/webp
  byteSize: number;
  /** Server upload time — the trusted timestamp. */
  uploadedAt: string; // ISO, server-written
  uploadedBy: string; // uid
}

/** Owner/tenant verdict on a single move-in item. */
export interface Response {
  id: string;
  tenancyId: string;
  itemId: string;
  roomId: string;
  reviewerId: string; // uid of the person responding
  reviewerRole: Role;
  status: ResponseStatus;
  /** If disputed/corrected: the reviewer's note ("scratched here"). */
  note?: string;
  /** If corrected: replacement condition the reviewer proposes. */
  proposedCondition?: ItemCondition;
  createdAt: string;
  updatedAt: string;
  // Append-only: a new response version gets a new doc id
  // (id = `${itemId}_${reviewerId}_${seq}`). Never edited in place.
  seq: number; // 0,1,2… per (itemId, reviewerId) — higher wins
}

/** Move-out photo entry for one item (reuses Photo shape). */
export type MoveOutPhoto = Photo;

export interface Deduction {
  id: string;
  tenancyId: string;
  itemId?: string; // optional link to the compared item
  roomId?: string;
  description: string;
  /** Whole paise. Must be > 0 and validated against deposit total. */
  amountPaise: number;
  reason: string; // why this cost is claimed
  proposedBy: string; // uid — normally the owner
  status: DeductionStatus;
  tenantNote?: string; // tenant's dispute explanation
  createdAt: string;
  updatedAt: string;
  resolvedAt?: string;
}

export interface AuditLog {
  id: string;
  tenancyId: string;
  actorId: string;
  action: string; // e.g. "item.submitted", "deduction.proposed"
  entityType: string; // "item" | "deduction" | "tenancy" | ...
  entityId: string;
  detail?: Record<string, unknown>; // no secrets, no photo bytes
  createdAt: string; // server-written
}

// ── API shapes (server <-> client) ────────────────────────────────
export interface ApiError {
  error: string;
  code?: string;
}

/** Settlement summary computed server-side, displayed as-is. */
export interface SettlementSummary {
  depositPaise: number;
  acceptedDeductionsPaise: number;
  disputedDeductionsPaise: number;
  /** Deductions still awaiting the tenant's response. */
  proposedDeductionsPaise: number;
  /** deposit - accepted deductions; can be negative if deductions exceed deposit */
  balancePaise: number;
  deductionsAboveDepositPaise: number; // portion beyond deposit, shown separately
  currency: "INR";
  hasUnresolvedDisputes: boolean;
}
