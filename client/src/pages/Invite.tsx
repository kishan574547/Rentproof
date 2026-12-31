import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  Link2,
  Copy,
  Check,
  Send,
  RefreshCw,
  CheckCircle2,
  Clock,
  ShieldCheck,
  MessageCircle,
  XCircle,
} from "lucide-react";
import InnerPageShell from "../components/ui/InnerPageShell";
import Card from "../components/ui/Card";
import Button from "../components/ui/Button";
import LoadingSkeleton from "../components/ui/LoadingSkeleton";
import NoAccess from "./NoAccess";
import { api, ApiClientError } from "../lib/api";
import type { TenancyDetailResponse, TenancyInviteState, CanonicalInviteStatus } from "../lib/types";

const STATUS_BADGE: Record<CanonicalInviteStatus, { label: string; cls: string }> = {
  not_sent: { label: "Not sent", cls: "bg-gray-soft text-navy-soft" },
  pending: { label: "Pending", cls: "bg-amber-soft text-amber-700" },
  joined: { label: "Joined", cls: "bg-teal-soft text-teal" },
  expired: { label: "Expired", cls: "bg-coral-soft text-coral" },
  cancelled: { label: "Cancelled", cls: "bg-coral-soft text-coral" },
};

export default function Invite() {
  const { id } = useParams<{ id: string }>();
  const [detail, setDetail] = useState<TenancyDetailResponse | null>(null);
  const [inviteState, setInviteState] = useState<TenancyInviteState | null>(null);
  const [inviteUrl, setInviteUrl] = useState<string>(() =>
    id ? sessionStorage.getItem(`rp_invite_url_${id}`) ?? "" : "",
  );
  const [recipientEmail, setRecipientEmail] = useState("");
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [error, setError] = useState<{ status?: number; message: string } | null>(null);

  const loadState = async () => {
    if (!id) return;
    const [d, st] = await Promise.all([
      api<TenancyDetailResponse>(`/tenancies/${id}`),
      api<TenancyInviteState>(`/tenancies/${id}/invite`),
    ]);
    setDetail(d);
    setInviteState(st);
    if (st.status === "cancelled" || st.status === "expired" || st.status === "joined") {
      sessionStorage.removeItem(`rp_invite_url_${id}`);
      setInviteUrl("");
    }
  };

  useEffect(() => {
    if (!id) return;
    setInviteUrl(sessionStorage.getItem(`rp_invite_url_${id}`) ?? "");
    loadState().catch((e) => {
      setError({
        status: e instanceof ApiClientError ? e.status : undefined,
        message: e instanceof ApiClientError ? e.message : "Failed to load invite",
      });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (error?.status === 403) return <NoAccess />;

  if (error && !detail) {
    return (
      <InnerPageShell title="Invite unavailable" subtitle="Could not load invitation details.">
        <Card className="p-8">
          <p className="text-sm text-coral bg-coral-soft rounded-xl px-4 py-3">{error.message}</p>
        </Card>
      </InnerPageShell>
    );
  }

  if (!detail || !inviteState) {
    return (
      <InnerPageShell>
        <LoadingSkeleton className="h-12 mb-6" />
        <LoadingSkeleton className="h-56" />
      </InnerPageShell>
    );
  }

  const { tenancy, role, members } = detail;
  const targetRole = inviteState.role ?? (role === "owner" ? "tenant" : "owner");
  const status = inviteState.status;
  const badge = STATUS_BADGE[status] ?? STATUS_BADGE.not_sent;

  /**
   * Ensures we have a fresh `<FRONTEND_URL>/invite#<token>` URL in memory
   * (mints a new link automatically if none is cached or if previous was cancelled/expired),
   * and marks it sent ("pending") when shared.
   */
  const ensureActiveUrlAndMarkSent = async (): Promise<string | null> => {
    if (!id) return null;
    if (inviteUrl && (status === "not_sent" || status === "pending")) {
      if (status === "not_sent") {
        await api(`/tenancies/${id}/invite/send`, { method: "POST" });
        setInviteState((prev) => (prev ? { ...prev, status: "pending" } : prev));
      }
      return inviteUrl;
    }

    const res = await api<{
      invite: TenancyInviteState["invite"];
      inviteUrl: string;
    }>(`/tenancies/${id}/invite`, {
      method: "POST",
      body: { markSent: true },
    });
    sessionStorage.setItem(`rp_invite_url_${id}`, res.inviteUrl);
    setInviteUrl(res.inviteUrl);
    setInviteState({
      status: "pending",
      invite: res.invite,
      role: targetRole,
    });
    return res.inviteUrl;
  };

  const handleCreateNewLink = async () => {
    if (!id) return;
    setBusyAction("create");
    setNotice(null);
    setError(null);
    try {
      const res = await api<{
        invite: TenancyInviteState["invite"];
        inviteUrl: string;
      }>(`/tenancies/${id}/invite`, {
        method: "POST",
        body: { markSent: false },
      });
      sessionStorage.setItem(`rp_invite_url_${id}`, res.inviteUrl);
      setInviteUrl(res.inviteUrl);
      setInviteState({
        status: "not_sent",
        invite: res.invite,
        role: targetRole,
      });
      setNotice("Created a new single-use invite link (expires in 7 days). Any older link is now cancelled.");
    } catch (e) {
      setError({ message: e instanceof ApiClientError ? e.message : "Could not create new link" });
    } finally {
      setBusyAction(null);
    }
  };

  const handleCopy = async () => {
    setBusyAction("copy");
    setNotice(null);
    setError(null);
    try {
      const url = await ensureActiveUrlAndMarkSent();
      if (!url) return;
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setNotice("Invite link copied! Status updated to Pending.");
      setTimeout(() => setCopied(false), 2500);
    } catch (e) {
      setError({ message: e instanceof ApiClientError ? e.message : "Could not copy link" });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSendInvite = async () => {
    setBusyAction("send");
    setNotice(null);
    setError(null);
    try {
      const url = await ensureActiveUrlAndMarkSent();
      if (!url) return;
      const shareText = `You're invited to join "${tenancy.propertyLabel}" on RentProof as ${targetRole}. Single-use link (expires in 7 days): ${url}`;

      if (recipientEmail.trim()) {
        const subject = encodeURIComponent(`RentProof invite — ${tenancy.propertyLabel}`);
        const body = encodeURIComponent(shareText);
        window.location.href = `mailto:${encodeURIComponent(recipientEmail.trim())}?subject=${subject}&body=${body}`;
        setNotice(`Opened email invite to ${recipientEmail.trim()}. Status: Pending.`);
        return;
      }

      if (typeof navigator.share === "function") {
        try {
          await navigator.share({
            title: `RentProof invite — ${tenancy.propertyLabel}`,
            text: `Join "${tenancy.propertyLabel}" on RentProof as ${targetRole}:`,
            url,
          });
          setNotice("Invite sent! Status: Pending.");
          return;
        } catch {
          // User closed share sheet — fall back to clipboard
        }
      }

      await navigator.clipboard.writeText(url);
      setCopied(true);
      setNotice("Invite link copied and marked Pending — paste it into email or SMS to send.");
      setTimeout(() => setCopied(false), 2500);
    } catch (e) {
      setError({ message: e instanceof ApiClientError ? e.message : "Could not send invite" });
    } finally {
      setBusyAction(null);
    }
  };

  const handleWhatsApp = async () => {
    setBusyAction("whatsapp");
    setNotice(null);
    setError(null);
    try {
      const url = await ensureActiveUrlAndMarkSent();
      if (!url) return;
      const text = `Hi! Please join our RentProof deposit condition record for "${tenancy.propertyLabel}" as ${targetRole} (single-use link, expires in 7 days):\n${url}`;
      window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
      setNotice("Opened WhatsApp share. Status: Pending.");
    } catch (e) {
      setError({ message: e instanceof ApiClientError ? e.message : "Could not share on WhatsApp" });
    } finally {
      setBusyAction(null);
    }
  };

  const handleCancelInvite = async () => {
    if (!id) return;
    setBusyAction("cancel");
    setNotice(null);
    setError(null);
    try {
      await api(`/tenancies/${id}/invite/cancel`, { method: "POST" });
      sessionStorage.removeItem(`rp_invite_url_${id}`);
      setInviteUrl("");
      setInviteState((prev) => (prev ? { ...prev, status: "cancelled" } : prev));
      setNotice("Invite cancelled. The previous link can no longer be used.");
    } catch (e) {
      setError({ message: e instanceof ApiClientError ? e.message : "Could not cancel invite" });
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <InnerPageShell
      title="Invite counterparty"
      subtitle={`${tenancy.propertyLabel} · Invite the ${targetRole} to connect`}
      actions={
        <span className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ${badge.cls}`}>
          Invite status: {badge.label}
        </span>
      }
    >
      <div className="max-w-2xl space-y-6">
        {status === "joined" ? (
          <Card className="p-8 text-center">
            <div className="w-16 h-16 rounded-full bg-teal-soft grid place-items-center mx-auto mb-4">
              <CheckCircle2 size={32} className="text-teal" />
            </div>
            <h2 className="font-display font-bold text-xl text-navy mb-2">Status: Joined</h2>
            <p className="text-sm text-navy-soft mb-6">
              Owner: <span className="font-semibold text-navy">{members.owner?.displayName ?? "Joined"}</span> · Tenant:{" "}
              <span className="font-semibold text-navy">{members.tenant?.displayName ?? "Joined"}</span>
            </p>
            <Link to={`/tenancies/${tenancy.id}`}>
              <Button>Open tenancy</Button>
            </Link>
          </Card>
        ) : (
          <Card className="p-6 sm:p-8 space-y-6" noHover>
            <div className="flex items-start justify-between gap-4 flex-wrap">
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-xl bg-gold/20 grid place-items-center shrink-0">
                  <Link2 size={22} className="text-gold" />
                </div>
                <div>
                  <h2 className="font-display font-semibold text-xl text-navy">Single-use invite link</h2>
                  <p className="text-sm text-navy-soft mt-1">
                    Invite the <span className="font-semibold capitalize text-navy">{targetRole}</span>. The token is
                    stored only as a SHA-256 hash, expires in 7 days, and works once.
                  </p>
                </div>
              </div>
              <span className={`rounded-full px-3 py-1 text-xs font-semibold ${badge.cls}`}>{badge.label}</span>
            </div>

            <AnimatePresence>
              {notice && (
                <motion.div
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="rounded-xl bg-teal-soft border border-teal/25 px-4 py-3 text-sm text-teal font-medium flex items-center gap-2"
                >
                  <Check size={16} className="shrink-0" />
                  <span>{notice}</span>
                </motion.div>
              )}
            </AnimatePresence>

            {error && (
              <div className="rounded-xl bg-coral-soft border border-coral/25 px-4 py-3 text-sm text-coral">
                {error.message}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-navy-soft/70 mb-2">
                Invite link
              </label>
              {inviteUrl ? (
                <input
                  readOnly
                  value={inviteUrl}
                  onFocus={(e) => e.target.select()}
                  className="w-full rounded-xl border border-navy/15 bg-bg px-4 py-3 text-xs sm:text-sm font-mono text-navy focus:outline-none focus:ring-2 focus:ring-teal"
                />
              ) : (
                <div className="rounded-xl border border-dashed border-navy/20 bg-bg px-4 py-3 text-xs text-navy-soft">
                  {status === "cancelled"
                    ? "Invite was cancelled. Click “Create new link” or any share button below to mint a fresh link."
                    : status === "expired"
                      ? "Previous invite expired after 7 days. Click “Create new link” to mint a fresh link."
                      : "For security, tokens are stored only as hashes on the server. Click “Create new link” or “Copy link” to generate a fresh single-use link."}
                </div>
              )}
              {inviteState.invite && status !== "cancelled" && status !== "expired" && (
                <p className="mt-2 text-xs text-navy-soft flex items-center gap-1.5">
                  <Clock size={13} className="text-gold" />
                  Single-use · Expires on {new Date(inviteState.invite.expiresAt).toLocaleString()}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="invite-email" className="block text-sm font-semibold text-navy mb-1.5">
                Recipient email <span className="font-normal text-navy-soft/60">(optional, for Send invite)</span>
              </label>
              <input
                id="invite-email"
                type="email"
                value={recipientEmail}
                onChange={(e) => setRecipientEmail(e.target.value)}
                placeholder={`${targetRole}@example.com`}
                className="w-full rounded-xl border border-navy/15 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal"
              />
            </div>

            <div className="flex flex-wrap gap-2.5">
              <Button onClick={handleSendInvite} loading={busyAction === "send"} disabled={busyAction !== null}>
                <span className="inline-flex items-center gap-1.5">
                  <Send size={15} /> Send invite
                </span>
              </Button>

              <Button
                variant="secondary"
                onClick={handleCopy}
                loading={busyAction === "copy"}
                disabled={busyAction !== null}
              >
                <span className="inline-flex items-center gap-1.5">
                  {copied ? <Check size={15} /> : <Copy size={15} />}
                  {copied ? "Copied!" : "Copy link"}
                </span>
              </Button>

              <Button
                variant="secondary"
                onClick={handleWhatsApp}
                loading={busyAction === "whatsapp"}
                disabled={busyAction !== null}
              >
                <span className="inline-flex items-center gap-1.5">
                  <MessageCircle size={15} /> Share on WhatsApp
                </span>
              </Button>

              <Button
                variant="secondary"
                onClick={handleCreateNewLink}
                loading={busyAction === "create"}
                disabled={busyAction !== null}
              >
                <span className="inline-flex items-center gap-1.5">
                  <RefreshCw size={14} /> Create new link
                </span>
              </Button>

              {(status === "not_sent" || status === "pending") && (
                <Button
                  variant="danger"
                  onClick={handleCancelInvite}
                  loading={busyAction === "cancel"}
                  disabled={busyAction !== null}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <XCircle size={15} /> Cancel invite
                  </span>
                </Button>
              )}
            </div>

            <div className="rounded-xl bg-bg p-4 flex items-start gap-2.5 text-xs text-navy-soft">
              <ShieldCheck size={16} className="text-teal shrink-0 mt-0.5" />
              <span>
                Only the invited {targetRole} can accept this link. Self-invites, filled roles, and third parties are
                automatically blocked.
              </span>
            </div>
          </Card>
        )}
      </div>
    </InnerPageShell>
  );
}
