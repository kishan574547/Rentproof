import { useEffect, useState } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { api, ApiClientError } from "../lib/api";
import { formatINR } from "../lib/format";
import type { InvitePreview } from "../lib/types";
import { MailOpen, CheckCircle2 } from "lucide-react";

export default function Join() {
  const { token } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<InvitePreview>(`/invitations/${token}`)
      .then(setPreview)
      .catch((e) =>
        setError({
          code: e instanceof ApiClientError ? e.code : "ERROR",
          message: e instanceof ApiClientError ? e.message : "Could not load invite",
        }),
      );
  }, [token]);

  const accept = async () => {
    setBusy(true);
    try {
      const res = await api<{ tenancyId: string }>(`/invitations/${token}/accept`, { method: "POST" });
      navigate(`/tenancies/${res.tenancyId}`);
    } catch (e) {
      setError({
        code: e instanceof ApiClientError ? e.code : "ERROR",
        message: e instanceof ApiClientError ? e.message : "Could not accept invite",
      });
      setBusy(false);
    }
  };

  if (error) {
    const expired = ["INVITE_USED", "INVITE_EXPIRED", "INVITE_REVOKED", "ALREADY_JOINED", "GONE"].includes(error.code);
    return (
      <main className="min-h-screen bg-bg flex items-center justify-center px-6">
        <div className="w-full max-w-sm bg-white rounded-2xl border border-navy/10 p-8 text-center">
          <MailOpen size={36} className="mx-auto text-coral" />
          <h1 className="font-display font-bold text-xl text-navy mt-3">
            {expired ? "Invite unavailable" : "Something went wrong"}
          </h1>
          <p className="text-sm text-navy-soft mt-2">{error.message}</p>
          <p className="text-xs text-navy-soft/70 mt-3">
            Ask the other person to send a fresh link from the tenancy page.
          </p>
          <Link to="/tenancies" className="inline-block mt-5 text-teal font-semibold text-sm hover:underline">
            Go to my tenancies
          </Link>
        </div>
      </main>
    );
  }

  if (!preview) {
    return (
      <main className="min-h-screen bg-bg flex items-center justify-center">
        <div className="w-10 h-10 rounded-full border-4 border-teal/30 border-t-teal animate-spin" />
      </main>
    );
  }

  if (preview.alreadyMember) {
    return (
      <main className="min-h-screen bg-bg flex items-center justify-center px-6">
        <div className="w-full max-w-sm bg-white rounded-2xl border border-teal/30 p-8 text-center">
          <CheckCircle2 size={36} className="mx-auto text-teal" />
          <h1 className="font-display font-bold text-xl text-navy mt-3">You're already in</h1>
          <Link to={`/tenancies/${preview.invite.tenancyId}`} className="inline-block mt-5 text-teal font-semibold text-sm hover:underline">
            Open this tenancy
          </Link>
        </div>
      </main>
    );
  }

  const roleLabel = preview.invite.role === "owner" ? "the Owner" : "the Tenant";

  return (
    <main className="min-h-screen bg-bg flex items-center justify-center px-6 py-10">
      <div className="w-full max-w-md">
        <div className="text-center mb-6">
          <span className="inline-grid place-items-center w-12 h-12 rounded-2xl bg-navy text-gold font-display font-bold text-xl">
            R
          </span>
          <h1 className="font-display font-bold text-2xl text-navy mt-3">You're invited</h1>
          <p className="text-navy-soft text-sm mt-1">Join this RentProof tenancy as {roleLabel}.</p>
        </div>

        <div className="bg-white rounded-2xl border border-navy/10 p-6 space-y-3">
          <div className="flex justify-between text-sm">
            <span className="text-navy-soft">Property</span>
            <span className="font-semibold text-navy text-right">{preview.tenancy.propertyLabel}</span>
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-navy-soft">Deposit</span>
            <span className="font-semibold text-navy">{formatINR(preview.tenancy.depositPaise)}</span>
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-navy-soft">Move-in</span>
            <span className="font-semibold text-navy">{preview.tenancy.moveInDate}</span>
          </div>
          {preview.tenancy.expectedMoveOutDate && (
            <div className="flex justify-between text-sm">
              <span className="text-navy-soft">Expected move-out</span>
              <span className="font-semibold text-navy">{preview.tenancy.expectedMoveOutDate}</span>
            </div>
          )}
        </div>

        <p className="text-xs text-navy-soft/70 text-center mt-4">
          This link works once and expires{" "}
          {new Date(preview.invite.expiresAt).toLocaleDateString()}.
        </p>

        <button
          onClick={accept}
          disabled={busy}
          className="w-full mt-4 rounded-xl bg-teal text-white font-semibold py-3 text-sm hover:bg-teal/90 disabled:opacity-60 transition-colors"
        >
          {busy ? "Joining…" : `Join as ${preview.invite.role}`}
        </button>
      </div>
    </main>
  );
}
