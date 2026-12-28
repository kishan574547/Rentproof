import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import BackButton from "../components/BackButton";
import { statusBadge } from "./Tenancies";
import { api, ApiClientError } from "../lib/api";
import { formatINR } from "../lib/format";
import type { TenancyDetailResponse } from "../lib/types";
import type { Invitation } from "@rentproof/shared";
import { Copy, Check, Link2, ClipboardList } from "lucide-react";
import { Link } from "react-router-dom";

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

  // While waiting for the other person, fetch (or create) the invite link.
  useEffect(() => {
    if (data?.tenancy.status === "pending_invite") {
      api<{ invite: Invitation & { id: string } }>(`/tenancies/${id}/invite`, { method: "POST" })
        .then((d) => setInvite(d.invite))
        .catch(() => {});
    }
  }, [data, id]);

  if (error) {
    return (
      <div>
        <BackButton />
        <div className="bg-coral-soft border border-coral/20 rounded-2xl p-6 text-coral">
          <p className="font-semibold">No access</p>
          <p className="text-sm mt-1">{error}</p>
        </div>
      </div>
    );
  }
  if (!data) return <div className="h-40 rounded-2xl bg-white border border-navy/10 animate-pulse" />;

  const { tenancy, role, members } = data;
  const inviteUrl = invite ? `${window.location.origin}/join/${invite.token}` : null;

  const copy = async () => {
    if (!inviteUrl) return;
    await navigator.clipboard.writeText(inviteUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="max-w-2xl">
      <BackButton />
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h1 className="font-display font-bold text-2xl text-navy">{tenancy.propertyLabel}</h1>
          <p className="text-navy-soft text-sm mt-1 capitalize">
            You are the {role} · move-in {tenancy.moveInDate}
            {tenancy.expectedMoveOutDate ? ` · expected move-out ${tenancy.expectedMoveOutDate}` : ""}
          </p>
        </div>
        {statusBadge(tenancy.status)}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-6">
        <div className="bg-white rounded-2xl border border-navy/10 p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-navy-soft/70">Deposit</p>
          <p className="font-display font-bold text-xl text-navy mt-1">{formatINR(tenancy.depositPaise)}</p>
        </div>
        <div className="bg-white rounded-2xl border border-navy/10 p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-navy-soft/70">People</p>
          <p className="text-sm text-navy mt-1">
            Owner: {members.owner?.displayName ?? "—"}
            <br />
            Tenant: {members.tenant?.displayName ?? "waiting…"}
          </p>
        </div>
      </div>

      {["awaiting_owner_review", "move_in_disputed", "move_in_locked"].includes(tenancy.status) && (
        <Link
          to={`/tenancies/${tenancy.id}/review`}
          className="mt-4 inline-flex items-center gap-2 rounded-xl border border-navy/20 text-navy text-sm font-semibold px-5 py-3 hover:border-teal hover:text-teal transition-colors"
        >
          <ClipboardList size={16} /> {tenancy.status === "move_in_locked" ? "View review" : "Review checklist"}
        </Link>
      )}

      {["move_in_locked", "move_out_open", "deductions_open", "settled"].includes(tenancy.status) && (
        <div className="mt-4 flex flex-wrap gap-2">
          <Link
            to={`/tenancies/${tenancy.id}/move-out`}
            className="inline-flex items-center gap-2 rounded-xl border border-navy/20 text-navy text-sm font-semibold px-4 py-2.5 hover:border-teal hover:text-teal transition-colors"
          >
            <ClipboardList size={16} /> Move-out photos
          </Link>
          <Link
            to={`/tenancies/${tenancy.id}/compare`}
            className="inline-flex items-center gap-2 rounded-xl border border-navy/20 text-navy text-sm font-semibold px-4 py-2.5 hover:border-teal hover:text-teal transition-colors"
          >
            Compare
          </Link>
          <Link
            to={`/tenancies/${tenancy.id}/deductions`}
            className="inline-flex items-center gap-2 rounded-xl border border-navy/20 text-navy text-sm font-semibold px-4 py-2.5 hover:border-teal hover:text-teal transition-colors"
          >
            Deductions
          </Link>
          <Link
            to={`/tenancies/${tenancy.id}/settlement`}
            className="inline-flex items-center gap-2 rounded-xl bg-navy text-white text-sm font-semibold px-4 py-2.5 hover:bg-navy-soft transition-colors"
          >
            Settlement & PDF
          </Link>
        </div>
      )}

      {["move_in_open", "awaiting_owner_review", "move_in_disputed", "move_in_locked", "move_out_open", "deductions_open", "settled"].includes(tenancy.status) && (
        <Link
          to={`/tenancies/${tenancy.id}/checklist`}
          className="mt-6 inline-flex items-center gap-2 rounded-xl bg-navy text-white text-sm font-semibold px-5 py-3 hover:bg-navy-soft transition-colors"
        >
          <ClipboardList size={16} /> Move-in checklist
        </Link>
      )}

      {tenancy.status === "pending_invite" && inviteUrl && (
        <div className="mt-6 bg-white rounded-2xl border border-gold/40 p-5">
          <h2 className="font-display font-semibold text-navy flex items-center gap-2">
            <Link2 size={18} className="text-gold" /> Invite link
          </h2>
          <p className="text-sm text-navy-soft mt-1">
            Send this private link to the {invite?.role ?? "other person"}. It works once and expires in 7 days.
          </p>
          <div className="mt-3 flex gap-2">
            <input readOnly value={inviteUrl} className="flex-1 rounded-xl border border-navy/15 px-3 py-2 text-xs bg-bg" onFocus={(e) => e.target.select()} />
            <button
              onClick={copy}
              className="inline-flex items-center gap-1.5 rounded-xl bg-navy text-white text-sm font-semibold px-4 py-2 hover:bg-navy-soft transition-colors"
            >
              {copied ? <Check size={15} /> : <Copy size={15} />} {copied ? "Copied" : "Copy"}
            </button>
          </div>
        </div>
      )}

      {tenancy.status === "pending_invite" && !invite && (
        <div className="mt-6 bg-white rounded-2xl border border-navy/10 p-5 text-sm text-navy-soft">
          Preparing your invite link…
        </div>
      )}
    </div>
  );
}
