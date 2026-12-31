import { useEffect, useRef, useState } from "react";
import { useParams, useSearchParams, Link } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import InnerPageShell from "../components/ui/InnerPageShell";
import Card from "../components/ui/Card";
import Button from "../components/ui/Button";
import StatusBadge from "../components/ui/StatusBadge";
import LoadingSkeleton from "../components/ui/LoadingSkeleton";
import AIComparisonDialog from "../components/AIComparisonDialog";
import NoAccess from "./NoAccess";
import { api, ApiClientError } from "../lib/api";
import type {
  ChecklistResponse,
  ChecklistItem,
  ChecklistPhoto,
  ComparisonsListResponse,
  ItemComparisonSummary,
} from "../lib/types";
import type {
  ComparisonChangeType,
  ComparisonDecision,
  ItemComment,
  ManualComparisonRecord,
  Role,
} from "@rentproof/shared";
import {
  ImageOff,
  ZoomIn,
  Sparkles,
  ArrowLeftRight,
  Check,
  X,
  MessageSquarePlus,
  Video,
  AlertTriangle,
  IndianRupee,
} from "lucide-react";

function errMsg(e: unknown, fallback: string) {
  return e instanceof ApiClientError ? e.message : fallback;
}

const CHANGE_LABELS: Record<string, { label: string; cls: string }> = {
  no_visible_change: { label: "No visible change", cls: "bg-teal-soft text-teal" },
  no_change: { label: "No visible change", cls: "bg-teal-soft text-teal" },
  possible_change: { label: "Possible change", cls: "bg-amber-soft text-amber-700" },
  unclear: { label: "Unclear", cls: "bg-gray-soft text-navy-soft" },
};

function ChangeBadge({ changeType }: { changeType: string }) {
  const cfg = CHANGE_LABELS[changeType] ?? CHANGE_LABELS.unclear;
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${cfg.cls}`}>{cfg.label}</span>;
}

function DecisionBadge({ label, decision }: { label: string; decision: ComparisonDecision | null }) {
  if (!decision) {
    return (
      <span className="rounded-full bg-navy/5 text-navy-soft px-2.5 py-1 text-xs font-semibold">
        {label}: Pending
      </span>
    );
  }
  const agreed = decision.decision === "agree";
  return (
    <span
      className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
        agreed ? "bg-teal-soft text-teal" : "bg-coral-soft text-coral"
      }`}
    >
      {label}: {agreed ? "Agreed" : "Disagreed"}
    </span>
  );
}

function MediaStrip({
  photos,
  alt,
  label,
}: {
  photos: ChecklistPhoto[];
  alt: string;
  label: string;
}) {
  const [zoomed, setZoomed] = useState<string | null>(null);

  return (
    <div className="flex-1 min-w-0">
      <p className="text-xs font-semibold uppercase tracking-wide text-navy-soft/70 mb-2.5">{label}</p>
      {photos.length === 0 ? (
        <div className="rounded-xl border-2 border-dashed border-navy/15 h-32 grid place-items-center text-navy-soft/50 text-xs">
          <div className="flex flex-col items-center gap-1">
            <ImageOff size={20} />
            <span>No media</span>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {photos.map((p) => {
            const isVideo = Boolean(p.isVideo || p.contentType?.startsWith("video/"));
            return isVideo ? (
              <div
                key={p.id}
                className="relative aspect-square rounded-lg overflow-hidden border border-navy/10 bg-navy/5"
              >
                <video
                  src={`/api/photos/${p.id}/image`}
                  controls
                  preload="metadata"
                  className="w-full h-full object-cover"
                />
                <span className="absolute top-1 left-1 rounded bg-navy/80 text-white text-[10px] px-1.5 py-0.5 inline-flex items-center gap-1 pointer-events-none">
                  <Video size={10} /> Video
                </span>
              </div>
            ) : (
              <motion.div
                key={p.id}
                whileHover={{ scale: 1.02 }}
                className="relative group cursor-pointer aspect-square"
                onClick={() => setZoomed(`/api/photos/${p.id}/image`)}
              >
                <img
                  src={`/api/photos/${p.id}/image`}
                  alt={`${alt} — ${p.id}`}
                  className="w-full h-full object-cover rounded-lg border border-navy/10"
                />
                <div className="absolute inset-0 bg-navy/0 group-hover:bg-navy/25 rounded-lg transition-colors flex items-center justify-center opacity-0 group-hover:opacity-100">
                  <ZoomIn size={18} className="text-white" />
                </div>
              </motion.div>
            );
          })}
        </div>
      )}

      <AnimatePresence>
        {zoomed && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-navy/85 z-50 flex items-center justify-center p-4"
            onClick={() => setZoomed(null)}
          >
            <motion.img
              initial={{ scale: 0.92 }}
              animate={{ scale: 1 }}
              exit={{ scale: 0.92 }}
              src={zoomed}
              alt={alt}
              className="max-w-full max-h-[85vh] rounded-xl shadow-2xl"
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Interactive side-by-side / slider manual comparison panel */
function ManualCompareInspector({
  item,
  moveInImages,
  moveOutImages,
  onSaved,
  onClose,
}: {
  item: ChecklistItem;
  moveInImages: ChecklistPhoto[];
  moveOutImages: ChecklistPhoto[];
  onSaved: (record: ManualComparisonRecord) => void;
  onClose: () => void;
}) {
  const [pos, setPos] = useState(50);
  const [changeType, setChangeType] = useState<ComparisonChangeType>("no_visible_change");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sliderRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  const inImg = moveInImages.find((p) => !p.contentType?.startsWith("video/"));
  const outImg = moveOutImages.find((p) => !p.contentType?.startsWith("video/"));

  const updatePos = (clientX: number) => {
    const el = sliderRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    setPos(Math.min(100, Math.max(0, ((clientX - rect.left) / rect.width) * 100)));
  };

  const saveManual = async () => {
    if (!note.trim()) {
      setError("Please enter a short observation note.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ manual: ManualComparisonRecord }>(`/items/${item.id}/manual-compare`, {
        method: "POST",
        body: { changeType, note: note.trim() },
      });
      onSaved(res.manual);
    } catch (e) {
      // Keep user's typed text intact on error
      setError(errMsg(e, "Could not save manual comparison — your note is still here, try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-4 rounded-xl border border-teal/30 bg-teal-soft/20 p-4 space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm font-display font-semibold text-navy">
          Manual comparison — {item.name}
        </p>
        <button type="button" onClick={onClose} className="text-navy-soft hover:text-navy">
          <X size={16} />
        </button>
      </div>

      {/* Interactive overlay slider when both sides have at least one photo */}
      {inImg && outImg && (
        <div
          ref={sliderRef}
          className="relative rounded-xl overflow-hidden aspect-4/3 max-h-80 mx-auto bg-navy/10 cursor-ew-resize touch-none select-none"
          onPointerDown={(e) => {
            dragging.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            updatePos(e.clientX);
          }}
          onPointerMove={(e) => dragging.current && updatePos(e.clientX)}
          onPointerUp={() => (dragging.current = false)}
        >
          <img
            src={`/api/photos/${outImg.id}/image`}
            alt="Move-out"
            className="absolute inset-0 w-full h-full object-cover"
          />
          <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}>
            <img
              src={`/api/photos/${inImg.id}/image`}
              alt="Move-in"
              className="w-full h-full object-cover"
            />
          </div>
          <span className="absolute top-2.5 left-2.5 rounded-full bg-white/90 text-navy text-[11px] font-semibold px-2.5 py-0.5">
            Move-in (locked)
          </span>
          <span className="absolute top-2.5 right-2.5 rounded-full bg-navy/85 text-white text-[11px] font-semibold px-2.5 py-0.5">
            Move-out
          </span>
          <div className="absolute inset-y-0 w-0.5 bg-white shadow" style={{ left: `${pos}%` }} />
          <div
            className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-8 h-8 rounded-full bg-white shadow-lg grid place-items-center text-navy"
            style={{ left: `${pos}%` }}
          >
            <ArrowLeftRight size={14} />
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {(
          [
            { value: "no_visible_change", label: "No visible change" },
            { value: "possible_change", label: "Possible change" },
            { value: "unclear", label: "Unclear / needs retake" },
          ] as const
        ).map((opt) => (
          <button
            key={opt.value}
            type="button"
            onClick={() => setChangeType(opt.value)}
            className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
              changeType === opt.value
                ? "border-teal bg-teal text-white"
                : "border-navy/15 bg-white text-navy hover:border-teal"
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      <textarea
        value={note}
        onChange={(e) => setNote(e.target.value)}
        rows={2}
        placeholder="Describe what you observe comparing move-in and move-out…"
        className="w-full rounded-xl border border-navy/15 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal"
      />

      {error && <p className="text-xs text-coral">{error}</p>}

      <div className="flex gap-2">
        <Button size="sm" onClick={saveManual} disabled={busy} loading={busy}>
          Save manual comparison
        </Button>
        <Button size="sm" variant="secondary" onClick={onClose}>
          Close
        </Button>
      </div>
    </div>
  );
}

function ComparisonItemCard({
  item,
  role,
  canDecide,
  summary,
  defaultManualOpen,
  onOpenAIDialog,
  onManualSaved,
  onDecisionSaved,
  onCommentAdded,
}: {
  item: ChecklistItem;
  role: Role;
  canDecide: boolean;
  summary: ItemComparisonSummary | undefined;
  defaultManualOpen: boolean;
  onOpenAIDialog: (item: ChecklistItem, moveIn: ChecklistPhoto[], moveOut: ChecklistPhoto[]) => void;
  onManualSaved: (itemId: string, manual: ManualComparisonRecord) => void;
  onDecisionSaved: (itemId: string, decision: ComparisonDecision) => void;
  onCommentAdded: (itemId: string, comment: ItemComment) => void;
}) {
  const moveIn = item.photos.filter((p) => p.phase === "move_in");
  const moveOut = item.photos.filter((p) => p.phase === "move_out");

  const [manualOpen, setManualOpen] = useState(defaultManualOpen);
  const [disagreeOpen, setDisagreeOpen] = useState(false);
  const [disagreeNote, setDisagreeNote] = useState("");
  const [commentOpen, setCommentOpen] = useState(false);
  const [commentText, setCommentText] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const ai = summary?.latestAI ?? null;
  const manual = summary?.latestManual ?? null;
  const ownerDec = summary?.ownerDecision ?? null;
  const tenantDec = summary?.tenantDecision ?? null;
  const myDec = role === "owner" ? ownerDec : tenantDec;
  const comments = summary?.comments ?? item.comparisonComments ?? [];

  const submitDecision = async (decision: "agree" | "disagree") => {
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await api<{ decision: ComparisonDecision }>(`/items/${item.id}/comparison-decision`, {
        method: "POST",
        body: {
          decision,
          note: decision === "disagree" && disagreeNote.trim() ? disagreeNote.trim() : undefined,
        },
      });
      onDecisionSaved(item.id, res.decision);
      setDisagreeOpen(false);
      setDisagreeNote("");
      setFeedback(`Recorded your decision: ${decision === "agree" ? "Agree" : "Disagree"}.`);
    } catch (e) {
      setError(errMsg(e, "Could not save decision — your text is safe, try again."));
    } finally {
      setBusy(false);
    }
  };

  const submitComment = async () => {
    if (!commentText.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ comment: ItemComment }>(`/items/${item.id}/comments`, {
        method: "POST",
        body: { text: commentText.trim(), phase: "comparison" },
      });
      onCommentAdded(item.id, res.comment);
      setCommentText("");
      setCommentOpen(false);
      setFeedback("Comment added.");
    } catch (e) {
      setError(errMsg(e, "Could not add comment — your text is safe, try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="p-6" noHover>
      <div className="mb-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div>
          <h3 className="font-display font-semibold text-lg text-navy">{item.name}</h3>
          <p className="text-xs text-navy-soft mt-0.5">
            Locked move-in condition: <span className="font-semibold capitalize">{item.condition}</span>
            {item.note ? ` · “${item.note}”` : ""}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {moveIn.length > 0 && moveOut.length > 0 && (
            <button
              type="button"
              onClick={() => onOpenAIDialog(item, moveIn, moveOut)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-navy text-gold text-xs font-semibold px-3.5 py-2 hover:bg-navy-soft transition-colors"
            >
              <Sparkles size={14} /> Compare with AI
            </button>
          )}
          <button
            type="button"
            onClick={() => setManualOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-navy/20 bg-white text-navy text-xs font-semibold px-3.5 py-2 hover:border-teal hover:text-teal transition-colors"
          >
            <ArrowLeftRight size={14} /> Compare manually
          </button>
        </div>
      </div>

      {/* Side-by-side Move-in vs Move-out */}
      <div className="flex flex-col lg:flex-row gap-6">
        <MediaStrip photos={moveIn} alt={`Move-in — ${item.name}`} label="Accepted Move-in (Locked)" />
        <div className="hidden lg:block w-px bg-navy/10" />
        <MediaStrip photos={moveOut} alt={`Move-out — ${item.name}`} label="Move-out" />
      </div>

      {/* Manual comparison interactive inspector */}
      {manualOpen && (
        <ManualCompareInspector
          item={item}
          moveInImages={moveIn}
          moveOutImages={moveOut}
          onSaved={(rec) => {
            onManualSaved(item.id, rec);
            setManualOpen(false);
            setFeedback("Manual comparison saved.");
          }}
          onClose={() => setManualOpen(false)}
        />
      )}

      {/* AI Suggestion result card with scanning animation */}
      {ai && (
        <div className="mt-4 rounded-xl bg-gold/10 border border-gold/30 p-4 space-y-2 relative overflow-hidden">
          {/* Scanning line animation */}
          <div className="absolute inset-0 pointer-events-none overflow-hidden rounded-xl">
            <div className="rp-scan-line absolute inset-0 w-full h-1 bg-gradient-to-r from-transparent via-gold/50 to-transparent" />
          </div>
          <div className="relative z-10">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles size={16} className="text-gold" />
                <span className="text-xs font-bold uppercase tracking-wide text-navy bg-gold/25 rounded-full px-2.5 py-0.5">
                  AI suggestion
                </span>
                <ChangeBadge changeType={ai.changeType} />
              </div>
              <span className="text-xs text-navy-soft">
                Confidence: <strong>{Math.round(ai.confidence * 100)}%</strong>
              </span>
            </div>
            <p className="text-sm text-navy">{ai.description}</p>
            {ai.location && (
              <p className="text-xs text-navy-soft">
                Location: <span className="font-semibold text-navy">{ai.location}</span>
              </p>
            )}
            {ai.retakeAdvice && (
              <p className="text-xs text-amber-800 bg-amber-soft/70 rounded-lg px-3 py-1.5">
                Retake advice: {ai.retakeAdvice}
              </p>
            )}
            <p className="text-[11px] text-navy-soft/70">
              AI suggestion only — AI cannot accept, dispute, price deductions, or decide fault.
            </p>
          </div>
        </div>
      )}

      {/* Manual comparison summary card */}
      {manual && (
        <div className="mt-3 rounded-xl bg-bg border border-navy/10 p-3.5 space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-navy">
              Manual comparison by {manual.authorName} ({manual.authorRole})
            </span>
            <ChangeBadge changeType={manual.changeType} />
          </div>
          <p className="text-sm text-navy-soft">{manual.note}</p>
        </div>
      )}

      {/* Both sides' human decisions + [Agree] [Disagree] [Add comment] */}
      <div className="mt-4 pt-4 border-t border-navy/10 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <DecisionBadge label="Owner" decision={ownerDec} />
            <DecisionBadge label="Tenant" decision={tenantDec} />
          </div>

          {canDecide && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void submitDecision("agree")}
                disabled={busy}
                className={`inline-flex items-center gap-1 rounded-lg text-xs font-semibold px-3 py-1.5 transition-colors disabled:opacity-50 ${
                  myDec?.decision === "agree"
                    ? "bg-teal text-white"
                    : "bg-teal-soft text-teal hover:bg-teal hover:text-white"
                }`}
              >
                <Check size={13} /> Agree
              </button>
              <button
                type="button"
                onClick={() => {
                  setDisagreeOpen((v) => !v);
                  setCommentOpen(false);
                }}
                disabled={busy}
                className={`inline-flex items-center gap-1 rounded-lg text-xs font-semibold px-3 py-1.5 transition-colors disabled:opacity-50 ${
                  myDec?.decision === "disagree"
                    ? "bg-coral text-white"
                    : "border border-coral/40 text-coral hover:bg-coral-soft"
                }`}
              >
                <X size={13} /> Disagree
              </button>
              <button
                type="button"
                onClick={() => {
                  setCommentOpen((v) => !v);
                  setDisagreeOpen(false);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-navy/20 text-navy text-xs font-semibold px-3 py-1.5 hover:border-teal hover:text-teal"
              >
                <MessageSquarePlus size={13} /> Add comment
              </button>
            </div>
          )}
        </div>

        {(ownerDec?.note || tenantDec?.note) && (
          <div className="space-y-1 text-xs">
            {ownerDec?.note && (
              <p className="text-navy-soft">
                <strong className="text-navy">Owner note:</strong> “{ownerDec.note}”
              </p>
            )}
            {tenantDec?.note && (
              <p className="text-navy-soft">
                <strong className="text-navy">Tenant note:</strong> “{tenantDec.note}”
              </p>
            )}
          </div>
        )}

        {disagreeOpen && (
          <div className="rounded-xl border border-coral/30 bg-coral-soft/30 p-3 space-y-2">
            <textarea
              value={disagreeNote}
              onChange={(e) => setDisagreeNote(e.target.value)}
              rows={2}
              placeholder="Explain why you disagree with this comparison result…"
              className="w-full rounded-lg border border-navy/15 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-coral"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void submitDecision("disagree")}
                disabled={busy}
                className="rounded-lg bg-coral text-white text-xs font-semibold px-3 py-1.5 disabled:opacity-50"
              >
                Disagree
              </button>
              <button
                type="button"
                onClick={() => setDisagreeOpen(false)}
                className="text-xs text-navy-soft px-2 py-1.5"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {commentOpen && (
          <div className="rounded-xl border border-teal/30 bg-white p-3 space-y-2">
            <textarea
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              rows={2}
              placeholder="Add a comment on this comparison…"
              className="w-full rounded-lg border border-navy/15 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void submitComment()}
                disabled={busy || !commentText.trim()}
                className="rounded-lg bg-navy text-white text-xs font-semibold px-3 py-1.5 disabled:opacity-50"
              >
                Add comment
              </button>
              <button
                type="button"
                onClick={() => setCommentOpen(false)}
                className="text-xs text-navy-soft px-2 py-1.5"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {comments.length > 0 && (
          <div className="space-y-1.5 pt-1">
            {comments.map((c) => (
              <div key={c.id} className="rounded-lg bg-bg border border-navy/10 px-3 py-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-navy">
                    {c.authorName}{" "}
                    <span className="text-[10px] uppercase font-bold text-teal">({c.authorRole})</span>
                  </span>
                  <span className="text-[10px] text-navy-soft/60">
                    {new Date(c.createdAt).toLocaleString()}
                  </span>
                </div>
                <p className="text-navy-soft mt-0.5">{c.text}</p>
              </div>
            ))}
          </div>
        )}

        {feedback && <p className="text-xs font-semibold text-teal">{feedback}</p>}
        {error && <p className="text-xs text-coral">{error}</p>}
      </div>
    </Card>
  );
}

export default function Compare() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const initialMode = searchParams.get("mode");

  const [data, setData] = useState<ChecklistResponse | null>(null);
  const [compData, setCompData] = useState<ComparisonsListResponse | null>(null);
  const [error, setError] = useState<{ status?: number; message: string } | null>(null);
  const [aiDialog, setAiDialog] = useState<{
    item: ChecklistItem;
    moveIn: ChecklistPhoto[];
    moveOut: ChecklistPhoto[];
  } | null>(null);

  useEffect(() => {
    if (!id) return;
    Promise.all([
      api<ChecklistResponse>(`/tenancies/${id}/checklist`),
      api<ComparisonsListResponse>(`/tenancies/${id}/comparisons`),
    ])
      .then(([chk, cmp]) => {
        setData(chk);
        setCompData(cmp);
      })
      .catch((e) =>
        setError({
          status: e instanceof ApiClientError ? e.status : undefined,
          message: errMsg(e, "Failed to load comparison"),
        }),
      );
  }, [id]);

  if (error?.status === 403) return <NoAccess />;

  if (error) {
    return (
      <InnerPageShell title="Error" subtitle="Could not load comparison.">
        <Card className="p-8">
          <p className="text-coral bg-coral-soft rounded-lg px-4 py-3 text-sm">{error.message}</p>
        </Card>
      </InnerPageShell>
    );
  }

  if (!data || !compData) {
    return (
      <InnerPageShell>
        <LoadingSkeleton className="h-12 mb-6" />
        <div className="space-y-4">
          <LoadingSkeleton className="h-48" />
          <LoadingSkeleton className="h-48" />
        </div>
      </InnerPageShell>
    );
  }

  const { tenancy, role, rooms } = data;
  const canDecide = ["move_in_locked", "move_out_open", "deductions_open"].includes(tenancy.status);
  const hasMoveOut = rooms.some((r) => r.items.some((i) => i.photos.some((p) => p.phase === "move_out")));

  const upsertSummary = (
    itemId: string,
    updater: (cur: ItemComparisonSummary) => ItemComparisonSummary,
  ) => {
    setCompData((prev) => {
      if (!prev) return prev;
      const existing: ItemComparisonSummary = prev.comparisons[itemId] ?? {
        itemId,
        latestAI: null,
        latestManual: null,
        ownerDecision: null,
        tenantDecision: null,
        comments: [],
      };
      return {
        ...prev,
        comparisons: {
          ...prev.comparisons,
          [itemId]: updater(existing),
        },
      };
    });
  };

  let firstItemFlag = initialMode === "manual";

  return (
    <InnerPageShell
      title="Move-in vs move-out comparison"
      subtitle={`${tenancy.propertyLabel} · Compare locked move-in evidence with move-out media`}
      actions={<StatusBadge status={tenancy.status} />}
    >
      <div className="max-w-5xl space-y-6">
        {!compData.aiConfigured && (
          <div className="rounded-xl bg-amber-soft/80 border border-gold/40 px-4 py-3 text-sm text-navy flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2">
              <AlertTriangle size={16} className="text-gold shrink-0" />
              <span>
                <strong>AI is not set up yet</strong> — you can still compare every item manually and record your
                agreement or disagreement below.
              </span>
            </div>
          </div>
        )}

        {!hasMoveOut && (
          <div className="text-sm text-navy bg-gold/10 border border-gold/30 rounded-xl px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
            <span>No move-out photos or videos uploaded yet.</span>
            {role === "tenant" && (
              <Link to={`/tenancies/${tenancy.id}/move-out`}>
                <Button size="sm">Upload move-out media</Button>
              </Link>
            )}
          </div>
        )}

        {rooms.map((room, idx) => (
          <motion.section
            key={room.id}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: idx * 0.05 }}
            className="space-y-4"
          >
            <h2 className="font-display font-semibold text-xl text-navy flex items-center gap-2">
              <span className="w-8 h-8 rounded-lg bg-teal-soft text-teal grid place-items-center text-sm">
                {idx + 1}
              </span>
              {room.name}
            </h2>
            {room.items.map((item) => {
              const openByDefault = firstItemFlag;
              firstItemFlag = false;
              return (
                <ComparisonItemCard
                  key={item.id}
                  item={item}
                  role={role}
                  canDecide={canDecide}
                  summary={compData.comparisons[item.id]}
                  defaultManualOpen={openByDefault}
                  onOpenAIDialog={(it, mIn, mOut) => setAiDialog({ item: it, moveIn: mIn, moveOut: mOut })}
                  onManualSaved={(itemId, manual) =>
                    upsertSummary(itemId, (cur) => ({ ...cur, latestManual: manual }))
                  }
                  onDecisionSaved={(itemId, decision) =>
                    upsertSummary(itemId, (cur) =>
                      decision.userRole === "owner"
                        ? { ...cur, ownerDecision: decision }
                        : { ...cur, tenantDecision: decision },
                    )
                  }
                  onCommentAdded={(itemId, comment) =>
                    upsertSummary(itemId, (cur) => ({
                      ...cur,
                      comments: [...cur.comments, comment],
                    }))
                  }
                />
              );
            })}
          </motion.section>
        ))}

        {/* Proceed to Deductions / Settlement */}
        {["move_out_open", "deductions_open", "settled"].includes(tenancy.status) && (
          <Card className="p-5 flex flex-wrap items-center justify-between gap-3" noHover>
            <p className="text-sm text-navy-soft">
              {role === "owner"
                ? "Need to claim a deposit deduction based on a move-out difference?"
                : "Review proposed deposit deductions and the settlement summary."}
            </p>
            <div className="flex flex-wrap gap-2">
              <Link to={`/tenancies/${tenancy.id}/deductions`}>
                <Button variant={role === "owner" ? "primary" : "secondary"} size="sm">
                  <span className="inline-flex items-center gap-1.5">
                    <IndianRupee size={14} />
                    {role === "owner" ? "Propose deduction" : "Review deductions"}
                  </span>
                </Button>
              </Link>
              <Link to={`/tenancies/${tenancy.id}/settlement`}>
                <Button variant="secondary" size="sm">
                  View settlement
                </Button>
              </Link>
            </div>
          </Card>
        )}
      </div>

      <AnimatePresence>
        {aiDialog && (
          <AIComparisonDialog
            moveInPhotos={aiDialog.moveIn}
            moveOutPhotos={aiDialog.moveOut}
            itemName={aiDialog.item.name}
            tenancyId={id || ""}
            aiConfigured={compData.aiConfigured}
            onResult={(suggestion) => {
              upsertSummary(aiDialog.item.id, (cur) => ({ ...cur, latestAI: suggestion }));
              setAiDialog(null);
            }}
            onSwitchToManual={() => {
              setAiDialog(null);
            }}
            onCancel={() => setAiDialog(null)}
          />
        )}
      </AnimatePresence>
    </InnerPageShell>
  );
}
