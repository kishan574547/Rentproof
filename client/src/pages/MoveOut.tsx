import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import InnerPageShell from "../components/ui/InnerPageShell";
import Card from "../components/ui/Card";
import Button from "../components/ui/Button";
import StatusBadge from "../components/ui/StatusBadge";
import LoadingSkeleton from "../components/ui/LoadingSkeleton";
import { api, uploadFile, ApiClientError } from "../lib/api";
import { compressImage } from "../lib/image";
import type { ChecklistResponse, ChecklistItem } from "../lib/types";
import { Camera, Loader2, CheckCircle, AlertCircle } from "lucide-react";

function errMsg(e: unknown, fallback: string) {
  return e instanceof ApiClientError ? e.message : fallback;
}

function MoveOutItem({
  item,
  canUpload,
  onUploaded,
  onDeleted,
}: {
  item: ChecklistItem;
  canUpload: boolean;
  onUploaded: (itemId: string, photo: ChecklistItem["photos"][number]) => void;
  onDeleted: (itemId: string, photoId: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const photos = item.photos.filter((p) => p.phase === "move_out");

  const pick = async (file: File) => {
    setBusy(true);
    setError(null);
    try {
      const blob = await compressImage(file);
      const res = await uploadFile<{ photo: ChecklistItem["photos"][number] }>(
        `/items/${item.id}/photos?phase=move_out`,
        blob,
      );
      onUploaded(item.id, res.photo);
    } catch (e) {
      setError(errMsg(e, "Upload failed — try again"));
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const remove = async (photoId: string) => {
    try {
      await api(`/photos/${photoId}`, { method: "DELETE" });
      onDeleted(item.id, photoId);
    } catch (e) {
      setError(errMsg(e, "Could not delete photo"));
    }
  };

  return (
    <div className="rounded-xl border border-navy/10 bg-bg/50 p-4">
      <div className="flex items-start justify-between mb-2">
        <div>
          <p className="font-semibold text-navy">{item.name}</p>
          <p className="text-xs text-navy-soft mt-0.5">Move-in condition: <span className="font-semibold capitalize">{item.condition}</span></p>
        </div>
        {photos.length > 0 && (
          <span className="flex items-center gap-1 text-xs text-teal font-semibold">
            <CheckCircle size={14} /> {photos.length}
          </span>
        )}
      </div>

      <div className="flex flex-wrap gap-2 mt-3">
        {photos.map((p) => (
          <motion.div
            key={p.id}
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            className="relative group"
          >
            <img
              src={`/api/photos/${p.id}/image`}
              alt={`Move-out photo of ${item.name}`}
              className="w-20 h-20 object-cover rounded-lg border border-navy/10"
            />
            {canUpload && (
              <button
                onClick={() => remove(p.id)}
                className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-coral text-white text-[10px] grid place-items-center opacity-0 group-hover:opacity-100 transition-opacity"
              >
                ×
              </button>
            )}
          </motion.div>
        ))}
        {canUpload && (
          <>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void pick(f);
              }}
            />
            <motion.button
              onClick={() => fileRef.current?.click()}
              disabled={busy}
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              className="w-20 h-20 rounded-lg border-2 border-dashed border-teal/40 text-teal grid place-items-center hover:bg-teal-soft/50 transition-colors disabled:opacity-50"
            >
              {busy ? <Loader2 size={18} className="animate-spin" /> : <Camera size={20} />}
            </motion.button>
          </>
        )}
      </div>
      <AnimatePresence>
        {error && (
          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="text-xs text-coral mt-2 flex items-center gap-1"
          >
            <AlertCircle size={12} /> {error}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function MoveOut() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<ChecklistResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [moveOutDate, setMoveOutDate] = useState(new Date().toISOString().slice(0, 10));
  const [starting, setStarting] = useState(false);

  const load = () =>
    api<ChecklistResponse>(`/tenancies/${id}/checklist`)
      .then(setData)
      .catch((e) => setError(errMsg(e, "Failed to load")));

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const start = async () => {
    setStarting(true);
    try {
      await api(`/tenancies/${id}/start-move-out`, {
        method: "POST",
        body: { actualMoveOutDate: moveOutDate || undefined },
      });
      await load();
    } catch (e) {
      setError(errMsg(e, "Could not start move-out"));
    } finally {
      setStarting(false);
    }
  };

  if (error) {
    return (
      <InnerPageShell title="Error" subtitle="Could not load move-out checklist.">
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
  const canUpload = role === "tenant" && tenancy.status === "move_out_open";
  const totalPhotos = rooms.reduce((sum, r) => sum + r.items.reduce((s, i) => s + i.photos.filter((p) => p.phase === "move_out").length, 0), 0);
  const totalItems = rooms.reduce((sum, r) => sum + r.items.length, 0);

  return (
    <InnerPageShell
      title="Move-out photos"
      subtitle={tenancy.propertyLabel}
      actions={<StatusBadge status={tenancy.status} />}
    >
      <div className="max-w-4xl space-y-6">
        {/* Progress */}
        {tenancy.status === "move_out_open" && totalItems > 0 && (
          <Card className="p-6">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="font-display font-semibold text-navy">Move-out progress</h3>
                <p className="text-sm text-navy-soft mt-1">
                  {totalPhotos} of {totalItems} items photographed
                </p>
              </div>
              <p className="font-display font-bold text-2xl text-teal">
                {Math.round((totalPhotos / totalItems) * 100)}%
              </p>
            </div>
            <div className="h-2 bg-navy/10 rounded-full overflow-hidden">
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${(totalPhotos / totalItems) * 100}%` }}
                transition={{ duration: 0.5 }}
                className="h-full bg-gradient-to-r from-teal to-teal/70"
              />
            </div>
          </Card>
        )}

        {tenancy.status === "move_in_locked" && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
          >
            <Card className="p-6">
              <h3 className="font-display font-semibold text-navy mb-4">Start move-out</h3>
              <p className="text-sm text-navy-soft mb-5">
                The move-in record is locked. When you move out, photograph the same items so both
                sides can compare condition.
              </p>
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-navy-soft mb-1.5">Actual move-out date</label>
                  <input
                    type="date"
                    value={moveOutDate}
                    onChange={(e) => setMoveOutDate(e.target.value)}
                    className="w-full rounded-xl border border-navy/15 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal focus:border-teal transition-all"
                  />
                </div>
                <Button onClick={start} disabled={starting} loading={starting}>
                  {starting ? "Starting…" : "Start move-out"}
                </Button>
              </div>
            </Card>
          </motion.div>
        )}

        {tenancy.status === "move_out_open" && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-sm text-navy-soft bg-teal-soft/50 border border-teal/20 rounded-xl px-4 py-3"
          >
            Photograph each item as it is <strong>now</strong> — same angles help. The owner will
            see these next to the locked move-in photos.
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
                  <MoveOutItem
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
