import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import InnerPageShell from "../components/ui/InnerPageShell";
import Card from "../components/ui/Card";
import StatusBadge from "../components/ui/StatusBadge";
import LoadingSkeleton from "../components/ui/LoadingSkeleton";
import { api, ApiClientError } from "../lib/api";
import { CONDITION_OPTIONS, type ChecklistResponse, type ChecklistItem } from "../lib/types";
import type { ItemCondition } from "@rentproof/shared";
import { Check, X, Loader2, Lock, AlertCircle } from "lucide-react";

function errMsg(e: unknown, fallback: string) {
  return e instanceof ApiClientError ? e.message : fallback;
}

const conditionLabel = (c: string) => CONDITION_OPTIONS.find((o) => o.value === c)?.label ?? c;

function StatusPill({ status }: { status: string | null }) {
  if (!status) return <span className="text-xs font-semibold text-navy-soft/60">Awaiting review</span>;
  if (status === "accepted")
    return <span className="text-xs font-semibold text-teal bg-teal-soft rounded-full px-2.5 py-0.5">Accepted</span>;
  return <span className="text-xs font-semibold text-coral bg-coral-soft rounded-full px-2.5 py-0.5">Disputed</span>;
}

function ReviewItem({
  item,
  isOwner,
  locked,
  onResponded,
}: {
  item: ChecklistItem;
  isOwner: boolean;
  locked: boolean;
  onResponded: (itemId: string, action: "accept" | "dispute") => void;
}) {
  const [disputing, setDisputing] = useState(false);
  const [note, setNote] = useState("");
  const [proposed, setProposed] = useState<ItemCondition | "">("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const resp = item.latestOwnerResponse;
  const canAct = isOwner && !locked;

  const send = async (action: "accept" | "dispute") => {
    setBusy(true);
    setError(null);
    try {
      await api(`/items/${item.id}/respond`, {
        method: "POST",
        body: {
          action,
          note: action === "dispute" ? note.trim() : undefined,
          proposedCondition: action === "dispute" && proposed ? proposed : undefined,
        },
      });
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

      {item.photos.length > 0 && (
        <div className="flex flex-wrap gap-2 mt-3">
          {item.photos.map((p) => (
            <img
              key={p.id}
              src={`/api/photos/${p.id}/image`}
              alt={item.name}
              className="w-20 h-20 object-cover rounded-lg border border-navy/10"
            />
          ))}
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

      {canAct && !disputing && (
        <div className="flex gap-2 mt-3">
          <button
            onClick={() => send("accept")}
            disabled={busy || resp?.status === "accepted"}
            className="inline-flex items-center gap-1 rounded-lg bg-teal text-white text-xs font-semibold px-3 py-1.5 hover:bg-teal/90 disabled:opacity-50"
          >
            <Check size={13} /> {resp?.status === "accepted" ? "Accepted" : "Accept"}
          </button>
          <button
            onClick={() => setDisputing(true)}
            disabled={busy || resp?.status === "disputed"}
            className="inline-flex items-center gap-1 rounded-lg border border-coral/40 text-coral text-xs font-semibold px-3 py-1.5 hover:bg-coral-soft disabled:opacity-50"
          >
            <X size={13} /> {resp?.status === "disputed" ? "Disputed" : "Dispute"}
          </button>
        </div>
      )}

      {canAct && disputing && (
        <div className="mt-3 space-y-2 rounded-lg border border-coral/30 p-3">
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="What's wrong? e.g. 'Scratch on the left door wasn't there at move-in'"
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
              <option key={c.value} value={c.value}>{c.label}</option>
            ))}
          </select>
          {error && <p className="text-xs text-coral">{error}</p>}
          <div className="flex gap-2">
            <button
              onClick={() => send("dispute")}
              disabled={busy || !note.trim()}
              className="rounded-lg bg-coral text-white text-xs font-semibold px-3 py-1.5 disabled:opacity-50 inline-flex items-center gap-1"
            >
              {busy ? <Loader2 size={12} className="animate-spin" /> : <X size={12} />} Send dispute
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
  const [error, setError] = useState<string | null>(null);

  const load = () =>
    api<ChecklistResponse>(`/tenancies/${id}/checklist`)
      .then(setData)
      .catch((e) => setError(errMsg(e, "Failed to load review")));

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const onResponded = async (itemId: string, action: "accept" | "dispute") => {
    // Optimistic local update, then resync with the server (it may have locked).
    setData((d) =>
      d
        ? {
            ...d,
            rooms: d.rooms.map((r) => ({
              ...r,
              items: r.items.map((i) =>
                i.id === itemId
                  ? {
                      ...i,
                      latestOwnerResponse: {
                        status: action === "accept" ? "accepted" : "disputed",
                        note: null,
                        proposedCondition: null,
                        createdAt: new Date().toISOString(),
                      },
                    }
                  : i,
              ),
            })),
          }
        : d,
    );
    await load();
  };

  if (error) {
    return (
      <InnerPageShell title="Error" subtitle="Could not load review.">
        <Card className="p-8">
          <p className="text-coral bg-coral-soft rounded-lg px-4 py-3 text-sm">{error}</p>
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
  const locked = tenancy.status === "move_in_locked";
  const allItems = rooms.flatMap((r) => r.items);
  const acceptedCount = allItems.filter((i) => i.latestOwnerResponse?.status === "accepted").length;
  const progressPercent = allItems.length > 0 ? Math.round((acceptedCount / allItems.length) * 100) : 0;

  return (
    <InnerPageShell
      title="Review move-in checklist"
      subtitle={`${tenancy.propertyLabel} · you are the ${role}`}
      actions={<StatusBadge status={tenancy.status} />}
    >
      <div className="max-w-4xl space-y-6">
        {/* Progress bar */}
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

        {/* Lock animation */}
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
                className="w-14 h-14 rounded-full bg-gold/20 grid place-items-center flex-shrink-0"
              >
                <Lock size={28} className="text-gold" />
              </motion.div>
              <div>
                <p className="font-display font-semibold text-lg">Move-in record locked</p>
                <p className="text-sm text-white/70">
                  Both sides accepted every item{tenancy.lockedAt ? ` on ${new Date(tenancy.lockedAt).toLocaleDateString()}` : ""}.
                  This record can never be edited again — it's your evidence for move-out.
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
            Accept each item, or dispute it with a note. The record locks automatically once
            you've accepted everything. {acceptedCount}/{allItems.length} accepted.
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
              Fix the condition, note or photos on the{" "}
              <Link to={`/tenancies/${id}/checklist`} className="text-teal font-semibold hover:underline">checklist page</Link>,
              then resubmit.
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
                    locked={locked}
                    onResponded={onResponded}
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
