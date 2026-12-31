import type { Role, TenancyStatus } from "@rentproof/shared";

export interface TurnInfo {
  whoseTurn: "owner" | "tenant" | "both" | "invited" | "none";
  isMyTurn: boolean;
  badgeLabel: string;
  description: string;
  ctaLabel?: string;
  ctaPath?: string;
}

export interface TimelineStage {
  key: string;
  label: string;
  done: boolean;
  current: boolean;
}

export function getTimelineStages(status: TenancyStatus | string): TimelineStage[] {
  const stages = [
    { key: "invite", label: "Invite" },
    { key: "move_in", label: "Move-in" },
    { key: "review", label: "Review & Lock" },
    { key: "move_out", label: "Move-out & Compare" },
    { key: "deductions", label: "Deductions" },
    { key: "settlement", label: "Settlement" },
  ];

  let activeIdx = 0;
  switch (status) {
    case "pending_invite":
      activeIdx = 0;
      break;
    case "move_in_open":
      activeIdx = 1;
      break;
    case "awaiting_owner_review":
    case "move_in_disputed":
      activeIdx = 2;
      break;
    case "move_in_locked":
    case "move_out_open":
      activeIdx = 3;
      break;
    case "deductions_open":
      activeIdx = 4;
      break;
    case "settled":
      activeIdx = 6;
      break;
    default:
      activeIdx = -1;
  }

  return stages.map((s, idx) => ({
    key: s.key,
    label: s.label,
    done: activeIdx > idx,
    current: activeIdx === idx || (status === "settled" && idx === 5),
  }));
}

export function getTurnInfo(
  status: TenancyStatus | string,
  myRole: Role,
  tenancyId: string,
  opts?: { hasPendingDeductions?: boolean },
): TurnInfo {
  switch (status) {
    case "pending_invite": {
      const waitingRole = myRole === "owner" ? "Tenant" : "Owner";
      return {
        whoseTurn: "invited",
        isMyTurn: true,
        badgeLabel: `Waiting for ${waitingRole} to join`,
        description: `Share the single-use invite link with the ${waitingRole.toLowerCase()} so both sides are connected.`,
        ctaLabel: "Send / copy invite",
        ctaPath: `/tenancies/${tenancyId}/invite`,
      };
    }
    case "move_in_open": {
      const isMine = myRole === "tenant";
      return {
        whoseTurn: "tenant",
        isMyTurn: isMine,
        badgeLabel: isMine ? "Your turn (Tenant)" : "Tenant's turn",
        description: isMine
          ? "Add rooms, items, photos or videos, condition and notes, then click Submit move-in."
          : "Waiting for the tenant to document the rooms and submit the move-in checklist.",
        ctaLabel: isMine ? "Build move-in checklist" : "View checklist",
        ctaPath: `/tenancies/${tenancyId}/checklist`,
      };
    }
    case "awaiting_owner_review": {
      const isMine = myRole === "owner";
      return {
        whoseTurn: "owner",
        isMyTurn: isMine,
        badgeLabel: isMine ? "Your turn (Owner)" : "Owner's turn",
        description: isMine
          ? "Review each submitted item: Accept, Dispute with a note, or Add comment. Accepting all items locks the record."
          : "Waiting for the owner to review each item. Silence is never acceptance.",
        ctaLabel: isMine ? "Review move-in items" : "View review status",
        ctaPath: `/tenancies/${tenancyId}/review`,
      };
    }
    case "move_in_disputed": {
      const isMine = myRole === "tenant";
      return {
        whoseTurn: "tenant",
        isMyTurn: isMine,
        badgeLabel: isMine ? "Your turn (Tenant)" : "Tenant's turn",
        description: isMine
          ? "The owner disputed one or more items. Update the item details or media and resubmit move-in."
          : "Waiting for the tenant to update the disputed items and resubmit.",
        ctaLabel: isMine ? "Fix & resubmit move-in" : "View disputed items",
        ctaPath: isMine ? `/tenancies/${tenancyId}/checklist` : `/tenancies/${tenancyId}/review`,
      };
    }
    case "move_in_locked": {
      const isMine = myRole === "tenant";
      return {
        whoseTurn: "tenant",
        isMyTurn: isMine,
        badgeLabel: isMine ? "Locked · Your turn at move-out" : "Locked · Tenant starts move-out",
        description: isMine
          ? "Move-in condition is permanently locked. When moving out, start move-out to upload comparison photos or videos."
          : "Move-in condition is permanently locked. At the end of the tenancy, the tenant starts move-out.",
        ctaLabel: isMine ? "Start move-out" : "View locked record",
        ctaPath: isMine ? `/tenancies/${tenancyId}/move-out` : `/tenancies/${tenancyId}/review`,
      };
    }
    case "move_out_open": {
      return {
        whoseTurn: "both",
        isMyTurn: true,
        badgeLabel: myRole === "tenant" ? "Your turn: Upload & Compare" : "Both sides: Compare & Deductions",
        description:
          myRole === "tenant"
            ? "Upload move-out photos/videos using the move-in photo guide, then Compare with AI or Compare manually and Agree/Disagree."
            : "Review move-out comparisons (Agree, Disagree, or Add comment) and propose any deductions with reasons.",
        ctaLabel: myRole === "tenant" ? "Move-out photos" : "Compare condition",
        ctaPath: myRole === "tenant" ? `/tenancies/${tenancyId}/move-out` : `/tenancies/${tenancyId}/compare`,
      };
    }
    case "deductions_open": {
      const pending = opts?.hasPendingDeductions ?? true;
      if (pending) {
        const isMine = myRole === "tenant";
        return {
          whoseTurn: "tenant",
          isMyTurn: isMine,
          badgeLabel: isMine ? "Your turn (Tenant)" : "Tenant's turn",
          description: isMine
            ? "Review proposed deductions and Accept or Dispute each one. Silence is never acceptance."
            : "Waiting for the tenant to accept or dispute proposed deductions.",
          ctaLabel: "Review deductions",
          ctaPath: `/tenancies/${tenancyId}/deductions`,
        };
      }
      return {
        whoseTurn: "both",
        isMyTurn: true,
        badgeLabel: "Ready for settlement",
        description: "Review the deposit balance, unresolved disputes, and download the settlement PDF.",
        ctaLabel: "View settlement",
        ctaPath: `/tenancies/${tenancyId}/settlement`,
      };
    }
    case "settled": {
      return {
        whoseTurn: "none",
        isMyTurn: false,
        badgeLabel: "Settlement complete",
        description: "Deposit record and settlement summary are finalized. Download the PDF anytime.",
        ctaLabel: "View settlement & PDF",
        ctaPath: `/tenancies/${tenancyId}/settlement`,
      };
    }
    default:
      return {
        whoseTurn: "none",
        isMyTurn: false,
        badgeLabel: String(status),
        description: "",
      };
  }
}
