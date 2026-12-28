import type { Tenancy, Role, Invitation } from "@rentproof/shared";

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
