import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import BackButton from "../components/BackButton";
import { api, ApiClientError } from "../lib/api";
import { formatINR } from "../lib/format";
import type { SettlementResponse } from "../lib/types";
import { Download, AlertTriangle, FileText, Loader2 } from "lucide-react";

function errMsg(e: unknown, fallback: string) {
  return e instanceof ApiClientError ? e.message : fallback;
}

export default function Settlement() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<SettlementResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    api<SettlementResponse>(`/tenancies/${id}/settlement`)
      .then(setData)
      .catch((e) => setError(errMsg(e, "Failed to load settlement")));
  }, [id]);

  const downloadPdf = async () => {
    setDownloading(true);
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
    } catch {
      setError("Could not generate the PDF — try again");
    } finally {
      setDownloading(false);
    }
  };

  if (error && !data) {
    return (
      <div>
        <BackButton fallback={`/tenancies/${id}`} />
        <div className="bg-coral-soft border border-coral/20 rounded-2xl p-6 text-coral text-sm">{error}</div>
      </div>
    );
  }
  if (!data) return <div className="h-40 rounded-2xl bg-white border border-navy/10 animate-pulse" />;

  const { summary: s, deductions } = data;

  return (
    <div className="max-w-3xl">
      <BackButton fallback={`/tenancies/${id}`} />
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h1 className="font-display font-bold text-2xl text-navy">Settlement</h1>
          <p className="text-navy-soft text-sm mt-1">Deposit, deductions and what's left.</p>
        </div>
        <button
          onClick={downloadPdf}
          disabled={downloading}
          className="inline-flex items-center gap-1.5 rounded-xl bg-navy text-white text-sm font-semibold px-4 py-2.5 hover:bg-navy-soft disabled:opacity-50"
        >
          {downloading ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />}
          Download PDF
        </button>
      </div>

      {error && <p className="text-sm text-coral mt-3">{error}</p>}

      {s.hasUnresolvedDisputes && (
        <div className="mt-4 rounded-xl bg-coral-soft border border-coral/25 px-4 py-3 text-sm text-navy flex items-start gap-2">
          <AlertTriangle size={16} className="text-coral shrink-0 mt-0.5" />
          <span>
            Unresolved disputes remain — proposed and disputed amounts are shown separately and are
            <strong> not</strong> included in the balance below.
          </span>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-6">
        <div className="bg-white rounded-2xl border border-navy/10 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-navy-soft/70">Deposit</p>
          <p className="font-display font-bold text-lg text-navy mt-1">{formatINR(s.depositPaise)}</p>
        </div>
        <div className="bg-white rounded-2xl border border-navy/10 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-navy-soft/70">Accepted deductions</p>
          <p className="font-display font-bold text-lg text-coral mt-1">−{formatINR(s.acceptedDeductionsPaise)}</p>
        </div>
        <div className="bg-white rounded-2xl border border-navy/10 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-navy-soft/70">Disputed</p>
          <p className="font-display font-bold text-lg text-gold mt-1">{formatINR(s.disputedDeductionsPaise)}</p>
        </div>
        <div className={`rounded-2xl border p-4 ${s.balancePaise >= 0 ? "bg-teal-soft/60 border-teal/30" : "bg-coral-soft border-coral/30"}`}>
          <p className="text-xs font-semibold uppercase tracking-wide text-navy-soft/70">Balance</p>
          <p className={`font-display font-bold text-lg mt-1 ${s.balancePaise >= 0 ? "text-teal" : "text-coral"}`}>
            {formatINR(s.balancePaise)}
          </p>
        </div>
      </div>

      {s.deductionsAboveDepositPaise > 0 && (
        <div className="mt-4 rounded-xl bg-gold/10 border border-gold/30 px-4 py-3 text-sm text-navy">
          Accepted deductions exceed the deposit by{" "}
          <strong>{formatINR(s.deductionsAboveDepositPaise)}</strong>. That excess is shown
          separately — RentProof never moves money, so agree on it directly.
        </div>
      )}
      {s.proposedDeductionsPaise > 0 && (
        <p className="text-sm text-navy-soft mt-3">
          {formatINR(s.proposedDeductionsPaise)} is still awaiting the tenant's response.
        </p>
      )}

      <h2 className="font-display font-semibold text-lg text-navy mt-8 mb-3">Deductions</h2>
      <div className="space-y-3">
        {deductions.length === 0 && (
          <div className="bg-white rounded-2xl border border-dashed border-navy/20 p-8 text-center text-sm text-navy-soft">
            No deductions proposed.
          </div>
        )}
        {deductions.map((d) => (
          <div key={d.id} className="bg-white rounded-xl border border-navy/10 p-4 flex items-start justify-between gap-3">
            <div>
              <p className="font-semibold text-navy text-sm">{d.description}</p>
              <p className="text-xs text-navy-soft mt-0.5">{d.reason}</p>
              {d.status === "disputed" && d.tenantNote && (
                <p className="text-xs text-coral mt-1">Tenant disputes: “{d.tenantNote}”</p>
              )}
            </div>
            <div className="text-right shrink-0">
              <p className="font-display font-bold text-navy">{formatINR(d.amountPaise)}</p>
              <p className={`text-xs font-semibold ${d.status === "accepted" ? "text-teal" : d.status === "disputed" ? "text-coral" : "text-navy-soft"}`}>
                {d.status === "proposed" ? "Awaiting tenant" : d.status}
              </p>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-8 flex items-center gap-2 text-xs text-navy-soft/70">
        <FileText size={13} />
        The PDF includes every deduction, its status and the final balance — unresolved disputes
        are clearly marked inside it.
      </div>
    </div>
  );
}

