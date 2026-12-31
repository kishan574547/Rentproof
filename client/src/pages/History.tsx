import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { motion } from "framer-motion";
import InnerPageShell from "../components/ui/InnerPageShell";
import Card from "../components/ui/Card";
import LoadingSkeleton from "../components/ui/LoadingSkeleton";
import NoAccess from "./NoAccess";
import { api, ApiClientError } from "../lib/api";
import { formatINR } from "../lib/format";
import type { AuditLog } from "@rentproof/shared";
import { Clock, CheckCircle, AlertCircle, Plus, Trash2, FileText, Sparkles, Lock, MessageSquare } from "lucide-react";

const ACTION_LABELS: Record<string, string> = {
  "tenancy.created": "Created tenancy",
  "tenancy.joined": "Joined tenancy",
  "tenancy.locked": "Move-in record permanently locked",
  "tenancy.move_out_started": "Started move-out phase",
  "invitation.created": "Generated single-use invite link",
  "invitation.regenerated": "Replaced invite link",
  "invitation.accepted": "Accepted invite link",
  "room.created": "Added room",
  "room.renamed": "Renamed room",
  "room.deleted": "Deleted room",
  "item.created": "Added checklist item",
  "item.updated": "Updated checklist item",
  "item.deleted": "Deleted checklist item",
  "item.accepted": "Owner accepted move-in item",
  "item.disputed": "Owner disputed move-in item",
  "item.commented": "Added comment on item",
  "photo.uploaded": "Uploaded media evidence",
  "photo.deleted": "Removed media file",
  "checklist.submitted": "Submitted move-in checklist for review",
  "ai.comparison": "Ran AI comparison (AI suggestion)",
  "comparison.manual_recorded": "Saved manual comparison",
  "comparison.agreed": "Agreed on move-out comparison",
  "comparison.disagreed": "Disagreed on move-out comparison",
  "deduction.proposed": "Owner proposed deposit deduction",
  "deduction.accepted": "Tenant accepted deposit deduction",
  "deduction.disputed": "Tenant disputed deposit deduction",
};

function describeDetail(entry: AuditLog): string {
  const d = entry.detail ?? {};
  const parts: string[] = [];

  if (typeof d.propertyLabel === "string") parts.push(d.propertyLabel);
  if (typeof d.name === "string") parts.push(`“${d.name}”`);
  if (typeof d.itemName === "string") parts.push(`Item: “${d.itemName}”`);
  if (typeof d.description === "string") parts.push(`“${d.description}”`);
  if (typeof d.amountPaise === "number") parts.push(formatINR(d.amountPaise));
  if (typeof d.depositPaise === "number") parts.push(`Deposit ${formatINR(d.depositPaise)}`);
  if (typeof d.phase === "string") parts.push(`Phase: ${d.phase.replace("_", "-")}`);
  if (typeof d.changeType === "string") parts.push(`Result: ${d.changeType.replace(/_/g, " ")}`);
  if (typeof d.rooms === "number" && typeof d.items === "number") {
    parts.push(`${d.items} item(s) across ${d.rooms} room(s)`);
  }
  if (typeof d.note === "string" && d.note) parts.push(`Note: “${d.note}”`);

  return parts.join(" · ");
}

export default function History() {
  const { id } = useParams<{ id: string }>();
  const [history, setHistory] = useState<(AuditLog & { id: string })[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ status?: number; message: string } | null>(null);

  useEffect(() => {
    if (!id) return;
    api<{ auditLog: (AuditLog & { id: string })[] }>(`/tenancies/${id}/history`)
      .then((data) => setHistory(data.auditLog))
      .catch((e) =>
        setError({
          status: e instanceof ApiClientError ? e.status : undefined,
          message: e instanceof ApiClientError ? e.message : "Could not load activity history",
        }),
      )
      .finally(() => setLoading(false));
  }, [id]);

  if (error?.status === 403) return <NoAccess />;

  const getIcon = (action: string) => {
    if (action === "tenancy.locked") return <Lock size={16} className="text-gold" />;
    if (action === "ai.comparison") return <Sparkles size={16} className="text-gold" />;
    if (action.includes("commented")) return <MessageSquare size={16} className="text-teal" />;
    if (action.includes("created") || action.includes("uploaded")) return <Plus size={16} className="text-teal" />;
    if (action.includes("deleted") || action.includes("disputed") || action.includes("disagreed"))
      return <Trash2 size={16} className="text-coral" />;
    if (action.includes("accepted") || action.includes("agreed"))
      return <CheckCircle size={16} className="text-teal" />;
    if (action.includes("proposed")) return <AlertCircle size={16} className="text-gold" />;
    return <FileText size={16} className="text-navy" />;
  };

  return (
    <InnerPageShell
      title="Activity history"
      subtitle="Append-only audit log of every recorded action on this tenancy (never overwritten)."
    >
      <div className="max-w-3xl space-y-3">
        {error && (
          <Card className="p-6">
            <p className="text-sm text-coral bg-coral-soft rounded-xl px-4 py-3">{error.message}</p>
          </Card>
        )}

        {loading ? (
          <>
            <LoadingSkeleton className="h-16" />
            <LoadingSkeleton className="h-16" />
            <LoadingSkeleton className="h-16" />
          </>
        ) : history.length === 0 && !error ? (
          <Card className="p-10 text-center">
            <Clock size={44} className="text-navy/20 mx-auto mb-3" />
            <p className="font-display font-semibold text-navy">No activity recorded yet</p>
          </Card>
        ) : (
          history.map((entry, idx) => {
            const title =
              ACTION_LABELS[entry.action] ||
              entry.action
                .split(".")
                .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
                .join(" ");
            const subtitle = describeDetail(entry);

            return (
              <motion.div
                key={entry.id}
                initial={{ opacity: 0, x: -12 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: Math.min(idx * 0.025, 0.3) }}
              >
                <Card className="p-4" noHover>
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-lg bg-navy/5 grid place-items-center shrink-0 mt-0.5">
                      {getIcon(entry.action)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-semibold text-navy text-sm">{title}</p>
                        <span className="text-xs text-navy-soft/60">
                          {new Date(entry.createdAt).toLocaleString()}
                        </span>
                      </div>
                      {subtitle && <p className="text-xs text-navy-soft mt-1">{subtitle}</p>}
                      <p className="text-[11px] text-navy-soft/60 mt-1">
                        By {entry.actorName || "Tenancy member"}
                      </p>
                    </div>
                  </div>
                </Card>
              </motion.div>
            );
          })
        )}
      </div>
    </InnerPageShell>
  );
}
