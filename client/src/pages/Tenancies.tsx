import { useEffect, useState, useRef } from "react";
import { Link } from "react-router-dom";
import { motion, AnimatePresence, useInView } from "framer-motion";
import { api, ApiClientError } from "../lib/api";
import { formatINR } from "../lib/format";
import { useAuth } from "../auth/AuthContext";
import type { TenancyListItem } from "../lib/types";
import { PlusCircle, ArrowRight, Home, Clock, CheckCircle, AlertCircle, ChevronRight } from "lucide-react";
import StatusBadge from "../components/ui/StatusBadge";
import Card from "../components/ui/Card";
import Button from "../components/ui/Button";
import ScrollReveal from "../components/ui/ScrollReveal";
import LoadingSkeleton from "../components/ui/LoadingSkeleton";
import WorkflowTimeline from "../components/WorkflowTimeline";

function AnimatedCount({ value }: { value: number }) {
  const [display, setDisplay] = useState(0);
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });

  useEffect(() => {
    if (inView) {
      let start = 0;
      const end = value;
      const duration = 1000;
      const startTime = performance.now();

      const animate = (currentTime: number) => {
        const elapsed = currentTime - startTime;
        const progress = Math.min(elapsed / duration, 1);
        const easeOut = 1 - Math.pow(1 - progress, 3);
        setDisplay(Math.floor(start + (end - start) * easeOut));

        if (progress < 1) {
          requestAnimationFrame(animate);
        }
      };

      requestAnimationFrame(animate);
    }
  }, [inView, value]);

  return <span ref={ref} className="rp-count-up">{display}</span>;
}

export function statusBadge(status: string) {
  const config: Record<string, { label: string; cls: string }> = {
    pending_invite: { label: "Invite pending", cls: "bg-teal-soft text-teal" },
    move_in_open: { label: "Move-in open", cls: "bg-blue-soft text-blue-600" },
    awaiting_owner_review: { label: "Awaiting review", cls: "bg-amber-soft text-amber-600" },
    move_in_disputed: { label: "Disputed", cls: "bg-coral-soft text-coral" },
    move_in_locked: { label: "Locked", cls: "bg-green-soft text-green-600" },
    move_out_open: { label: "Move-out open", cls: "bg-purple-soft text-purple-600" },
    deductions_open: { label: "Deductions open", cls: "bg-indigo-soft text-indigo-600" },
    settled: { label: "Settled", cls: "bg-green-soft text-green-600" },
    cancelled: { label: "Cancelled", cls: "bg-gray-soft text-gray-600" },
  };
  const s = config[status] ?? { label: status, cls: "bg-gray-soft text-gray-600" };
  return (
    <span className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ${s.cls}`}>
      {s.label}
    </span>
  );
}

export default function Tenancies() {
  const { user } = useAuth();
  const [items, setItems] = useState<TenancyListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<{ tenancies: TenancyListItem[] }>("/tenancies")
      .then((d) => setItems(d.tenancies))
      .catch((e) => setError(e instanceof ApiClientError ? e.message : "Failed to load"));
  }, []);

  const activeCount = items?.filter((t) => !["settled", "cancelled"].includes(t.status)).length ?? 0;
  const settledCount = items?.filter((t) => t.status === "settled").length ?? 0;
  const pendingCount = items?.filter((t) => ["pending_invite", "awaiting_owner_review", "move_in_disputed"].includes(t.status)).length ?? 0;

  return (
    <div className="space-y-8">
      {/* Welcome banner with room illustration */}
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        className="bg-gradient-to-br from-navy to-navy-soft rounded-2xl p-6 sm:p-8 text-white relative overflow-hidden"
      >
        <div className="absolute top-0 right-0 w-64 h-64 bg-teal/20 rounded-full blur-3xl -translate-y-1/2 translate-x-1/2" />
        <div className="relative z-10 flex items-start gap-6">
          <div className="flex-1">
            <h1 className="font-display font-bold text-2xl sm:text-3xl mb-2">
              Welcome back{user?.displayName ? `, ${user.displayName.split(" ")[0]}` : ""}
            </h1>
            <p className="text-white/70 text-sm sm:text-base max-w-xl">
              Track your rental deposit evidence from move-in to settlement. Every photo, every dispute, every agreement — all in one place.
            </p>
          </div>
          {/* Small room illustration */}
          <div className="hidden sm:block w-24 h-24 shrink-0 opacity-20">
            <svg viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
              <rect x="10" y="60" width="80" height="35" fill="currentColor" />
              <rect x="10" y="25" width="8" height="70" fill="currentColor" />
              <rect x="82" y="25" width="8" height="70" fill="currentColor" />
              <rect x="10" y="20" width="80" height="10" fill="currentColor" />
              <rect x="25" y="35" width="20" height="25" fill="currentColor" opacity="0.5" />
              <rect x="55" y="35" width="20" height="25" fill="currentColor" opacity="0.5" />
            </svg>
          </div>
        </div>
      </motion.div>

      {/* Summary counts with animation */}
      {items && items.length > 0 && (
        <div className="grid grid-cols-3 gap-4">
          <Card className="p-4 text-center rp-tilt-card">
            <div className="flex items-center justify-center gap-2 text-navy-soft mb-1">
              <Home size={16} />
              <span className="text-xs font-semibold uppercase tracking-wide">Active</span>
            </div>
            <p className="font-display font-bold text-2xl text-navy"><AnimatedCount value={activeCount} /></p>
          </Card>
          <Card className="p-4 text-center rp-tilt-card">
            <div className="flex items-center justify-center gap-2 text-gold mb-1">
              <Clock size={16} />
              <span className="text-xs font-semibold uppercase tracking-wide">Pending</span>
            </div>
            <p className="font-display font-bold text-2xl text-navy"><AnimatedCount value={pendingCount} /></p>
          </Card>
          <Card className="p-4 text-center rp-tilt-card">
            <div className="flex items-center justify-center gap-2 text-teal mb-1">
              <CheckCircle size={16} />
              <span className="text-xs font-semibold uppercase tracking-wide">Settled</span>
            </div>
            <p className="font-display font-bold text-2xl text-navy"><AnimatedCount value={settledCount} /></p>
          </Card>
        </div>
      )}

      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-display font-bold text-xl text-navy">My tenancies</h2>
          <p className="text-navy-soft text-sm mt-1">Deposit records you share with an owner or tenant.</p>
        </div>
        <Link to="/tenancies/new">
          <Button size="sm">
            <PlusCircle size={16} className="inline mr-1" /> New tenancy
          </Button>
        </Link>
      </div>

      {/* Next step card */}
      {items && items.length > 0 && pendingCount > 0 && (
        <ScrollReveal>
          <Card className="p-5 bg-gradient-to-r from-teal-soft/50 to-transparent border-teal/30">
            <div className="flex items-center gap-4">
              <div className="w-10 h-10 rounded-full bg-teal grid place-items-center shrink-0">
                <Clock size={20} className="text-white" />
              </div>
              <div className="flex-1">
                <h3 className="font-display font-semibold text-navy">Next step</h3>
                <p className="text-sm text-navy-soft">You have {pendingCount} tenancy(ies) awaiting your action.</p>
              </div>
              <ChevronRight size={20} className="text-teal" />
            </div>
          </Card>
        </ScrollReveal>
      )}

      {error && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-coral bg-coral-soft border border-coral/20 rounded-xl px-4 py-3 text-sm flex items-center gap-2"
        >
          <AlertCircle size={16} />
          {error}
        </motion.div>
      )}

      {/* Loading skeleton */}
      <AnimatePresence>
        {items === null && !error && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="space-y-4"
          >
            <LoadingSkeleton className="h-32" />
            <LoadingSkeleton className="h-32" />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Empty state */}
      <AnimatePresence>
        {items?.length === 0 && (
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            className="bg-white rounded-2xl border-2 border-dashed border-navy/20 p-12 text-center"
          >
            <div className="w-16 h-16 rounded-full bg-teal-soft grid place-items-center mx-auto mb-4">
              <Home size={32} className="text-teal" />
            </div>
            <p className="font-display font-semibold text-navy text-lg">No tenancies yet</p>
            <p className="text-sm text-navy-soft mt-2 mb-6 max-w-sm mx-auto">
              Create one and send the invite link to the other person. We'll guide you through documenting the move-in condition.
            </p>
            <Link to="/tenancies/new">
              <Button>
                <PlusCircle size={16} className="inline mr-1" /> Create your first tenancy
              </Button>
            </Link>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Tenancy cards with timeline & whose turn */}
      <div className="space-y-4">
        {items?.map((t, i) => (
          <ScrollReveal key={t.id} delay={i * 0.05}>
            <Link to={`/tenancies/${t.id}`} className="block group">
              <Card className="p-6 rp-tilt-card">
                <div className="flex items-start justify-between gap-4 mb-4">
                  <div className="flex-1">
                    <div className="flex items-center gap-3 flex-wrap mb-2">
                      <h3 className="font-display font-semibold text-lg text-navy group-hover:text-teal transition-colors">
                        {t.propertyLabel}
                      </h3>
                      <StatusBadge status={t.status} />
                    </div>
                    <p className="text-sm text-navy-soft">
                      You are the <span className="font-semibold capitalize">{t.role}</span>
                      {t.otherParty ? ` · with ${t.otherParty.displayName}` : " · waiting for the other person"}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-display font-bold text-xl text-navy">{formatINR(t.depositPaise)}</p>
                    <p className="text-xs text-navy-soft/70">deposit</p>
                  </div>
                </div>

                <div className="mb-4">
                  <WorkflowTimeline status={t.status} role={t.role} tenancyId={t.id} compact />
                </div>

                <div className="flex items-center justify-between text-xs text-navy-soft/80 pt-3 border-t border-navy/5">
                  <span>
                    Move-in: {t.moveInDate}
                    {t.expectedMoveOutDate ? ` · End: ${t.expectedMoveOutDate}` : ""}
                  </span>
                  <span className="inline-flex items-center gap-1 text-teal font-semibold group-hover:gap-2 transition-all">
                    Open <ArrowRight size={12} />
                  </span>
                </div>
              </Card>
            </Link>
          </ScrollReveal>
        ))}
      </div>
    </div>
  );
}
