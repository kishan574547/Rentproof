import type { Tenancy, Role, Invitation, Room, Item, ItemCondition, Deduction, SettlementSummary } from "@rentproof/shared";

/** Shapes returned by our own /api endpoints (server adds `role`, etc.). */

export interface TenancyListItem extends Tenancy {
  id: string;
  role: Role;
  otherParty: { displayName: string } | null;
}

export interface TenancyDetailResponse {
  tenancy: Tenancy & { id: string };
  role: Role;
  members: {
    owner: { uid: string; displayName: string } | null;
    tenant: { uid: string; displayName: string } | null;
  };
}

export interface InvitePreview {
  invite: { role: Role; expiresAt: string; tenancyId: string };
  tenancy: {
    propertyLabel: string;
    depositPaise: number;
    currency: string;
    moveInDate: string;
    expectedMoveOutDate: string | null;
  };
  alreadyMember: boolean;
}

export interface CreateTenancyResponse {
  tenancy: Tenancy & { id: string };
  invite: Invitation & { id: string };
}

// ── Checklist ────────────────────────────────────────────────────
export interface ChecklistPhoto {
  id: string;
  phase: string;
  contentType: string;
  byteSize: number;
  uploadedAt: string;
  sha256: string;
}

export interface ChecklistItem extends Omit<Item, "id"> {
  id: string;
  photos: ChecklistPhoto[];
  latestOwnerResponse: {
    status: string;
    note: string | null;
    proposedCondition: ItemCondition | null;
    createdAt: string;
  } | null;
}

export interface ChecklistRoom extends Omit<Room, "id"> {
  id: string;
  items: ChecklistItem[];
}

export interface ChecklistResponse {
  tenancy: Tenancy & { id: string };
  role: Role;
  editable: boolean;
  rooms: ChecklistRoom[];
}

export interface SettlementResponse {
  summary: SettlementSummary;
  deductions: (Deduction & { id: string })[];
  role: Role;
}

export const CONDITION_OPTIONS: { value: ItemCondition; label: string }[] = [
  { value: "excellent", label: "Excellent" },
  { value: "good", label: "Good" },
  { value: "fair", label: "Fair" },
  { value: "poor", label: "Poor" },
  { value: "damaged", label: "Damaged" },
];
