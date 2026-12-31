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
  ChevronRight,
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

  return (
    <InnerPageShell
      title={tenancy.propertyLabel}
      subtitle={`You are the ${role} · move-in ${tenancy.moveInDate}${tenancy.expectedMoveOutDate ? ` · end date ${tenancy.expectedMoveOutDate}` : ""}`}
      actions={<StatusBadge status={tenancy.status} />}
    >
      <div className="max-w-3xl space-y-6">
        {/* Timeline + Whose turn */}
        <WorkflowTimeline
          status={tenancy.status}
          role={role}
          tenancyId={tenancy.id}
          hasPendingDeductions={hasPendingDeductions}
        />

        {/* Clear next action CTA */}
        <ScrollReveal>
          <Card className="p-5 bg-gradient-to-r from-teal-soft/50 to-transparent border-teal/30">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-teal grid place-items-center shrink-0">
                  <UserCheck size={20} className="text-white" />
                </div>
                <div>
                  <h3 className="font-display font-semibold text-navy">Your next action</h3>
                  <p className="text-sm text-navy-soft">
                    {(() => {
                      if (tenancy.status === "pending_invite") return "Send the invite to your counterparty";
                      if (tenancy.status === "move_in_open" && role === "tenant") return "Complete the move-in checklist";
                      if (tenancy.status === "awaiting_owner_review" && role === "owner") return "Review the move-in photos";
                      if (tenancy.status === "move_in_locked" && role === "tenant") return "Start the move-out process";
                      if (tenancy.status === "move_out_open" && role === "owner") return "Propose deductions";
                      if (tenancy.status === "deductions_open" && role === "tenant") return "Review proposed deductions";
                      return "View settlement details";
                    })()}
                  </p>
                </div>
              </div>
              <ChevronRight size={20} className="text-teal shrink-0" />
            </div>
          </Card>
        </ScrollReveal>

        {/* Key details */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Card className="p-5 rp-tilt-card">
            <p className="text-xs font-semibold uppercase tracking-wide text-navy-soft/70 mb-2">Deposit</p>
            <p className="font-display font-bold text-2xl text-navy">{formatINR(tenancy.depositPaise)}</p>
            <p className="text-xs text-navy-soft/70 mt-1">We never move money — this is for records only.</p>
          </Card>
          <Card className="p-5 rp-tilt-card">
            <p className="text-xs font-semibold uppercase tracking-wide text-navy-soft/70 mb-2">People</p>
            <div className="space-y-2 text-sm">
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full bg-teal" />
                <p className="text-navy">
                  <span className="font-semibold">Owner:</span> {members.owner?.displayName ?? "waiting…"}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full bg-gold" />
                <p className="text-navy">
                  <span className="font-semibold">Tenant:</span> {members.tenant?.displayName ?? "waiting…"}
                </p>
              </div>
            </div>
          </Card>
        </div>

        {/* Action buttons based on role and step */}
        <ScrollReveal>
          <Card className="p-6">
            <h3 className="font-display font-semibold text-navy mb-4">Pages & actions</h3>
            <div className="flex flex-wrap gap-3">
              {tenancy.status === "pending_invite" && (
                <Link to={`/tenancies/${tenancy.id}/invite`}>
                  <Button>
                    <span className="inline-flex items-center gap-1.5">
                      <Send size={15} /> Send invite
                    </span>
                  </Button>
                </Link>
              )}

              {tenancy.status !== "pending_invite" && (
                <Link to={`/tenancies/${tenancy.id}/checklist`}>
                  <Button
                    variant={
                      role === "tenant" && ["move_in_open", "move_in_disputed"].includes(tenancy.status)
                        ? "primary"
                        : "secondary"
                    }
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <ClipboardList size={16} />
                      {role === "tenant" && ["move_in_open", "move_in_disputed"].includes(tenancy.status)
                        ? "Edit move-in checklist"
                        : "Move-in checklist"}
                    </span>
                  </Button>
                </Link>
              )}

              {["awaiting_owner_review", "move_in_disputed", "move_in_locked", "move_out_open", "deductions_open", "settled"].includes(
                tenancy.status,
              ) && (
                <Link to={`/tenancies/${tenancy.id}/review`}>
                  <Button variant={role === "owner" && tenancy.status === "awaiting_owner_review" ? "primary" : "secondary"}>
                    <span className="inline-flex items-center gap-1.5">
                      <ClipboardList size={16} />
                      {tenancy.status === "awaiting_owner_review" && role === "owner"
                        ? "Review move-in"
                        : "Move-in review"}
                    </span>
                  </Button>
                </Link>
              )}

              {["move_in_locked", "move_out_open", "deductions_open", "settled"].includes(tenancy.status) && (
                <>
                  <Link to={`/tenancies/${tenancy.id}/move-out`}>
                    <Button
                      variant={
                        role === "tenant" && ["move_in_locked", "move_out_open"].includes(tenancy.status)
                          ? "primary"
                          : "secondary"
                      }
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Camera size={16} />
                        {tenancy.status === "move_in_locked" && role === "tenant"
                          ? "Start move-out"
                          : "Move-out media"}
                      </span>
                    </Button>
                  </Link>
                  <Link to={`/tenancies/${tenancy.id}/compare`}>
                    <Button variant="secondary">
                      <span className="inline-flex items-center gap-1.5">
                        <ArrowLeftRight size={16} /> Comparison
                      </span>
                    </Button>
                  </Link>
                  <Link to={`/tenancies/${tenancy.id}/deductions`}>
                    <Button
                      variant={
                        (role === "owner" && tenancy.status === "move_out_open") ||
                        (role === "tenant" && tenancy.status === "deductions_open")
                          ? "primary"
                          : "secondary"
                      }
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <IndianRupee size={16} />
                        {role === "owner" ? "Propose / view deductions" : "Deductions"}
                      </span>
                    </Button>
                  </Link>
                  <Link to={`/tenancies/${tenancy.id}/settlement`}>
                    <Button variant="secondary">
                      <span className="inline-flex items-center gap-1.5">
                        <FileText size={16} /> View settlement
                      </span>
                    </Button>
                  </Link>
                </>
              )}

              <Link to={`/tenancies/${tenancy.id}/history`}>
                <Button variant="ghost">
                  <span className="inline-flex items-center gap-1.5">
                    <HistoryIcon size={16} /> Activity history
                  </span>
                </Button>
              </Link>
            </div>
          </Card>
        </ScrollReveal>
      </div>
    </InnerPageShell>
  );
}
