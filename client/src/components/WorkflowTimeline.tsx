import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { Check, Clock, ArrowRight, UserCheck } from "lucide-react";
import type { Role, TenancyStatus } from "@rentproof/shared";
import { getTimelineStages, getTurnInfo } from "../lib/workflow";
import Card from "./ui/Card";
import Button from "./ui/Button";

interface WorkflowTimelineProps {
  status: TenancyStatus | string;
  role: Role;
  tenancyId: string;
  hasPendingDeductions?: boolean;
  compact?: boolean;
}

export default function WorkflowTimeline({
  status,
  role,
  tenancyId,
  hasPendingDeductions,
  compact = false,
}: WorkflowTimelineProps) {
  const stages = getTimelineStages(status);
  const turn = getTurnInfo(status, role, tenancyId, { hasPendingDeductions });

  if (compact) {
    return (
      <div className="space-y-3">
        <div className="flex items-center gap-1.5">
          {stages.map((step, idx) => (
            <div key={step.key} className="flex items-center gap-1.5 flex-1 min-w-0">
              <div
                className={`w-6 h-6 rounded-full grid place-items-center text-[11px] font-bold flex-shrink-0 transition-all ${
                  step.done
                    ? "bg-teal text-white"
                    : step.current
                      ? "bg-navy text-gold ring-2 ring-gold/40"
                      : "bg-navy/10 text-navy-soft"
                }`}
              >
                {step.done ? <Check size={13} /> : idx + 1}
              </div>
              <span
                className={`text-[11px] font-semibold truncate hidden md:block ${
                  step.done || step.current ? "text-navy" : "text-navy-soft/60"
                }`}
              >
                {step.label}
              </span>
              {idx < stages.length - 1 && (
                <div className={`flex-1 h-0.5 rounded ${step.done ? "bg-teal" : "bg-navy/10"}`} />
              )}
            </div>
          ))}
        </div>

        <div
          className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold ${
            turn.isMyTurn
              ? "bg-teal-soft text-teal border border-teal/20"
              : "bg-navy/5 text-navy-soft"
          }`}
        >
          {turn.isMyTurn ? <UserCheck size={14} /> : <Clock size={14} />}
          <span>{turn.badgeLabel}</span>
        </div>
      </div>
    );
  }

  const completedCount = stages.filter((s) => s.done).length;

  return (
    <Card className="p-6" noHover>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
        <div>
          <h3 className="font-display font-semibold text-navy">Workflow timeline</h3>
          <p className="text-xs text-navy-soft mt-0.5">
            Step {Math.min(completedCount + 1, stages.length)} of {stages.length}
          </p>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
            turn.isMyTurn
              ? "bg-teal-soft text-teal border border-teal/25"
              : "bg-amber-soft text-amber-700"
          }`}
        >
          {turn.isMyTurn ? <UserCheck size={13} /> : <Clock size={13} />}
          {turn.badgeLabel}
        </span>
      </div>

      {/* Stage nodes - responsive */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mb-5">
        {stages.map((step, idx) => (
          <motion.div
            key={step.key}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: idx * 0.05 }}
            className={`rounded-xl p-2.5 border text-center transition-colors ${
              step.done
                ? "bg-teal-soft/50 border-teal/30"
                : step.current
                  ? "bg-navy text-white border-navy shadow-sm"
                  : "bg-bg border-navy/10"
            }`}
          >
            <div
              className={`w-6 h-6 rounded-full mx-auto mb-1.5 grid place-items-center text-xs font-bold ${
                step.done
                  ? "bg-teal text-white"
                  : step.current
                    ? "bg-gold text-navy"
                    : "bg-navy/10 text-navy-soft"
              }`}
            >
              {step.done ? <Check size={13} /> : idx + 1}
            </div>
            <p
              className={`text-[11px] font-semibold leading-tight ${
                step.current ? "text-white" : step.done ? "text-navy" : "text-navy-soft/70"
              }`}
            >
              {step.label}
            </p>
          </motion.div>
        ))}
      </div>

      {/* Whose turn banner */}
      <div
        className={`rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
          turn.isMyTurn
            ? "bg-teal-soft/60 border border-teal/25"
            : "bg-bg border border-navy/10"
        }`}
      >
        <div className="space-y-0.5">
          <p className="text-xs font-bold uppercase tracking-wide text-teal">
            Whose turn: {turn.badgeLabel}
          </p>
          <p className="text-sm text-navy">{turn.description}</p>
        </div>
        {turn.ctaLabel && turn.ctaPath && (
          <Link to={turn.ctaPath} className="shrink-0">
            <Button size="sm" variant={turn.isMyTurn ? "primary" : "secondary"}>
              <span className="inline-flex items-center gap-1.5">
                {turn.ctaLabel} <ArrowRight size={14} />
              </span>
            </Button>
          </Link>
        )}
      </div>
    </Card>
  );
}
