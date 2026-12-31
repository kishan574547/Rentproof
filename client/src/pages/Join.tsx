import { useEffect, useState } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { motion } from "framer-motion";
import { MailOpen, CheckCircle2, Home, UserCheck, ShieldAlert, Clock, LogIn, UserPlus, XCircle } from "lucide-react";
import { api, ApiClientError } from "../lib/api";
import { useAuth } from "../auth/AuthContext";
import type { InvitePreview } from "../lib/types";
import Button from "../components/ui/Button";
import Card from "../components/ui/Card";
import LoadingSkeleton from "../components/ui/LoadingSkeleton";
import BackButton from "../components/BackButton";

export const PENDING_INVITE_STORAGE_KEY = "rp_pending_invite_token";

function readInviteTokenFromLocation(paramToken?: string): string {
  const hash = window.location.hash.replace(/^#/, "").trim();
  if (hash) return decodeURIComponent(hash);
  if (paramToken) return paramToken.trim();
  return "";
}

export default function Join() {
  const { token: paramToken } = useParams<{ token?: string }>();
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();

  const [token, setToken] = useState<string>(() => readInviteTokenFromLocation(paramToken));
  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [declined, setDeclined] = useState(false);
  const [busy, setBusy] = useState<"join" | "decline" | null>(null);

  // Normalize legacy /join/:token path into /invite#<token> and watch hash changes
  useEffect(() => {
    if (paramToken && !window.location.hash) {
      window.history.replaceState(null, "", `/invite#${encodeURIComponent(paramToken)}`);
    }
    const onHashChange = () => {
      setToken(readInviteTokenFromLocation(paramToken));
      setError(null);
      setPreview(null);
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, [paramToken]);

  // Persist pending invite token while viewing so login/signup always preserves it
  useEffect(() => {
    if (token) {
      sessionStorage.setItem(PENDING_INVITE_STORAGE_KEY, token);
    }
  }, [token]);

  // Load limited preview (re-runs once auth finishes loading so self-invite/already-member checks run with session)
  useEffect(() => {
    if (authLoading) return;
    if (!token) {
      setError({
        code: "MISSING_TOKEN",
        message: "This invite link is missing its token. Make sure you opened the full /invite#<token> link.",
      });
      return;
    }

    let cancelled = false;
    setError(null);
    api<InvitePreview>(`/invitations/${encodeURIComponent(token)}`)
      .then((res) => {
        if (!cancelled) setPreview(res);
      })
      .catch((e) => {
        if (cancelled) return;
        const code = e instanceof ApiClientError ? e.code : "ERROR";
        if (["INVITE_USED", "INVITE_EXPIRED", "INVITE_CANCELLED", "ROLE_FILLED", "SELF_INVITE", "ALREADY_MEMBER"].includes(code)) {
          sessionStorage.removeItem(PENDING_INVITE_STORAGE_KEY);
        }
        setError({
          code,
          message: e instanceof ApiClientError ? e.message : "Could not load invite",
        });
      });

    return () => {
      cancelled = true;
    };
  }, [token, authLoading, user?.uid]);

  const handleJoin = async () => {
    if (!token) return;
    setBusy("join");
    try {
      const res = await api<{ tenancyId: string }>(`/invitations/${encodeURIComponent(token)}/accept`, {
        method: "POST",
      });
      sessionStorage.removeItem(PENDING_INVITE_STORAGE_KEY);
      navigate(`/tenancies/${res.tenancyId}`, { replace: true });
    } catch (e) {
      const code = e instanceof ApiClientError ? e.code : "ERROR";
      sessionStorage.removeItem(PENDING_INVITE_STORAGE_KEY);
      setError({
        code,
        message: e instanceof ApiClientError ? e.message : "Could not join tenancy",
      });
      setBusy(null);
    }
  };

  const handleDecline = async () => {
    if (!token) return;
    setBusy("decline");
    try {
      await api(`/invitations/${encodeURIComponent(token)}/decline`, { method: "POST" });
      sessionStorage.removeItem(PENDING_INVITE_STORAGE_KEY);
      setDeclined(true);
    } catch (e) {
      setError({
        code: e instanceof ApiClientError ? e.code : "ERROR",
        message: e instanceof ApiClientError ? e.message : "Could not decline invite",
      });
    } finally {
      setBusy(null);
    }
  };

  if (declined) {
    return (
      <div className="min-h-screen bg-bg flex items-center justify-center px-6">
        <Card className="p-10 text-center max-w-md w-full">
          <div className="w-16 h-16 rounded-full bg-coral-soft grid place-items-center mx-auto mb-5">
            <XCircle size={32} className="text-coral" />
          </div>
          <h1 className="font-display font-bold text-2xl text-navy mb-2">Invitation declined</h1>
          <p className="text-sm text-navy-soft mb-6">
            You declined this tenancy invitation. The invite link has been cancelled and the sender has been notified.
          </p>
          <Link to="/tenancies">
            <Button variant="secondary">Go to my tenancies</Button>
          </Link>
        </Card>
      </div>
    );
  }

  if (error) {
    const isAlreadyMember = error.code === "ALREADY_MEMBER";
    const titleMap: Record<string, string> = {
      SELF_INVITE: "Self-invite blocked",
      ROLE_FILLED: "Role already filled",
      ALREADY_MEMBER: "You're already in",
      INVITE_USED: "Invite already used",
      INVITE_EXPIRED: "Invite link expired",
      INVITE_CANCELLED: "Invite link cancelled",
      MISSING_TOKEN: "Incomplete invite link",
      NOT_FOUND: "Invite not found",
    };

    return (
      <div className="min-h-screen bg-bg flex items-center justify-center px-6 py-10">
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="w-full max-w-md"
        >
          <BackButton fallback={user ? "/tenancies" : "/"} />
          <Card className="p-10 text-center">
            <div
              className={`w-16 h-16 rounded-full grid place-items-center mx-auto mb-5 ${
                isAlreadyMember ? "bg-teal-soft" : "bg-coral-soft"
              }`}
            >
              {isAlreadyMember ? (
                <CheckCircle2 size={32} className="text-teal" />
              ) : error.code === "SELF_INVITE" || error.code === "ROLE_FILLED" ? (
                <ShieldAlert size={32} className="text-coral" />
              ) : (
                <MailOpen size={32} className="text-coral" />
              )}
            </div>
            <h1 className="font-display font-bold text-2xl text-navy mb-3">
              {titleMap[error.code] ?? "Invite unavailable"}
            </h1>
            <p className="text-sm text-navy-soft mb-6 leading-relaxed">{error.message}</p>
            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              {user ? (
                <Link to="/tenancies">
                  <Button variant={isAlreadyMember ? "primary" : "secondary"}>Go to my tenancies</Button>
                </Link>
              ) : (
                <Link to="/">
                  <Button variant="secondary">Back to home</Button>
                </Link>
              )}
            </div>
          </Card>
        </motion.div>
      </div>
    );
  }

  if (authLoading || !preview) {
    return (
      <div className="min-h-screen bg-bg flex items-center justify-center p-6">
        <LoadingSkeleton className="w-full max-w-md h-80" />
      </div>
    );
  }

  const authReturnState = {
    from: {
      pathname: "/invite",
      search: "",
      hash: `#${encodeURIComponent(token)}`,
    },
  };

  return (
    <div className="min-h-screen bg-bg flex items-center justify-center px-6 py-10">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
        className="w-full max-w-lg"
      >
        <div className="mb-4">
          <BackButton fallback={user ? "/tenancies" : "/"} />
        </div>

        <div className="text-center mb-8">
          <div className="inline-grid place-items-center w-14 h-14 rounded-2xl bg-navy text-gold font-display font-bold text-2xl mb-4">
            R
          </div>
          <h1 className="font-display font-bold text-3xl text-navy mb-2">Tenancy invitation</h1>
          <p className="text-sm text-navy-soft">
            Review the invitation preview below before joining.
          </p>
        </div>

        {/* Limited preview: who invited, property name, and role offered ONLY */}
        <Card className="p-7 mb-6" noHover>
          <div className="space-y-4">
            <div className="flex items-center gap-4 pb-4 border-b border-navy/10">
              <div className="w-10 h-10 rounded-lg bg-navy/5 grid place-items-center shrink-0">
                <UserCheck size={20} className="text-navy" />
              </div>
              <div>
                <p className="text-xs text-navy-soft/70">Invited by</p>
                <p className="font-semibold text-navy">{preview.preview.invitedByName}</p>
              </div>
            </div>

            <div className="flex items-center gap-4 pb-4 border-b border-navy/10">
              <div className="w-10 h-10 rounded-lg bg-teal-soft grid place-items-center shrink-0">
                <Home size={20} className="text-teal" />
              </div>
              <div>
                <p className="text-xs text-navy-soft/70">Property</p>
                <p className="font-semibold text-navy">{preview.preview.propertyLabel}</p>
              </div>
            </div>

            <div className="flex items-center gap-4">
              <div className="w-10 h-10 rounded-lg bg-gold/20 grid place-items-center shrink-0">
                <UserCheck size={20} className="text-gold" />
              </div>
              <div>
                <p className="text-xs text-navy-soft/70">Role offered</p>
                <p className="font-semibold text-navy capitalize">{preview.preview.roleOffered}</p>
              </div>
            </div>
          </div>
        </Card>

        <p className="text-xs text-navy-soft/70 text-center mb-4 flex items-center justify-center gap-1.5">
          <Clock size={13} className="text-gold" />
          Single-use link · Expires {new Date(preview.invite.expiresAt).toLocaleDateString()}
        </p>

        {!user ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Link to="/login" state={authReturnState} className="block">
              <Button size="lg" className="w-full">
                <span className="inline-flex items-center justify-center gap-2">
                  <LogIn size={16} /> Log in to join
                </span>
              </Button>
            </Link>
            <Link to="/signup" state={authReturnState} className="block">
              <Button variant="secondary" size="lg" className="w-full">
                <span className="inline-flex items-center justify-center gap-2">
                  <UserPlus size={16} /> Sign up to join
                </span>
              </Button>
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Button
              onClick={handleJoin}
              disabled={busy !== null}
              loading={busy === "join"}
              size="lg"
              className="w-full"
            >
              {busy === "join" ? "Joining…" : "Join tenancy"}
            </Button>
            <Button
              variant="secondary"
              onClick={handleDecline}
              disabled={busy !== null}
              loading={busy === "decline"}
              size="lg"
              className="w-full"
            >
              {busy === "decline" ? "Declining…" : "Decline"}
            </Button>
          </div>
        )}
      </motion.div>
    </div>
  );
}
