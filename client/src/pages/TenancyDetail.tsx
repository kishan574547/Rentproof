import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import InnerPageShell from "../components/ui/InnerPageShell";
import Card from "../components/ui/Card";
import Button from "../components/ui/Button";
import StatusBadge from "../components/ui/StatusBadge";
import ScrollReveal from "../components/ui/ScrollReveal";
import LoadingSkeleton from "../components/ui/LoadingSkeleton";
import WorkflowTimeline from "../components/WorkflowTimeline";
import NoAccess from "./NoAccess";
import { api, ApiClientError } from "../lib/api";
import { formatINR } from "../lib/format";
import type { TenancyDetailResponse, SettlementResponse } from "../lib/types";
import {
  ClipboardList,
  AlertCircle,
  Send,
  History as HistoryIcon,
  ArrowLeftRight,
  FileText,
  IndianRupee,
  Camera,
  UserCheck,
  ArrowRight,
  CheckCircle2,
} from "lucide-react";

export default function TenancyDetail() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<TenancyDetailResponse | null>(null);
  const [hasPendingDeductions, setHasPendingDeductions] = useState<boolean>(false);
  const [error, setError] = useState<{ status?: number; message: string } | null>(null);

  useEffect(() => {
    if (!id) return;
    api<TenancyDetailResponse>(`/tenancies/${id}`)
      .then((d) => {
        setData(d);
        if (["move_out_open", "deductions_open", "settled"].includes(d.tenancy.status)) {
          api<SettlementResponse>(`/tenancies/${id}/settlement`)
            .then((s) => setHasPendingDeductions(s.summary.proposedDeductionsPaise > 0))
            .catch(() => {});
        }
      })
      .catch((e) =>
        setError({
          status: e instanceof ApiClientError ? e.status : undefined,
          message: e instanceof ApiClientError ? e.message : "Failed to load",
        }),
      );
  }, [id]);

  if (error?.status === 403) {
    return <NoAccess />;
  }

  if (error) {
    return (
      <InnerPageShell title="Could not load tenancy" subtitle="Something went wrong loading this record.">
        <Card className="p-8 text-center">
          <div className="w-16 h-16 rounded-full bg-coral-soft grid place-items-center mx-auto mb-4">
            <AlertCircle size={32} className="text-coral" />
          </div>
          <p className="text-navy-soft mb-6">{error.message}</p>
          <Link to="/tenancies">
            <Button variant="secondary">Back to my tenancies</Button>
          </Link>
        </Card>
      </InnerPageShell>
    );
  }

  if (!data) {
    return (
      <InnerPageShell>
        <LoadingSkeleton className="h-12 mb-6" />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
          <LoadingSkeleton className="h-24" />
          <LoadingSkeleton className="h-24" />
        </div>
        <LoadingSkeleton className="h-32" />
      </InnerPageShell>
    );
  }

  const { tenancy, role, members } = data;

  const nextAction = (() => {
    if (tenancy.status === "pending_invite") {
      return {
        text: "Share the single-use invite link with the other party so they can join.",
        cta: "Invite counterparty",
        to: `/tenancies/${tenancy.id}/invite`,
      };
    }
    if (["move_in_open", "move_in_disputed"].includes(tenancy.status)) {
      if (role === "tenant") {
        return {
          text:
            tenancy.status === "move_in_disputed"
              ? "Update disputed items with photos/comments and resubmit the move-in checklist."
              : "Add rooms and upload move-in photos or short videos, then submit for owner approval.",
          cta: tenancy.status === "move_in_disputed" ? "Fix & resubmit checklist" : "Open move-in checklist",
          to: `/tenancies/${tenancy.id}/checklist`,
        };
      }
      return {
        text: "Waiting for the tenant to upload move-in room photos/videos and submit the checklist.",
        cta: "View checklist progress",
        to: `/tenancies/${tenancy.id}/checklist`,
      };
    }
    if (tenancy.status === "awaiting_owner_review") {
      return {
        text:
          role === "owner"
            ? "Review the tenant's move-in photos and accept or dispute each item to lock the record."
            : "Waiting for the owner to review and accept every move-in item.",
        cta: role === "owner" ? "Review move-in items" : "View review status",
        to: `/tenancies/${tenancy.id}/review`,
      };
    }
    if (tenancy.status === "move_in_locked") {
      return {
        text:
          role === "tenant"
            ? "Move-in evidence is permanently locked. Start move-out when you are ready to vacate."
            : "Move-in evidence is permanently locked. Waiting for the tenant to start move-out.",
        cta: role === "tenant" ? "Start move-out" : "View locked record",
        to: role === "tenant" ? `/tenancies/${tenancy.id}/move-out` : `/tenancies/${tenancy.id}/review`,
      };
    }
    if (tenancy.status === "move_out_open") {
      return {
        text:
          role === "tenant"
            ? "Upload move-out photos/videos using your move-in guide, then compare with AI or manually."
            : "Compare move-in vs move-out photos and propose any deposit deductions.",
        cta: role === "tenant" ? "Capture move-out media" : "Compare & propose deductions",
        to: role === "tenant" ? `/tenancies/${tenancy.id}/move-out` : `/tenancies/${tenancy.id}/compare`,
      };
    }
    if (tenancy.status === "deductions_open") {
      return {
        text:
          role === "tenant"
            ? "Accept or dispute each proposed deduction and download your settlement PDF."
            : "Track tenant responses to proposed deductions and view the settlement summary.",
        cta: hasPendingDeductions && role === "tenant" ? "Respond to deductions" : "View settlement",
        to:
          hasPendingDeductions && role === "tenant"
            ? `/tenancies/${tenancy.id}/deductions`
            : `/tenancies/${tenancy.id}/settlement`,
      };
    }
    return {
      text: "Review final deposit balance and download the signed-off settlement PDF.",
      cta: "View settlement & PDF",
      to: `/tenancies/${tenancy.id}/settlement`,
    };
  })();

  const actionTiles = [
    ...(tenancy.status === "pending_invite"
      ? [
          {
            to: `/tenancies/${tenancy.id}/invite`,
            title: "Send invite",
            desc: "Copy, email, or WhatsApp the 7-day single-use invite link",
            icon: Send,
            primary: true,
          },
        ]
      : [
          {
            to: `/tenancies/${tenancy.id}/checklist`,
            title:
              role === "tenant" && ["move_in_open", "move_in_disputed"].includes(tenancy.status)
                ? "Edit move-in checklist"
                : "Move-in checklist",
            desc: "Rooms, items, conditions, and move-in photos/videos",
            icon: ClipboardList,
            primary: role === "tenant" && ["move_in_open", "move_in_disputed"].includes(tenancy.status),
          },
        ]),
    ...(["awaiting_owner_review", "move_in_disputed", "move_in_locked", "move_out_open", "deductions_open", "settled"].includes(
      tenancy.status,
    )
      ? [
          {
            to: `/tenancies/${tenancy.id}/review`,
            title: tenancy.status === "awaiting_owner_review" && role === "owner" ? "Review move-in" : "Move-in approval",
            desc: "Owner item-by-item acceptance, disputes, and lock status",
            icon: CheckCircle2,
            primary: role === "owner" && tenancy.status === "awaiting_owner_review",
          },
        ]
      : []),
    ...(["move_in_locked", "move_out_open", "deductions_open", "settled"].includes(tenancy.status)
      ? [
          {
            to: `/tenancies/${tenancy.id}/move-out`,
            title: tenancy.status === "move_in_locked" && role === "tenant" ? "Start move-out" : "Move-out media",
            desc: "Capture move-out photos & videos with move-in angle guide",
            icon: Camera,
            primary: role === "tenant" && ["move_in_locked", "move_out_open"].includes(tenancy.status),
          },
          {
            to: `/tenancies/${tenancy.id}/compare`,
            title: "Comparison (AI & manual)",
            desc: "Side-by-side move-in vs move-out media and Agree/Disagree",
            icon: ArrowLeftRight,
            primary: false,
          },
          {
            to: `/tenancies/${tenancy.id}/deductions`,
            title: role === "owner" ? "Propose / view deductions" : "Deductions",
            desc: "Itemized deposit deductions, reasons, and dispute tracking",
            icon: IndianRupee,
            primary:
              (role === "owner" && tenancy.status === "move_out_open") ||
              (role === "tenant" && tenancy.status === "deductions_open"),
          },
          {
            to: `/tenancies/${tenancy.id}/settlement`,
            title: "Settlement & PDF",
            desc: "Deposit balance, unresolved disputes, and downloadable PDF",
            icon: FileText,
            primary: false,
          },
        ]
      : []),
    {
      to: `/tenancies/${tenancy.id}/history`,
      title: "Activity history",
      desc: "Immutable timestamped audit trail of every action",
      icon: HistoryIcon,
      primary: false,
    },
  ];

  return (
    <InnerPageShell
      title={tenancy.propertyLabel}
      subtitle={`You are the ${role} · move-in ${tenancy.moveInDate}${tenancy.expectedMoveOutDate ? ` · end date ${tenancy.expectedMoveOutDate}` : ""}`}
      actions={<StatusBadge status={tenancy.status} />}
    >
      <div className="space-y-6">
        {/* Timeline + Whose turn */}
        <WorkflowTimeline
          status={tenancy.status}
          role={role}
          tenancyId={tenancy.id}
          hasPendingDeductions={hasPendingDeductions}
        />

        {/* Clickable Next Action Banner */}
        <ScrollReveal>
          <Card className="p-5 sm:p-6 bg-gradient-to-r from-teal-soft/60 via-white to-white border-teal/30" noHover>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start sm:items-center gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-teal grid place-items-center shrink-0 shadow-xs">
                  <UserCheck size={20} className="text-white" />
                </div>
                <div>
                  <h3 className="font-display font-semibold text-navy text-base">Recommended next step</h3>
                  <p className="text-xs sm:text-sm text-navy-soft mt-0.5">{nextAction.text}</p>
                </div>
              </div>
              <Link to={nextAction.to} className="shrink-0">
                <Button>
                  <span className="inline-flex items-center gap-1.5">
                    {nextAction.cta} <ArrowRight size={15} />
                  </span>
                </Button>
              </Link>
            </div>
          </Card>
        </ScrollReveal>

        {/* Key Tenancy Metadata */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Card className="p-5" noHover>
            <p className="text-xs font-semibold uppercase tracking-wide text-navy-soft/70 mb-1.5">Security deposit</p>
            <p className="font-display font-bold text-2xl text-navy">{formatINR(tenancy.depositPaise)}</p>
            <p className="text-xs text-navy-soft/70 mt-1">Recorded for evidence only — RentProof never moves money.</p>
          </Card>
          <Card className="p-5" noHover>
            <p className="text-xs font-semibold uppercase tracking-wide text-navy-soft/70 mb-2">Participants</p>
            <div className="space-y-2 text-sm">
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full bg-teal" />
                <p className="text-navy">
                  <span className="font-semibold">Owner:</span> {members.owner?.displayName ?? "Waiting to join…"}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full bg-gold" />
                <p className="text-navy">
                  <span className="font-semibold">Tenant:</span> {members.tenant?.displayName ?? "Waiting to join…"}
                </p>
              </div>
            </div>
          </Card>
        </div>

        {/* Clean SaaS Workflow Modules Grid */}
        <ScrollReveal>
          <div className="space-y-3">
            <h3 className="font-display font-semibold text-navy text-base">Workflow modules</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {actionTiles.map((tile) => {
                const Icon = tile.icon;
                return (
                  <Link key={tile.to} to={tile.to} className="block group">
                    <Card
                      className={`p-4 h-full flex items-start gap-3.5 transition-all ${
                        tile.primary
                          ? "border-teal/45 ring-1 ring-teal/20 bg-teal-soft/20"
                          : "hover:border-teal/35"
                      }`}
                    >
                      <div
                        className={`w-10 h-10 rounded-xl grid place-items-center shrink-0 transition-colors ${
                          tile.primary
                            ? "bg-teal text-white"
                            : "bg-navy/5 text-navy group-hover:bg-teal-soft group-hover:text-teal"
                        }`}
                      >
                        <Icon size={18} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-display font-semibold text-sm text-navy group-hover:text-teal transition-colors">
                            {tile.title}
                          </span>
                          <ArrowRight
                            size={15}
                            className="text-navy-soft/50 group-hover:text-teal group-hover:translate-x-0.5 transition-all shrink-0"
                          />
                        </div>
                        <p className="text-xs text-navy-soft mt-1 leading-relaxed">{tile.desc}</p>
                      </div>
                    </Card>
                  </Link>
                );
              })}
            </div>
          </div>
        </ScrollReveal>
      </div>
    </InnerPageShell>
  );
}
