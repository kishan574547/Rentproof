import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import InnerPageShell from "../components/ui/InnerPageShell";
import Card from "../components/ui/Card";
import Button from "../components/ui/Button";
import LoadingSkeleton from "../components/ui/LoadingSkeleton";
import NoAccess from "./NoAccess";
import { api, ApiClientError } from "../lib/api";
import { formatINR } from "../lib/format";
import type { SettlementResponse } from "../lib/types";
import { Download, AlertTriangle, FileText, CheckCircle, XCircle } from "lucide-react";

function errMsg(e: unknown, fallback: string) {
  return e instanceof ApiClientError ? e.message : fallback;
}

export default function Settlement() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<SettlementResponse | null>(null);
  const [error, setError] = useState<{ status?: number; message: string } | null>(null);
  const [downloadedNotice, setDownloadedNotice] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    api<SettlementResponse>(`/tenancies/${id}/settlement`)
      .then(setData)
      .catch((e) =>
        setError({
          status: e instanceof ApiClientError ? e.status : undefined,
          message: errMsg(e, "Failed to load settlement"),
        }),
      );
  }, [id]);

  const downloadPdf = async () => {
    setDownloading(true);
    setDownloadedNotice(null);
    try {
      const res = await fetch(`/api/tenancies/${id}/settlement.pdf`, { credentials: "include" });
      if (!res.ok) throw new Error("PDF failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `rentproof-settlement-${id}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
      setDownloadedNotice("Settlement PDF downloaded (includes AI suggestions, human decisions, deductions, and balance).");
    } catch {
      setError({ message: "Could not generate the PDF — try again" });
    } finally {
      setDownloading(false);
    }
  };

  if (error?.status === 403) return <NoAccess />;

  if (error && !data) {
    return (
      <InnerPageShell title="Error" subtitle="Could not load settlement.">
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
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          <LoadingSkeleton className="h-24" />
          <LoadingSkeleton className="h-24" />
          <LoadingSkeleton className="h-24" />
          <LoadingSkeleton className="h-24" />
        </div>
        <LoadingSkeleton className="h-64" />
      </InnerPageShell>
    );
  }

  const { summary: s, deductions } = data;

  return (
    <InnerPageShell
      title="Settlement"
      subtitle="Deposit, deductions and what's left."
      actions={
        <Button onClick={downloadPdf} disabled={downloading} loading={downloading}>
          <Download size={16} className="inline mr-1" />
          {downloading ? "Generating…" : "Download PDF"}
        </Button>
      }
    >
      <div className="max-w-4xl space-y-6">
        {downloadedNotice && (
          <div className="rounded-xl bg-teal-soft border border-teal/25 px-4 py-3 text-sm text-teal font-medium rp-tilt-card">
            {downloadedNotice}
          </div>
        )}
        {/* Unresolved disputes warning */}
        <AnimatePresence>
          {s.hasUnresolvedDisputes && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="rounded-xl bg-coral-soft border border-coral/25 px-5 py-4 text-sm text-navy flex items-start gap-3"
            >
              <AlertTriangle size={18} className="text-coral shrink-0 mt-0.5" />
              <span>
                Unresolved disputes remain — proposed and disputed amounts are shown separately and are
                <strong> not</strong> included in the balance below.
              </span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Money summary */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="grid grid-cols-2 lg:grid-cols-4 gap-4"
        >
          <Card className="p-5">
            <div className="flex items-center gap-2 text-navy-soft mb-2">
              <FileText size={16} />
              <p className="text-xs font-semibold uppercase tracking-wide">Deposit</p>
            </div>
            <p className="font-display font-bold text-2xl text-navy">{formatINR(s.depositPaise)}</p>
          </Card>

          <Card className="p-5">
            <div className="flex items-center gap-2 text-coral mb-2">
              <XCircle size={16} />
              <p className="text-xs font-semibold uppercase tracking-wide">Accepted deductions</p>
            </div>
            <p className="font-display font-bold text-2xl text-coral">−{formatINR(s.acceptedDeductionsPaise)}</p>
          </Card>

          <Card className="p-5">
            <div className="flex items-center gap-2 text-gold mb-2">
              <AlertTriangle size={16} />
              <p className="text-xs font-semibold uppercase tracking-wide">Disputed</p>
            </div>
            <p className="font-display font-bold text-2xl text-gold">{formatINR(s.disputedDeductionsPaise)}</p>
          </Card>

          <motion.div
            animate={s.balancePaise >= 0 ? { scale: [1, 1.02, 1] } : {}}
            transition={{ duration: 0.3 }}
            className={`rounded-2xl border p-5 ${s.balancePaise >= 0 ? "bg-gradient-to-br from-teal-soft to-teal-soft/50 border-teal/30" : "bg-gradient-to-br from-coral-soft to-coral-soft/50 border-coral/30"}`}
          >
            <div className="flex items-center gap-2 mb-2">
              <CheckCircle size={16} className={s.balancePaise >= 0 ? "text-teal" : "text-coral"} />
              <p className="text-xs font-semibold uppercase tracking-wide text-navy-soft">Balance</p>
            </div>
            <p className={`font-display font-bold text-2xl ${s.balancePaise >= 0 ? "text-teal" : "text-coral"}`}>
              {formatINR(s.balancePaise)}
            </p>
            <p className="text-xs text-navy-soft/70 mt-1">
              {s.balancePaise >= 0 ? "Refundable to tenant" : "Owed by tenant"}
            </p>
          </motion.div>
        </motion.div>

        {/* Excess warning */}
        <AnimatePresence>
          {s.deductionsAboveDepositPaise > 0 && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="rounded-xl bg-gold/10 border border-gold/30 px-5 py-4 text-sm text-navy flex items-start gap-3"
            >
              <AlertTriangle size={18} className="text-gold shrink-0 mt-0.5" />
              <span>
                Accepted deductions exceed the deposit by{" "}
                <strong>{formatINR(s.deductionsAboveDepositPaise)}</strong>. That excess is shown
                separately — RentProof never moves money, so agree on it directly.
              </span>
            </motion.div>
          )}
        </AnimatePresence>

        {s.proposedDeductionsPaise > 0 && (
          <p className="text-sm text-navy-soft bg-white border border-navy/10 rounded-xl px-4 py-3">
            {formatINR(s.proposedDeductionsPaise)} is still awaiting the tenant's response.
          </p>
        )}

        {/* Deductions list */}
        <div>
          <h2 className="font-display font-semibold text-xl text-navy mb-4">Deductions</h2>
          <div className="space-y-3">
            {deductions.length === 0 && (
              <Card className="p-12 text-center">
                <div className="w-16 h-16 rounded-full bg-teal-soft grid place-items-center mx-auto mb-4">
                  <CheckCircle size={32} className="text-teal" />
                </div>
                <p className="font-display font-semibold text-navy mb-2">No deductions</p>
                <p className="text-sm text-navy-soft">No deductions have been proposed for this tenancy.</p>
              </Card>
            )}
            {deductions.map((d, idx) => (
              <motion.div
                key={d.id}
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: idx * 0.05 }}
              >
                <Card className="p-5">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex-1">
                      <p className="font-semibold text-navy">{d.description}</p>
                      <p className="text-sm text-navy-soft mt-1">{d.reason}</p>
                      {d.status === "disputed" && d.tenantNote && (
                        <p className="text-sm text-coral mt-2 bg-coral-soft rounded-lg px-3 py-2">
                          Tenant disputes: "{d.tenantNote}"
                        </p>
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-display font-bold text-lg text-navy">{formatINR(d.amountPaise)}</p>
                      <span className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold mt-1 ${
                        d.status === "accepted"
                          ? "bg-teal-soft text-teal"
                          : d.status === "disputed"
                          ? "bg-coral-soft text-coral"
                          : "bg-amber-soft text-amber-600"
                      }`}>
                        {d.status === "proposed" ? "Awaiting tenant" : d.status}
                      </span>
                    </div>
                  </div>
                </Card>
              </motion.div>
            ))}
          </div>
        </div>

        {/* PDF info */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.3 }}
          className="flex items-center gap-3 text-sm text-navy-soft bg-white border border-navy/10 rounded-xl px-5 py-4"
        >
          <FileText size={20} className="text-teal flex-shrink-0" />
          <p>
            The PDF includes item-by-item AI suggestions, both sides' human comparison decisions, every deduction and
            its status, unresolved disputes, and the final balance.
          </p>
        </motion.div>
      </div>
    </InnerPageShell>
  );
}
