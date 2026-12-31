import { useEffect, useState, type FormEvent } from "react";
import { useParams } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import InnerPageShell from "../components/ui/InnerPageShell";
import Card from "../components/ui/Card";
import Button from "../components/ui/Button";
import LoadingSkeleton from "../components/ui/LoadingSkeleton";
import NoAccess from "./NoAccess";
import { api, ApiClientError } from "../lib/api";
import { formatINR, rupeesToPaise } from "../lib/format";
import type { SettlementResponse, ChecklistResponse } from "../lib/types";
import type { Deduction } from "@rentproof/shared";
import { Plus, Check, X, AlertCircle } from "lucide-react";

function errMsg(e: unknown, fallback: string) {
  return e instanceof ApiClientError ? e.message : fallback;
}

const statusPill = (s: string) => {
  const map: Record<string, string> = {
    proposed: "bg-gold/15 text-navy",
    accepted: "bg-teal-soft text-teal",
    disputed: "bg-coral-soft text-coral",
  };
  return (
    <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${map[s] ?? "bg-navy/10 text-navy-soft"}`}>
      {s === "proposed" ? "Awaiting tenant" : s}
    </span>
  );
};

function DeductionCard({
  ded,
  itemName,
  isTenant,
  open,
  onResponded,
}: {
  ded: Deduction & { id: string };
  itemName?: string;
  isTenant: boolean;
  open: boolean;
  onResponded: () => void;
}) {
  const [disputing, setDisputing] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const respond = async (action: "accept" | "dispute") => {
    setBusy(true);
    setError(null);
    try {
      await api(`/deductions/${ded.id}/respond`, {
        method: "POST",
        body: { action, note: action === "dispute" ? note.trim() : undefined },
      });
      onResponded();
      setDisputing(false);
    } catch (e) {
      setError(errMsg(e, "Could not save"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-navy/10 bg-bg/50 p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-semibold text-navy text-sm">{ded.description}</p>
          <p className="text-xs text-navy-soft mt-0.5">
            {itemName ? `Item: ${itemName} · ` : ""}Reason: {ded.reason}
          </p>
          {ded.tenantNote && (
            <p className="text-xs text-coral mt-1">Tenant: “{ded.tenantNote}”</p>
          )}
        </div>
        <div className="text-right shrink-0">
          <p className="font-display font-bold text-navy">{formatINR(ded.amountPaise)}</p>
          {statusPill(ded.status)}
        </div>
      </div>

      {isTenant && open && ded.status === "proposed" && !disputing && (
        <div className="flex gap-2 mt-3">
          <button
            onClick={() => respond("accept")}
            disabled={busy}
            className="inline-flex items-center gap-1 rounded-lg bg-teal text-white text-xs font-semibold px-3 py-1.5 hover:bg-teal/90 disabled:opacity-50"
          >
            <Check size={13} /> Accept
          </button>
          <button
            onClick={() => setDisputing(true)}
            disabled={busy}
            className="inline-flex items-center gap-1 rounded-lg border border-coral/40 text-coral text-xs font-semibold px-3 py-1.5 hover:bg-coral-soft disabled:opacity-50"
          >
            <X size={13} /> Dispute
          </button>
        </div>
      )}

      {isTenant && open && disputing && (
        <div className="mt-3 space-y-2 rounded-lg border border-coral/30 p-3">
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Why are you disputing this?"
            rows={2}
            className="w-full rounded-lg border border-navy/15 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-coral"
          />
          {error && <p className="text-xs text-coral">{error}</p>}
          <div className="flex gap-2">
            <button
              onClick={() => respond("dispute")}
              disabled={busy || !note.trim()}
              className="rounded-lg bg-coral text-white text-xs font-semibold px-3 py-1.5 disabled:opacity-50"
            >
              Send dispute
            </button>
            <button onClick={() => setDisputing(false)} className="text-xs text-navy-soft px-2 py-1.5">
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function Deductions() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<SettlementResponse | null>(null);
  const [checklist, setChecklist] = useState<ChecklistResponse | null>(null);
  const [error, setError] = useState<{ status?: number; message: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ description: "", amount: "", reason: "", itemId: "" });
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const load = () =>
    api<SettlementResponse>(`/tenancies/${id}/settlement`)
      .then(setData)
      .catch((e) =>
        setError({
          status: e instanceof ApiClientError ? e.status : undefined,
          message: errMsg(e, "Failed to load deductions"),
        }),
      );

  useEffect(() => {
    void load();
    api<ChecklistResponse>(`/tenancies/${id}/checklist`).then(setChecklist).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const isOwner = data?.role === "owner";
  // Tenancy status comes from the checklist payload.
  const status = checklist?.tenancy.status ?? "";
  const deductionsOpen = status === "deductions_open" || status === "move_out_open";

  const itemName = (itemId?: string) =>
    checklist?.rooms.flatMap((r) => r.items).find((i) => i.id === itemId)?.name;

  const propose = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.description.trim()) {
      setFormError("Please enter what this deduction is for");
      return;
    }
    if (!form.amount) {
      setFormError("Please enter an amount");
      return;
    }
    if (!form.reason.trim()) {
      setFormError("Please enter a reason for this deduction");
      return;
    }
    const amountPaise = rupeesToPaise(form.amount);
    if (!Number.isFinite(amountPaise) || amountPaise <= 0) {
      setFormError("Enter a valid amount above ₹0");
      return;
    }
    setBusy(true);
    setFormError(null);
    try {
      await api(`/tenancies/${id}/deductions`, {
        method: "POST",
        body: {
          description: form.description.trim(),
          amountPaise,
          reason: form.reason.trim(),
          itemId: form.itemId || undefined,
        },
      });
      setForm({ description: "", amount: "", reason: "", itemId: "" });
      setShowForm(false);
      setNotice("Deduction proposed — the tenant has been notified.");
      await load();
    } catch (err) {
      setFormError(errMsg(err, "Could not propose deduction"));
    } finally {
      setBusy(false);
    }
  };

  if (error?.status === 403) return <NoAccess />;

  if (error) {
    return (
      <InnerPageShell title="Error" subtitle="Could not load deductions.">
        <Card className="p-8">
          <p className="text-coral bg-coral-soft rounded-lg px-4 py-3 text-sm">{error.message}</p>
        </Card>
      </InnerPageShell>
    );
  }

  if (!data) {
    return (
      <InnerPageShell>
        <LoadingSkeleton className="h-12 mb-6" />
        <div className="space-y-4">
          <LoadingSkeleton className="h-32" />
          <LoadingSkeleton className="h-32" />
        </div>
      </InnerPageShell>
    );
  }

  const allItems = checklist?.rooms.flatMap((r) => r.items) ?? [];
  const acceptedTotal = data.deductions.filter((d) => d.status === "accepted").reduce((sum, d) => sum + d.amountPaise, 0);
  const disputedTotal = data.deductions.filter((d) => d.status === "disputed").reduce((sum, d) => sum + d.amountPaise, 0);
  const proposedTotal = data.deductions.filter((d) => d.status === "proposed").reduce((sum, d) => sum + d.amountPaise, 0);

  return (
    <InnerPageShell
      title="Deductions"
      subtitle={isOwner ? "Propose amounts you believe are owed from the deposit." : "Review each proposed deduction."}
      actions={
        isOwner && deductionsOpen ? (
          <Button onClick={() => setShowForm((s) => !s)}>
            <Plus size={16} className="inline mr-1" /> Propose deduction
          </Button>
        ) : undefined
      }
    >
      <div className="max-w-4xl space-y-6">
        {notice && (
          <div className="rounded-xl bg-teal-soft border border-teal/25 px-4 py-3 text-sm text-teal font-medium">
            {notice}
          </div>
        )}
        {/* Money summary */}
        {data.deductions.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="grid grid-cols-2 lg:grid-cols-4 gap-4"
          >
            <Card className="p-4 text-center">
              <p className="text-xs font-semibold uppercase tracking-wide text-navy-soft/70 mb-1">Accepted</p>
              <p className="font-display font-bold text-xl text-teal">{formatINR(acceptedTotal)}</p>
            </Card>
            <Card className="p-4 text-center">
              <p className="text-xs font-semibold uppercase tracking-wide text-navy-soft/70 mb-1">Disputed</p>
              <p className="font-display font-bold text-xl text-coral">{formatINR(disputedTotal)}</p>
            </Card>
            <Card className="p-4 text-center">
              <p className="text-xs font-semibold uppercase tracking-wide text-navy-soft/70 mb-1">Proposed</p>
              <p className="font-display font-bold text-xl text-gold">{formatINR(proposedTotal)}</p>
            </Card>
            <Card className="p-4 text-center bg-gradient-to-br from-navy/5 to-transparent">
              <p className="text-xs font-semibold uppercase tracking-wide text-navy-soft/70 mb-1">Total</p>
              <p className="font-display font-bold text-xl text-navy">{formatINR(acceptedTotal + disputedTotal + proposedTotal)}</p>
            </Card>
          </motion.div>
        )}

        {status === "move_in_locked" && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-sm text-navy-soft bg-white border border-navy/10 rounded-xl px-4 py-3 flex items-center gap-2"
          >
            <AlertCircle size={16} className="text-gold" />
            The move-in record must be locked and move-out started before deductions can be proposed.
          </motion.div>
        )}

        <AnimatePresence>
          {showForm && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.2 }}
            >
              <Card className="p-6">
                <h3 className="font-display font-semibold text-navy mb-4">Propose deduction</h3>
                <form onSubmit={propose} noValidate className="space-y-4">
                  {formError && (
                    <motion.div
                      initial={{ opacity: 0, y: -10 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="text-sm text-coral bg-coral-soft rounded-lg px-4 py-3 border border-coral/20"
                    >
                      {formError}
                    </motion.div>
                  )}
                  <div>
                    <label className="block text-sm font-semibold text-navy mb-1.5">What is this for?</label>
                    <input
                      value={form.description}
                      onChange={(e) => setForm({ ...form, description: e.target.value })}
                      placeholder="e.g. Replacement of broken window pane"
                      className="w-full rounded-xl border border-navy/15 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal focus:border-teal transition-all"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-semibold text-navy mb-1.5">Amount (₹)</label>
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={form.amount}
                        onChange={(e) => setForm({ ...form, amount: e.target.value })}
                        className="w-full rounded-xl border border-navy/15 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal focus:border-teal transition-all"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-semibold text-navy mb-1.5">Linked item (optional)</label>
                      <select
                        value={form.itemId}
                        onChange={(e) => setForm({ ...form, itemId: e.target.value })}
                        className="w-full rounded-xl border border-navy/15 px-4 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal focus:border-teal transition-all"
                      >
                        <option value="">General / whole property</option>
                        {allItems.map((i) => (
                          <option key={i.id} value={i.id}>{i.name}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-navy mb-1.5">Reason</label>
                    <textarea
                      rows={3}
                      value={form.reason}
                      onChange={(e) => setForm({ ...form, reason: e.target.value })}
                      placeholder="Why should this amount be deducted?"
                      className="w-full rounded-xl border border-navy/15 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal focus:border-teal transition-all resize-none"
                    />
                  </div>
                  <div className="flex gap-3">
                    <Button type="submit" disabled={busy} loading={busy}>
                      <Plus size={16} className="inline mr-1" /> Propose
                    </Button>
                    <Button type="button" variant="secondary" onClick={() => setShowForm(false)}>
                      Cancel
                    </Button>
                  </div>
                </form>
              </Card>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="space-y-3">
          {data.deductions.length === 0 && (
            <Card className="p-12 text-center">
              <div className="w-16 h-16 rounded-full bg-teal-soft grid place-items-center mx-auto mb-4">
                <Check size={32} className="text-teal" />
              </div>
              <p className="font-display font-semibold text-navy mb-2">No deductions yet</p>
              <p className="text-sm text-navy-soft">Deductions will appear here once proposed.</p>
            </Card>
          )}
          {data.deductions.map((ded, idx) => (
            <motion.div
              key={ded.id}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: idx * 0.05 }}
            >
              <DeductionCard
                ded={ded}
                itemName={itemName(ded.itemId)}
                isTenant={data.role === "tenant"}
                open={deductionsOpen}
                onResponded={() => {
                  setNotice("Response saved.");
                  void load();
                }}
              />
            </motion.div>
          ))}
        </div>
      </div>
    </InnerPageShell>
  );
}
