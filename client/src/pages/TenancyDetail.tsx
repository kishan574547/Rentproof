import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import InnerPageShell from "../components/ui/InnerPageShell";
import Card from "../components/ui/Card";
import Button from "../components/ui/Button";
import StatusBadge from "../components/ui/StatusBadge";
import ScrollReveal from "../components/ui/ScrollReveal";
import LoadingSkeleton from "../components/ui/LoadingSkeleton";
import { api, ApiClientError } from "../lib/api";
import { formatINR } from "../lib/format";
import type { TenancyDetailResponse } from "../lib/types";
import type { Invitation } from "@rentproof/shared";
import { Copy, Check, Link2, ClipboardList, AlertCircle } from "lucide-react";

export default function TenancyDetail() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<TenancyDetailResponse | null>(null);
  const [invite, setInvite] = useState<(Invitation & { id: string }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    api<TenancyDetailResponse>(`/tenancies/${id}`)
      .then(setData)
      .catch((e) =>
        setError(
          e instanceof ApiClientError && e.status === 403
            ? "You don't have access to this tenancy."
            : e instanceof ApiClientError
              ? e.message
              : "Failed to load",
        ),
      );
  }, [id]);

  useEffect(() => {
    if (data?.tenancy.status === "pending_invite") {
      api<{ invite: Invitation & { id: string } }>(`/tenancies/${id}/invite`, { method: "POST" })
        .then((d) => setInvite(d.invite))
        .catch(() => {});
    }
  }, [data, id]);

  if (error) {
    return (
      <InnerPageShell title="No access" subtitle="You don't have permission to view this tenancy.">
        <Card className="p-8 text-center">
          <div className="w-16 h-16 rounded-full bg-coral-soft grid place-items-center mx-auto mb-4">
            <AlertCircle size={32} className="text-coral" />
          </div>
          <p className="text-navy-soft mb-6">{error}</p>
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
  const inviteUrl = invite ? `${window.location.origin}/join/${invite.token}` : null;

  const copy = async () => {
    if (!inviteUrl) return;
    await navigator.clipboard.writeText(inviteUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const steps = [
    { label: "Invite", done: tenancy.status !== "pending_invite" },
    { label: "Move-in", done: ["awaiting_owner_review", "move_in_disputed", "move_in_locked", "move_out_open", "deductions_open", "settled"].includes(tenancy.status) },
    { label: "Review", done: ["move_in_locked", "move_out_open", "deductions_open", "settled"].includes(tenancy.status) },
    { label: "Move-out", done: ["deductions_open", "settled"].includes(tenancy.status) },
    { label: "Settle", done: tenancy.status === "settled" },
  ];

  const currentStepIndex = steps.findIndex((s) => !s.done);

  return (
    <InnerPageShell
      title={tenancy.propertyLabel}
      subtitle={`You are the ${role} · move-in ${tenancy.moveInDate}${tenancy.expectedMoveOutDate ? ` · expected move-out ${tenancy.expectedMoveOutDate}` : ""}`}
      actions={<StatusBadge status={tenancy.status} />}
    >
      <div className="max-w-3xl space-y-6">
        {/* Progress stepper */}
        <Card className="p-6">
          <div className="flex items-center justify-between mb-6">
            <h3 className="font-display font-semibold text-navy">Progress</h3>
            <span className="text-xs text-navy-soft">{Math.min(currentStepIndex + 1, 5)} of 5 steps</span>
          </div>
          <div className="flex items-center gap-2">
            {steps.map((step, idx) => (
              <div key={step.label} className="flex items-center gap-2 flex-1">
                <motion.div
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  transition={{ delay: idx * 0.1 }}
                  className={`w-8 h-8 rounded-full grid place-items-center text-xs font-bold flex-shrink-0 ${
                    step.done
                      ? "bg-teal text-white"
                      : idx === currentStepIndex
                      ? "bg-navy text-gold"
                      : "bg-navy/10 text-navy-soft"
                  }`}
                >
                  {step.done ? <Check size={16} /> : idx + 1}
                </motion.div>
                <span className={`text-xs font-semibold hidden sm:block ${step.done || idx === currentStepIndex ? "text-navy" : "text-navy-soft/60"}`}>
                  {step.label}
                </span>
                {idx < steps.length - 1 && (
                  <div className={`flex-1 h-0.5 rounded ${step.done ? "bg-teal" : "bg-navy/10"}`} />
                )}
              </div>
            ))}
          </div>
        </Card>

        {/* Key details */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Card className="p-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-navy-soft/70 mb-2">Deposit</p>
            <p className="font-display font-bold text-2xl text-navy">{formatINR(tenancy.depositPaise)}</p>
            <p className="text-xs text-navy-soft/70 mt-1">We never move money — this is for records only.</p>
          </Card>
          <Card className="p-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-navy-soft/70 mb-2">People</p>
            <div className="space-y-1 text-sm">
              <p className="text-navy">
                <span className="font-semibold">Owner:</span> {members.owner?.displayName ?? "—"}
              </p>
              <p className="text-navy">
                <span className="font-semibold">Tenant:</span> {members.tenant?.displayName ?? "waiting…"}
              </p>
            </div>
          </Card>
        </div>

        {/* Action buttons based on status */}
        <ScrollReveal>
          <Card className="p-6">
            <h3 className="font-display font-semibold text-navy mb-4">Next steps</h3>
            <div className="flex flex-wrap gap-3">
              {["awaiting_owner_review", "move_in_disputed", "move_in_locked"].includes(tenancy.status) && (
                <Link to={`/tenancies/${tenancy.id}/review`}>
                  <Button variant="secondary">
                    <ClipboardList size={16} className="inline mr-1" />
                    {tenancy.status === "move_in_locked" ? "View review" : "Review checklist"}
                  </Button>
                </Link>
              )}

              {["move_in_locked", "move_out_open", "deductions_open", "settled"].includes(tenancy.status) && (
                <>
                  <Link to={`/tenancies/${tenancy.id}/move-out`}>
                    <Button variant="secondary">
                      <ClipboardList size={16} className="inline mr-1" /> Move-out photos
                    </Button>
                  </Link>
                  <Link to={`/tenancies/${tenancy.id}/compare`}>
                    <Button variant="secondary">Compare</Button>
                  </Link>
                  <Link to={`/tenancies/${tenancy.id}/deductions`}>
                    <Button variant="secondary">Deductions</Button>
                  </Link>
                  <Link to={`/tenancies/${tenancy.id}/settlement`}>
                    <Button>Settlement & PDF</Button>
                  </Link>
                </>
              )}

              {["move_in_open", "awaiting_owner_review", "move_in_disputed", "move_in_locked", "move_out_open", "deductions_open", "settled"].includes(tenancy.status) && (
                <Link to={`/tenancies/${tenancy.id}/checklist`}>
                  <Button variant={tenancy.status === "move_in_open" ? "primary" : "secondary"}>
                    <ClipboardList size={16} className="inline mr-1" /> Move-in checklist
                  </Button>
                </Link>
              )}
            </div>
          </Card>
        </ScrollReveal>

        {/* Invite link */}
        <AnimatePresence>
          {tenancy.status === "pending_invite" && inviteUrl && (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
            >
              <Card className="p-6 border-gold/40 bg-gradient-to-br from-gold/5 to-transparent">
                <div className="flex items-start gap-3 mb-4">
                  <div className="w-10 h-10 rounded-lg bg-gold/20 grid place-items-center flex-shrink-0">
                    <Link2 size={20} className="text-gold" />
                  </div>
                  <div>
                    <h3 className="font-display font-semibold text-navy">Invite link ready</h3>
                    <p className="text-sm text-navy-soft mt-1">
                      Send this private link to the {invite?.role ?? "other person"}. It works once and expires in 7 days.
                    </p>
                  </div>
                </div>
                <div className="flex gap-2">
                  <input
                    readOnly
                    value={inviteUrl}
                    className="flex-1 rounded-xl border border-navy/15 px-4 py-2.5 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-teal"
                    onFocus={(e) => e.target.select()}
                  />
                  <motion.button
                    onClick={copy}
                    whileTap={{ scale: 0.95 }}
                    className="inline-flex items-center gap-2 rounded-xl bg-navy text-white text-sm font-semibold px-5 py-2.5 hover:bg-navy-soft transition-colors"
                  >
                    <AnimatePresence mode="wait">
                      {copied ? (
                        <motion.span
                          key="copied"
                          initial={{ scale: 0 }}
                          animate={{ scale: 1 }}
                          exit={{ scale: 0 }}
                          className="flex items-center gap-2"
                        >
                          <Check size={15} /> Copied!
                        </motion.span>
                      ) : (
                        <motion.span
                          key="copy"
                          initial={{ scale: 0 }}
                          animate={{ scale: 1 }}
                          exit={{ scale: 0 }}
                          className="flex items-center gap-2"
                        >
                          <Copy size={15} /> Copy
                        </motion.span>
                      )}
                    </AnimatePresence>
                  </motion.button>
                </div>
              </Card>
            </motion.div>
          )}
        </AnimatePresence>

        {tenancy.status === "pending_invite" && !invite && (
          <Card className="p-6">
            <LoadingSkeleton className="h-6 w-48 mb-2" />
            <LoadingSkeleton className="h-4 w-full" />
          </Card>
        )}
      </div>
    </InnerPageShell>
  );
}
