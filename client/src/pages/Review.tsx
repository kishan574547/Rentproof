import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import InnerPageShell from "../components/ui/InnerPageShell";
import Card from "../components/ui/Card";
import Button from "../components/ui/Button";
import StatusBadge from "../components/ui/StatusBadge";
import LoadingSkeleton from "../components/ui/LoadingSkeleton";
import NoAccess from "./NoAccess";
import { api, ApiClientError } from "../lib/api";
import { CONDITION_OPTIONS, type ChecklistResponse, type ChecklistItem } from "../lib/types";
import type { ItemCondition, ItemComment } from "@rentproof/shared";
import { Check, CheckCheck, X, Loader2, Lock, AlertCircle, MessageSquarePlus, Video } from "lucide-react";

function errMsg(e: unknown, fallback: string) {
  return e instanceof ApiClientError ? e.message : fallback;
}

const conditionLabel = (c: string) => CONDITION_OPTIONS.find((o) => o.value === c)?.label ?? c;

function StatusPill({ status }: { status: string | null }) {
  if (!status) return <span className="text-xs font-semibold text-navy-soft/60">Awaiting review</span>;
  if (status === "needs_re_review")
    return (
      <span className="text-xs font-semibold text-amber-700 bg-amber-soft rounded-full px-2.5 py-0.5">
        Updated · Re-review
      </span>
    );
  if (status === "accepted")
    return <span className="text-xs font-semibold text-teal bg-teal-soft rounded-full px-2.5 py-0.5">Accepted</span>;
  return <span className="text-xs font-semibold text-coral bg-coral-soft rounded-full px-2.5 py-0.5">Disputed</span>;
}

function ReviewItem({
  item,
  isOwner,
  canReviewNow,
  locked,
  onResponded,
  onCommentAdded,
}: {
  item: ChecklistItem;
  isOwner: boolean;
  canReviewNow: boolean;
  locked: boolean;
  onResponded: (itemId: string, action: "accept" | "dispute") => void;
  onCommentAdded: (itemId: string, comment: ItemComment) => void;
}) {
  const [disputing, setDisputing] = useState(false);
  const [commenting, setCommenting] = useState(false);
  const [note, setNote] = useState("");
  const [commentText, setCommentText] = useState("");
  const [proposed, setProposed] = useState<ItemCondition | "">("");
  const [busy, setBusy] = useState(false);
  const [commentBusy, setCommentBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const resp = item.latestOwnerResponse;
  const unresolvedDispute = !canReviewNow && resp?.status === "disputed";
  const canAct = isOwner && !locked && !unresolvedDispute;
  const moveInPhotos = item.photos.filter((p) => p.phase === "move_in");
  const comments = item.comments ?? [];

  const send = async (action: "accept" | "dispute") => {
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      await api(`/items/${item.id}/respond`, {
        method: "POST",
        body: {
          action,
          note: action === "dispute" ? note.trim() : undefined,
          proposedCondition: action === "dispute" && proposed ? proposed : undefined,
        },
      });
      setFeedback(action === "accept" ? "Item accepted." : "Dispute recorded.");
      onResponded(item.id, action);
      setDisputing(false);
      setNote("");
      setProposed("");
    } catch (e) {
      setError(errMsg(e, "Could not save response"));
    } finally {
      setBusy(false);
    }
  };

  const sendComment = async () => {
    if (!commentText.trim()) return;
    setCommentBusy(true);
    setError(null);
    try {
      const res = await api<{ comment: ItemComment }>(`/items/${item.id}/comments`, {
        method: "POST",
        body: { text: commentText.trim(), phase: "move_in" },
      });
      onCommentAdded(item.id, res.comment);
      setCommentText("");
      setCommenting(false);
      setFeedback("Comment added.");
    } catch (e) {
      setError(errMsg(e, "Could not add comment"));
    } finally {
      setCommentBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-navy/10 bg-bg/50 p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-semibold text-navy text-sm">{item.name}</p>
          <p className="text-xs text-navy-soft mt-0.5">
            Condition: <span className="font-semibold">{conditionLabel(item.condition)}</span>
            {item.note ? ` · “${item.note}”` : ""}
          </p>
        </div>
        <StatusPill status={resp?.status ?? null} />
      </div>

      {moveInPhotos.length > 0 && (
        <div className="flex flex-wrap gap-2 mt-3">
          {moveInPhotos.map((p) =>
            p.contentType?.startsWith("video/") ? (
              <div key={p.id} className="relative w-32 h-24 rounded-lg overflow-hidden border border-navy/10 bg-navy/5">
                <video
                  src={`/api/photos/${p.id}/image`}
                  controls
                  preload="metadata"
                  className="w-full h-full object-cover"
                />
                <span className="absolute top-1 left-1 rounded bg-navy/75 text-white text-[10px] px-1.5 py-0.5 inline-flex items-center gap-1 pointer-events-none">
                  <Video size={10} /> Video
                </span>
              </div>
            ) : (
              <img
                key={p.id}
                src={`/api/photos/${p.id}/image`}
                alt={item.name}
                className="w-24 h-24 object-cover rounded-lg border border-navy/10"
              />
            ),
          )}
        </div>
      )}

      {resp?.status === "disputed" && (
        <div className="mt-3 rounded-lg bg-coral-soft border border-coral/20 px-3 py-2 text-sm">
          <p className="text-coral font-semibold text-xs uppercase tracking-wide">Owner's dispute</p>
          <p className="text-navy mt-1">{resp.note}</p>
          {resp.proposedCondition && (
            <p className="text-xs text-navy-soft mt-1">
              Suggested condition: {conditionLabel(resp.proposedCondition)}
            </p>
          )}
        </div>
      )}

      {/* Item comments thread */}
      {comments.length > 0 && (
        <div className="mt-3 space-y-1.5 border-t border-navy/10 pt-2.5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-navy-soft/70">Comments</p>
          {comments.map((c) => (
            <div key={c.id} className="rounded-lg bg-white border border-navy/10 px-3 py-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-navy">
                  {c.authorName}{" "}
                  <span className="text-[10px] uppercase font-bold text-teal">({c.authorRole})</span>
                </span>
                <span className="text-[10px] text-navy-soft/60">
                  {new Date(c.createdAt).toLocaleString()}
                </span>
              </div>
              <p className="text-navy-soft mt-1">{c.text}</p>
            </div>
          ))}
        </div>
      )}

      {feedback && (
        <p className="mt-2 text-xs font-semibold text-teal">{feedback}</p>
      )}

      {/* Action buttons */}
      {!locked && !disputing && (
        <div className="flex flex-wrap gap-2 mt-3">
          {canAct && (
            <>
              <button
                onClick={() => send("accept")}
                disabled={busy || resp?.status === "accepted"}
                className="inline-flex items-center gap-1 rounded-lg bg-teal text-white text-xs font-semibold px-3 py-1.5 hover:bg-teal/90 disabled:opacity-50"
              >
                <Check size={13} /> {resp?.status === "accepted" ? "Accepted" : "Accept"}
              </button>
              <button
                onClick={() => {
                  setDisputing(true);
                  setCommenting(false);
                }}
                disabled={busy || resp?.status === "disputed"}
                className="inline-flex items-center gap-1 rounded-lg border border-coral/40 text-coral text-xs font-semibold px-3 py-1.5 hover:bg-coral-soft disabled:opacity-50"
              >
                <X size={13} /> {resp?.status === "disputed" ? "Disputed" : "Dispute with comment"}
              </button>
            </>
          )}
          <button
            onClick={() => {
              setCommenting((v) => !v);
              setDisputing(false);
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-navy/20 text-navy text-xs font-semibold px-3 py-1.5 hover:border-teal hover:text-teal"
          >
            <MessageSquarePlus size={13} /> Add comment
          </button>
        </div>
      )}

      {!locked && commenting && (
        <div className="mt-3 space-y-2 rounded-lg border border-teal/30 bg-white p-3">
          <textarea
            value={commentText}
            onChange={(e) => setCommentText(e.target.value)}
            placeholder="Add a comment about this item…"
            rows={2}
            className="w-full rounded-lg border border-navy/15 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal"
          />
          <div className="flex gap-2">
            <button
              onClick={sendComment}
              disabled={commentBusy || !commentText.trim()}
              className="rounded-lg bg-navy text-white text-xs font-semibold px-3 py-1.5 disabled:opacity-50 inline-flex items-center gap-1"
            >
              {commentBusy ? <Loader2 size={12} className="animate-spin" /> : <MessageSquarePlus size={12} />}
              Add comment
            </button>
            <button onClick={() => setCommenting(false)} className="text-xs text-navy-soft px-2 py-1.5">
              Cancel
            </button>
          </div>
        </div>
      )}

      {canAct && disputing && (
        <div className="mt-3 space-y-2 rounded-lg border border-coral/30 p-3">
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="What's wrong? e.g. 'Scratch on the left door wasn't noted'"
            rows={2}
            className="w-full rounded-lg border border-navy/15 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-coral"
          />
          <select
            value={proposed}
            onChange={(e) => setProposed(e.target.value as ItemCondition | "")}
            className="w-full rounded-lg border border-navy/15 px-3 py-2 text-sm bg-white"
          >
            <option value="">Suggested condition (optional)</option>
            {CONDITION_OPTIONS.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
          {error && <p className="text-xs text-coral">{error}</p>}
          <div className="flex gap-2">
            <button
              onClick={() => send("dispute")}
              disabled={busy || !note.trim()}
              className="rounded-lg bg-coral text-white text-xs font-semibold px-3 py-1.5 disabled:opacity-50 inline-flex items-center gap-1"
            >
              {busy ? <Loader2 size={12} className="animate-spin" /> : <X size={12} />} Dispute with comment
            </button>
            <button onClick={() => setDisputing(false)} className="text-xs text-navy-soft px-2 py-1.5">
              Cancel
            </button>
          </div>
        </div>
      )}
      {error && !disputing && <p className="text-xs text-coral mt-2">{error}</p>}
    </div>
  );
}

export default function Review() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<ChecklistResponse | null>(null);
  const [error, setError] = useState<{ status?: number; message: string } | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkNotice, setBulkNotice] = useState<string | null>(null);

  const load = () =>
    api<ChecklistResponse>(`/tenancies/${id}/checklist`)
      .then(setData)
      .catch((e) =>
        setError({
          status: e instanceof ApiClientError ? e.status : undefined,
          message: errMsg(e, "Failed to load review"),
        }),
      );

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const onResponded = async () => {
    await load();
  };

  const handleAcceptAllReviewed = async () => {
    if (!id) return;
    setBulkBusy(true);
    setBulkNotice(null);
    try {
      const res = await api<{ acceptedCount: number; locked: boolean; disputedRemaining: number }>(
        `/tenancies/${id}/accept-all-reviewed`,
        { method: "POST" },
      );
      await load();
      if (res.locked) {
        setBulkNotice("All items accepted — move-in record is now permanently locked and both sides have been notified.");
      } else {
        setBulkNotice(
          `Accepted ${res.acceptedCount} item(s). ${res.disputedRemaining} disputed item(s) still await tenant correction and resubmission.`,
        );
      }
    } catch (e) {
      setError({ message: errMsg(e, "Could not accept items") });
    } finally {
      setBulkBusy(false);
    }
  };

  const onCommentAdded = (itemId: string, comment: ItemComment) => {
    setData((d) =>
      d
        ? {
            ...d,
            rooms: d.rooms.map((r) => ({
              ...r,
              items: r.items.map((i) =>
                i.id === itemId ? { ...i, comments: [...(i.comments ?? []), comment] } : i,
              ),
            })),
          }
        : d,
    );
  };

  if (error?.status === 403) return <NoAccess />;

  if (error) {
    return (
      <InnerPageShell title="Error" subtitle="Could not load review.">
        <Card className="p-8">
          <p className="text-coral bg-coral-soft rounded-lg px-4 py-3 text-sm">{error.message}</p>
        </Card>
      </InnerPageShell>
    );
  }

  if (!data) {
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
  const locked = ["move_in_locked", "move_out_open", "deductions_open", "settled"].includes(tenancy.status);
  const canReviewNow = tenancy.status === "awaiting_owner_review";
  const allItems = rooms.flatMap((r) => r.items);
  const acceptedCount = allItems.filter((i) => i.latestOwnerResponse?.status === "accepted").length;
  const unreviewedNonDisputedCount = allItems.filter(
    (i) => i.latestOwnerResponse?.status !== "accepted" && i.latestOwnerResponse?.status !== "disputed",
  ).length;
  const progressPercent = allItems.length > 0 ? Math.round((acceptedCount / allItems.length) * 100) : 0;

  return (
    <InnerPageShell
      title="Review move-in checklist"
      subtitle={`${tenancy.propertyLabel} · you are the ${role}`}
      actions={
        <div className="flex items-center gap-2 flex-wrap">
          {role === "owner" &&
            !locked &&
            ["awaiting_owner_review", "move_in_disputed"].includes(tenancy.status) &&
            unreviewedNonDisputedCount > 0 && (
              <Button size="sm" onClick={handleAcceptAllReviewed} loading={bulkBusy} disabled={bulkBusy}>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCheck size={15} /> Accept all reviewed
                </span>
              </Button>
            )}
          <StatusBadge status={tenancy.status} />
        </div>
      }
    >
      <div className="max-w-4xl space-y-6">
        {bulkNotice && (
          <div className="rounded-xl bg-teal-soft border border-teal/25 px-4 py-3 text-sm text-teal font-medium">
            {bulkNotice}
          </div>
        )}
        {!locked && allItems.length > 0 && (
          <Card className="p-6">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="font-display font-semibold text-navy">Review progress</h3>
                <p className="text-sm text-navy-soft mt-1">
                  {acceptedCount} of {allItems.length} items accepted
                </p>
              </div>
              <p className="font-display font-bold text-2xl text-teal">{progressPercent}%</p>
            </div>
            <div className="h-2 bg-navy/10 rounded-full overflow-hidden">
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${progressPercent}%` }}
                transition={{ duration: 0.5 }}
                className="h-full bg-gradient-to-r from-teal to-teal/70"
              />
            </div>
          </Card>
        )}

        <AnimatePresence>
          {locked && (
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="rounded-2xl bg-gradient-to-br from-navy to-navy-soft text-white p-6 flex items-center gap-4"
            >
              <motion.div
                initial={{ rotate: -20, scale: 0 }}
                animate={{ rotate: 0, scale: 1 }}
                transition={{ delay: 0.2, type: "spring", stiffness: 200 }}
                className="w-14 h-14 rounded-full bg-gold/20 grid place-items-center flex-shrink-0 rp-lock-animation"
              >
                <Lock size={28} className="text-gold" />
              </motion.div>
              <div>
                <p className="font-display font-semibold text-lg">Move-in record locked</p>
                <p className="text-sm text-white/70">
                  Both sides accepted every item
                  {tenancy.lockedAt ? ` on ${new Date(tenancy.lockedAt).toLocaleDateString()}` : ""}. This record can
                  never be edited again — it's your evidence for move-out.
                </p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {!locked && role === "owner" && tenancy.status === "awaiting_owner_review" && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-sm text-navy-soft bg-white border border-navy/10 rounded-xl px-4 py-3"
          >
            Accept each item, Dispute it with a note, or Add comment. The record locks automatically once both sides
            accept every item. {acceptedCount}/{allItems.length} accepted.
          </motion.div>
        )}
        {!locked && role === "owner" && tenancy.status === "move_in_disputed" && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-sm text-navy-soft bg-amber-soft/70 border border-gold/30 rounded-xl px-4 py-3"
          >
            Waiting for the tenant to update disputed items and resubmit the move-in checklist.
          </motion.div>
        )}
        {!locked && role === "tenant" && tenancy.status === "move_in_disputed" && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className="rounded-xl bg-coral-soft border border-coral/20 px-4 py-3 text-sm text-navy flex items-start gap-2"
          >
            <AlertCircle size={16} className="text-coral shrink-0 mt-0.5" />
            <span>
              The owner disputed {allItems.filter((i) => i.latestOwnerResponse?.status === "disputed").length} item(s).
              Update the condition, note or media on the{" "}
              <Link to={`/tenancies/${id}/checklist`} className="text-teal font-semibold hover:underline">
                checklist page
              </Link>
              , then resubmit.
            </span>
          </motion.div>
        )}
        {!locked && role === "tenant" && tenancy.status === "awaiting_owner_review" && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-sm text-navy-soft bg-white border border-navy/10 rounded-xl px-4 py-3"
          >
            Submitted — awaiting the owner's review. Silence is never acceptance.
          </motion.div>
        )}

        {rooms.map((room, idx) => (
          <motion.section
            key={room.id}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: idx * 0.05 }}
          >
            <Card className="p-6">
              <h2 className="font-display font-semibold text-lg text-navy mb-4 flex items-center gap-2">
                <span className="w-8 h-8 rounded-lg bg-teal-soft text-teal grid place-items-center text-sm">
                  {idx + 1}
                </span>
                {room.name}
              </h2>
              <div className="space-y-3">
                {room.items.map((item) => (
                  <ReviewItem
                    key={item.id}
                    item={item}
                    isOwner={role === "owner"}
                    canReviewNow={canReviewNow}
                    locked={locked}
                    onResponded={onResponded}
                    onCommentAdded={onCommentAdded}
                  />
                ))}
              </div>
            </Card>
          </motion.section>
        ))}
      </div>
    </InnerPageShell>
  );
}
