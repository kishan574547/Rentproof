import { useEffect, useState } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { motion } from "framer-motion";
import { api, ApiClientError } from "../lib/api";
import { formatINR } from "../lib/format";
import type { InvitePreview } from "../lib/types";
import { MailOpen, CheckCircle2, Home, IndianRupee, Calendar } from "lucide-react";
import Button from "../components/ui/Button";
import Card from "../components/ui/Card";
import LoadingSkeleton from "../components/ui/LoadingSkeleton";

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
      <div className="min-h-screen bg-bg flex items-center justify-center px-6">
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="w-full max-w-md"
        >
          <Card className="p-10 text-center">
            <motion.div
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ delay: 0.2, type: "spring", stiffness: 200 }}
              className="w-16 h-16 rounded-full bg-coral-soft grid place-items-center mx-auto mb-5"
            >
              <MailOpen size={32} className="text-coral" />
            </motion.div>
            <h1 className="font-display font-bold text-2xl text-navy mb-3">
              {expired ? "Invite unavailable" : "Something went wrong"}
            </h1>
            <p className="text-navy-soft mb-2">{error.message}</p>
            <p className="text-xs text-navy-soft/70 mb-6">
              Ask the other person to send a fresh link from the tenancy page.
            </p>
            <Link to="/tenancies">
              <Button variant="secondary">Go to my tenancies</Button>
            </Link>
          </Card>
        </motion.div>
      </div>
    );
  }

  if (!preview) {
    return (
      <div className="min-h-screen bg-bg flex items-center justify-center">
        <LoadingSkeleton className="w-96 h-96" />
      </div>
    );
  }

  if (preview.alreadyMember) {
    return (
      <div className="min-h-screen bg-bg flex items-center justify-center px-6">
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="w-full max-w-md"
        >
          <Card className="p-10 text-center">
            <motion.div
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ delay: 0.2, type: "spring", stiffness: 200 }}
              className="w-16 h-16 rounded-full bg-teal-soft grid place-items-center mx-auto mb-5"
            >
              <CheckCircle2 size={32} className="text-teal" />
            </motion.div>
            <h1 className="font-display font-bold text-2xl text-navy mb-3">You're already in</h1>
            <p className="text-navy-soft mb-6">You've already joined this tenancy.</p>
            <Link to={`/tenancies/${preview.invite.tenancyId}`}>
              <Button>Open this tenancy</Button>
            </Link>
          </Card>
        </motion.div>
      </div>
    );
  }

  const roleLabel = preview.invite.role === "owner" ? "the Owner" : "the Tenant";

  return (
    <div className="min-h-screen bg-bg flex items-center justify-center px-6 py-10">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="w-full max-w-lg"
      >
        <div className="text-center mb-8">
          <motion.div
            initial={{ scale: 0.8, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ delay: 0.1 }}
            className="inline-grid place-items-center w-16 h-16 rounded-2xl bg-navy text-gold font-display font-bold text-2xl mb-4"
          >
            R
          </motion.div>
          <h1 className="font-display font-bold text-3xl text-navy mb-2">You're invited</h1>
          <p className="text-navy-soft">Join this RentProof tenancy as {roleLabel}.</p>
        </div>

        <Card className="p-8 mb-6">
          <div className="space-y-4">
            <div className="flex items-center gap-4 pb-4 border-b border-navy/10">
              <div className="w-10 h-10 rounded-lg bg-teal-soft grid place-items-center flex-shrink-0">
                <Home size={20} className="text-teal" />
              </div>
              <div>
                <p className="text-xs text-navy-soft/70">Property</p>
                <p className="font-semibold text-navy">{preview.tenancy.propertyLabel}</p>
              </div>
            </div>

            <div className="flex items-center gap-4 pb-4 border-b border-navy/10">
              <div className="w-10 h-10 rounded-lg bg-gold/20 grid place-items-center flex-shrink-0">
                <IndianRupee size={20} className="text-gold" />
              </div>
              <div>
                <p className="text-xs text-navy-soft/70">Deposit</p>
                <p className="font-semibold text-navy">{formatINR(preview.tenancy.depositPaise)}</p>
              </div>
            </div>

            <div className="flex items-center gap-4">
              <div className="w-10 h-10 rounded-lg bg-blue-soft grid place-items-center flex-shrink-0">
                <Calendar size={20} className="text-blue-600" />
              </div>
              <div>
                <p className="text-xs text-navy-soft/70">Move-in date</p>
                <p className="font-semibold text-navy">
                  {preview.tenancy.moveInDate}
                  {preview.tenancy.expectedMoveOutDate && ` → ${preview.tenancy.expectedMoveOutDate}`}
                </p>
              </div>
            </div>
          </div>
        </Card>

        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.3 }}
          className="text-center"
        >
          <p className="text-xs text-navy-soft/70 mb-4">
            This link works once and expires {new Date(preview.invite.expiresAt).toLocaleDateString()}.
          </p>
          <Button onClick={accept} disabled={busy} loading={busy} size="lg" className="w-full">
            {busy ? "Joining…" : `Join as ${preview.invite.role}`}
          </Button>
        </motion.div>
      </motion.div>
    </div>
  );
}
