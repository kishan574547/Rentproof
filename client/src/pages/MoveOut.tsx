import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import InnerPageShell from "../components/ui/InnerPageShell";
import Card from "../components/ui/Card";
import Button from "../components/ui/Button";
import StatusBadge from "../components/ui/StatusBadge";
import LoadingSkeleton from "../components/ui/LoadingSkeleton";
import ItemMediaManager from "../components/ItemMediaManager";
import NoAccess from "./NoAccess";
import { api, ApiClientError } from "../lib/api";
import type { ChecklistResponse, ChecklistItem, ChecklistPhoto } from "../lib/types";
import { CheckCircle, Sparkles, ArrowLeftRight, Video, Eye, Clock, Home as HomeIcon, Layers } from "lucide-react";

function errMsg(e: unknown, fallback: string) {
  return e instanceof ApiClientError ? e.message : fallback;
}

function MoveOutItemCard({
  item,
  canUpload,
  onUploaded,
  onDeleted,
}: {
  item: ChecklistItem;
  canUpload: boolean;
  onUploaded: (itemId: string, photo: ChecklistPhoto) => void;
  onDeleted: (itemId: string, photoId: string) => void;
}) {
  const moveInMedia = item.photos.filter((p) => p.phase === "move_in");
  const moveOutMedia = item.photos.filter((p) => p.phase === "move_out");

  return (
    <div className="rounded-xl border border-navy/10 bg-bg/50 p-4 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-semibold text-navy">{item.name}</p>
          <p className="text-xs text-navy-soft mt-0.5">
            Locked move-in condition: <span className="font-semibold capitalize">{item.condition}</span>
            {item.note ? ` · “${item.note}”` : ""}
          </p>
        </div>
        {moveOutMedia.length > 0 && (
          <span className="inline-flex items-center gap-1 rounded-full bg-teal-soft px-2.5 py-0.5 text-xs text-teal font-semibold">
            <CheckCircle size={13} /> {moveOutMedia.length} captured
          </span>
        )}
      </div>

      {/* Move-in photo guide (always shown side-by-side while capturing move-out media) */}
      <div className="rounded-xl bg-white border border-teal/20 p-3">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-teal mb-2">
          <Eye size={14} />
          <span>Move-in photo guide (match this angle and lighting)</span>
        </div>
        {moveInMedia.length === 0 ? (
          <p className="text-xs text-navy-soft/70">No move-in media was attached to this item.</p>
        ) : (
          <div className="flex flex-wrap gap-2.5">
            {moveInMedia.map((p) => {
              const isVideo = Boolean(p.isVideo || p.contentType?.startsWith("video/"));
              return isVideo ? (
                <div
                  key={p.id}
                  className="relative w-32 h-24 rounded-lg overflow-hidden border border-navy/10 bg-navy/5"
                >
                  <video
                    src={`/api/photos/${p.id}/image`}
                    controls
                    preload="metadata"
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute top-1 left-1 rounded bg-navy/80 text-white text-[10px] px-1.5 py-0.5 inline-flex items-center gap-1 pointer-events-none">
                    <Video size={10} /> Move-in
                  </span>
                </div>
              ) : (
                <div key={p.id} className="relative w-24 h-24 rounded-lg overflow-hidden border border-navy/10">
                  <img
                    src={`/api/photos/${p.id}/image`}
                    alt={`Move-in guide for ${item.name}`}
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute bottom-1 left-1 rounded bg-navy/75 text-white text-[9px] font-semibold px-1.5 py-0.5">
                    Move-in
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Move-out media uploader (passes moveInMedia to live camera ghost overlay too) */}
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-navy-soft/70">
          Move-out evidence
        </p>
        <ItemMediaManager
          itemId={item.id}
          itemName={item.name}
          phase="move_out"
          photos={moveOutMedia}
          editable={canUpload}
          guidePhotos={moveInMedia}
          guideCondition={item.condition}
          guideNote={item.note}
          onUploaded={(photo) => onUploaded(item.id, photo)}
          onDeleted={(photoId) => onDeleted(item.id, photoId)}
        />
      </div>
    </div>
  );
}

export default function MoveOut() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<ChecklistResponse | null>(null);
  const [error, setError] = useState<{ status?: number; message: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [moveOutDate, setMoveOutDate] = useState(new Date().toISOString().slice(0, 10));
  const [starting, setStarting] = useState(false);
  const [selectedRoomId, setSelectedRoomId] = useState<string>("ALL");

  const load = () =>
    api<ChecklistResponse>(`/tenancies/${id}/checklist`)
      .then(setData)
      .catch((e) =>
        setError({
          status: e instanceof ApiClientError ? e.status : undefined,
          message: errMsg(e, "Failed to load move-out page"),
        }),
      );

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const start = async () => {
    setStarting(true);
    setActionError(null);
    try {
      await api(`/tenancies/${id}/start-move-out`, {
        method: "POST",
        body: { actualMoveOutDate: moveOutDate || undefined },
      });
      setNotice("Move-out started! Upload move-out photos or videos matching each move-in photo guide.");
      await load();
    } catch (e) {
      setActionError(errMsg(e, "Could not start move-out"));
    } finally {
      setStarting(false);
    }
  };

  if (error?.status === 403) return <NoAccess />;

  if (error) {
    return (
      <InnerPageShell title="Error" subtitle="Could not load move-out checklist.">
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
  const canUpload = role === "tenant" && tenancy.status === "move_out_open";
  const allItems = rooms.flatMap((r) => r.items);
  const itemsCaptured = allItems.filter((i) => i.photos.some((p) => p.phase === "move_out")).length;
  const totalItems = allItems.length;

  return (
    <InnerPageShell
      title="Move-out evidence"
      subtitle={`${tenancy.propertyLabel} · you are the ${role}`}
      actions={<StatusBadge status={tenancy.status} />}
    >
      <div className="max-w-4xl space-y-6">
        <AnimatePresence>
          {notice && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="rounded-xl bg-teal-soft border border-teal/25 px-4 py-3 text-sm text-teal font-medium"
            >
              {notice}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Progress + Compare CTAs */}
        {["move_out_open", "deductions_open", "settled"].includes(tenancy.status) && totalItems > 0 && (
          <Card className="p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display font-semibold text-navy">Move-out capture progress</h3>
                <p className="text-sm text-navy-soft mt-1">
                  {itemsCaptured} of {totalItems} item(s) have move-out photos or videos
                </p>
              </div>
              <p className="font-display font-bold text-2xl text-teal">
                {Math.round((itemsCaptured / totalItems) * 100)}%
              </p>
            </div>
            <div className="h-2 bg-navy/10 rounded-full overflow-hidden">
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${(itemsCaptured / totalItems) * 100}%` }}
                transition={{ duration: 0.5 }}
                className="h-full bg-gradient-to-r from-teal to-teal/70"
              />
            </div>

            <div className="flex flex-wrap gap-3 pt-2">
              <Link to={`/tenancies/${tenancy.id}/compare?mode=ai`}>
                <Button>
                  <span className="inline-flex items-center gap-1.5">
                    <Sparkles size={15} /> Compare with AI
                  </span>
                </Button>
              </Link>
              <Link to={`/tenancies/${tenancy.id}/compare?mode=manual`}>
                <Button variant="secondary">
                  <span className="inline-flex items-center gap-1.5">
                    <ArrowLeftRight size={15} /> Compare manually
                  </span>
                </Button>
              </Link>
            </div>
          </Card>
        )}

        {/* Start move-out card — Tenant only! */}
        {tenancy.status === "move_in_locked" && role === "tenant" && (
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
            <Card className="p-6">
              <h3 className="font-display font-semibold text-navy mb-2">Start move-out</h3>
              <p className="text-sm text-navy-soft mb-5">
                The move-in record is permanently locked. Start move-out to upload photos or videos of the same items
                using your move-in photo guide.
              </p>
              {actionError && (
                <p className="text-sm text-coral bg-coral-soft rounded-lg px-3 py-2 mb-4">{actionError}</p>
              )}
              <div className="space-y-4">
                <div>
                  <label htmlFor="actual-move-out" className="block text-xs font-semibold text-navy-soft mb-1.5">
                    Actual move-out date
                  </label>
                  <input
                    id="actual-move-out"
                    type="date"
                    min={tenancy.moveInDate}
                    value={moveOutDate}
                    onChange={(e) => setMoveOutDate(e.target.value)}
                    className="w-full sm:w-64 rounded-xl border border-navy/15 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal"
                  />
                </div>
                <Button onClick={start} disabled={starting} loading={starting}>
                  {starting ? "Starting…" : "Start move-out"}
                </Button>
              </div>
            </Card>
          </motion.div>
        )}

        {tenancy.status === "move_in_locked" && role === "owner" && (
          <Card className="p-6 flex items-start gap-3">
            <Clock size={20} className="text-gold shrink-0 mt-0.5" />
            <div>
              <h3 className="font-display font-semibold text-navy">Waiting for tenant to start move-out</h3>
              <p className="text-sm text-navy-soft mt-1">
                Only the tenant starts move-out and uploads move-out photos or videos. Once uploaded, both of you can
                compare every item and record your agreement or disagreement.
              </p>
            </div>
          </Card>
        )}

        {rooms.length > 1 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedRoomId("ALL")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-semibold border transition-all shrink-0 ${
                selectedRoomId === "ALL"
                  ? "bg-navy text-white border-navy shadow-sm"
                  : "bg-white text-navy-soft border-navy/15 hover:border-teal"
              }`}
            >
              <Layers size={14} className={selectedRoomId === "ALL" ? "text-gold" : "text-navy-soft"} />
              All rooms ({rooms.length})
            </button>
            {rooms.map((r) => {
              const captured = r.items.filter((i) => i.photos.some((p) => p.phase === "move_out")).length;
              const active = selectedRoomId === r.id;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setSelectedRoomId(r.id)}
                  className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-semibold border transition-all shrink-0 ${
                    active
                      ? "bg-navy text-white border-navy shadow-sm"
                      : "bg-white text-navy-soft border-navy/15 hover:border-teal"
                  }`}
                >
                  <HomeIcon size={14} className={active ? "text-gold" : "text-teal"} />
                  <span className="capitalize">{r.name}</span>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${active ? "bg-white/15 text-white" : "bg-navy/8 text-navy-soft"}`}>
                    {captured}/{r.items.length}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {(selectedRoomId === "ALL" ? rooms : rooms.filter((r) => r.id === selectedRoomId)).map((room, idx) => (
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
              <div className="space-y-4">
                {room.items.map((item) => (
                  <MoveOutItemCard
                    key={item.id}
                    item={item}
                    canUpload={canUpload}
                    onUploaded={(itemId, photo) =>
                      setData((d) =>
                        d
                          ? {
                              ...d,
                              rooms: d.rooms.map((r) => ({
                                ...r,
                                items: r.items.map((i) =>
                                  i.id === itemId ? { ...i, photos: [...i.photos, photo] } : i,
                                ),
                              })),
                            }
                          : d,
                      )
                    }
                    onDeleted={(itemId, photoId) =>
                      setData((d) =>
                        d
                          ? {
                              ...d,
                              rooms: d.rooms.map((r) => ({
                                ...r,
                                items: r.items.map((i) =>
                                  i.id === itemId
                                    ? { ...i, photos: i.photos.filter((p) => p.id !== photoId) }
                                    : i,
                                ),
                              })),
                            }
                          : d,
                      )
                    }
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
