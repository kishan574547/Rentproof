import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, ApiClientError } from "../lib/api";
import { formatINR } from "../lib/format";
import type { TenancyListItem } from "../lib/types";
import { PlusCircle, ArrowRight } from "lucide-react";

const STATUS_LABELS: Record<string, { label: string; cls: string }> = {
  pending_invite: { label: "Waiting for invite", cls: "bg-gold/15 text-navy" },
  move_in_open: { label: "Move-in checklist", cls: "bg-teal-soft text-teal" },
  awaiting_owner_review: { label: "Awaiting owner review", cls: "bg-gold/15 text-navy" },
  move_in_disputed: { label: "Move-in disputed", cls: "bg-coral-soft text-coral" },
  move_in_locked: { label: "Move-in locked", cls: "bg-navy text-white" },
  move_out_open: { label: "Move-out", cls: "bg-teal-soft text-teal" },
  deductions_open: { label: "Deductions", cls: "bg-gold/15 text-navy" },
  settled: { label: "Settled", cls: "bg-teal text-white" },
  cancelled: { label: "Cancelled", cls: "bg-navy/10 text-navy-soft" },
};

export function statusBadge(status: string) {
  const s = STATUS_LABELS[status] ?? { label: status, cls: "bg-navy/10 text-navy-soft" };
  return (
    <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${s.cls}`}>
      {s.label}
    </span>
  );
}

export default function Tenancies() {
  const [items, setItems] = useState<TenancyListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<{ tenancies: TenancyListItem[] }>("/tenancies")
      .then((d) => setItems(d.tenancies))
      .catch((e) => setError(e instanceof ApiClientError ? e.message : "Failed to load"));
  }, []);

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="font-display font-bold text-2xl text-navy">My tenancies</h1>
          <p className="text-navy-soft text-sm mt-1">Deposit records you share with an owner or tenant.</p>
        </div>
        <Link
          to="/tenancies/new"
          className="inline-flex items-center gap-1.5 rounded-xl bg-teal text-white text-sm font-semibold px-4 py-2.5 hover:bg-teal/90 transition-colors"
        >
          <PlusCircle size={16} /> New tenancy
        </Link>
      </div>

      {error && <p className="text-coral bg-coral-soft rounded-xl px-4 py-3 text-sm">{error}</p>}

      {items === null && !error && (
        <div className="space-y-3">
          {[0, 1].map((i) => (
            <div key={i} className="h-24 rounded-2xl bg-white border border-navy/10 animate-pulse" />
          ))}
        </div>
      )}

      {items?.length === 0 && (
        <div className="bg-white rounded-2xl border border-dashed border-navy/20 p-10 text-center">
          <p className="font-display font-semibold text-navy">No tenancies yet</p>
          <p className="text-sm text-navy-soft mt-1 mb-5">
            Create one and send the invite link to the other person.
          </p>
          <Link
            to="/tenancies/new"
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal text-white text-sm font-semibold px-4 py-2.5"
          >
            <PlusCircle size={16} /> Create your first tenancy
          </Link>
        </div>
      )}

      <div className="space-y-3">
        {items?.map((t) => (
          <Link
            key={t.id}
            to={`/tenancies/${t.id}`}
            className="block bg-white rounded-2xl border border-navy/10 p-5 hover:border-teal/50 hover:shadow-sm transition-all group"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="font-display font-semibold text-navy">{t.propertyLabel}</h2>
                  {statusBadge(t.status)}
                </div>
                <p className="text-sm text-navy-soft mt-1">
                  You are the <span className="font-semibold capitalize">{t.role}</span>
                  {t.otherParty ? ` · with ${t.otherParty.displayName}` : " · waiting for the other person"}
                </p>
              </div>
              <div className="text-right shrink-0">
                <p className="font-display font-bold text-navy">{formatINR(t.depositPaise)}</p>
                <p className="text-xs text-navy-soft/70">deposit</p>
              </div>
            </div>
            <div className="mt-3 flex items-center justify-between text-xs text-navy-soft/80">
              <span>Move-in: {t.moveInDate}</span>
              <span className="inline-flex items-center gap-1 text-teal font-semibold opacity-0 group-hover:opacity-100 transition-opacity">
                Open <ArrowRight size={12} />
              </span>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
