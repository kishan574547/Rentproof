import type {
  Tenancy,
  Role,
  Invitation,
  Room,
  Item,
  ItemCondition,
  Deduction,
  SettlementSummary,
  ItemComment,
  AIComparisonSuggestion,
  ManualComparisonRecord,
  ComparisonDecision,
} from "@rentproof/shared";

/** Shapes returned by our own /api endpoints (server adds `role`, etc.). */

export interface TenancyListItem extends Tenancy {
  id: string;
  role: Role;
  otherParty: { displayName: string } | null;
}

export type CanonicalInviteStatus = "not_sent" | "pending" | "joined" | "expired" | "cancelled";

export interface TenancyInviteState {
  status: CanonicalInviteStatus;
  invite: {
    id: string;
    tenancyId: string;
    role: Role;
    status: CanonicalInviteStatus;
    sentAt?: string;
    expiresAt: string;
    createdAt: string;
  } | null;
  role: Role;
}

export interface TenancyDetailResponse {
  tenancy: Tenancy & { id: string };
  role: Role;
  members: {
    owner: { uid: string; displayName: string } | null;
    tenant: { uid: string; displayName: string } | null;
  };
  inviteState?: TenancyInviteState;
}

export interface InvitePreview {
  invite: {
    role: Role;
    expiresAt: string;
    status: "not_sent" | "pending";
  };
  preview: {
    invitedByName: string;
    propertyLabel: string;
    roleOffered: Role;
  };
  authenticated: boolean;
}

export interface CreateTenancyResponse {
  tenancy: Tenancy & { id: string };
  invite: Invitation & { id: string; token: string; inviteUrl: string };
  inviteUrl: string;
}

// ── Checklist ────────────────────────────────────────────────────
export interface ChecklistPhoto {
  id: string;
  phase: "move_in" | "move_out";
  contentType: string;
  byteSize: number;
  uploadedAt: string;
  uploadedBy?: string;
  sha256: string;
  duration?: number;
  isVideo?: boolean;
}

export interface ChecklistItem extends Omit<Item, "id"> {
  id: string;
  photos: ChecklistPhoto[];
  comments?: ItemComment[];
  comparisonComments?: ItemComment[];
  latestOwnerResponse: {
    status: string;
    note: string | null;
    proposedCondition: ItemCondition | null;
    createdAt: string;
    stale?: boolean;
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

export interface ItemComparisonSummary {
  itemId: string;
  latestAI: AIComparisonSuggestion | null;
  latestManual: ManualComparisonRecord | null;
  ownerDecision: ComparisonDecision | null;
  tenantDecision: ComparisonDecision | null;
  comments: ItemComment[];
}

export interface ComparisonsListResponse {
  aiConfigured: boolean;
  aiProvider?: string;
  dailyLimit: number;
  remainingToday: number;
  comparisons: Record<string, ItemComparisonSummary>;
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
