import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import InnerPageShell from "../components/ui/InnerPageShell";
import Card from "../components/ui/Card";
import LoadingSkeleton from "../components/ui/LoadingSkeleton";
import { api, ApiClientError } from "../lib/api";
import type { ChecklistResponse, ChecklistItem } from "../lib/types";
import { ImageOff, ZoomIn } from "lucide-react";

function errMsg(e: unknown, fallback: string) {
  return e instanceof ApiClientError ? e.message : fallback;
}

function PhotoStrip({ photos, alt, label }: { photos: ChecklistItem["photos"]; alt: string; label: string }) {
  const [zoomed, setZoomed] = useState<string | null>(null);

  return (
    <div className="flex-1 min-w-0">
      <p className="text-xs font-semibold uppercase tracking-wide text-navy-soft/70 mb-3 flex items-center gap-2">
        {label}
      </p>
      {photos.length === 0 ? (
        <div className="rounded-xl border-2 border-dashed border-navy/20 h-32 grid place-items-center text-navy-soft/50">
          <ImageOff size={24} />
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {photos.map((p) => (
            <motion.div
              key={p.id}
              whileHover={{ scale: 1.02 }}
              className="relative group cursor-pointer"
              onClick={() => setZoomed(`/api/photos/${p.id}/image`)}
            >
              <img
                src={`/api/photos/${p.id}/image`}
                alt={`${alt} — ${p.id}`}
                className="w-full aspect-square object-cover rounded-lg border border-navy/10"
              />
              <div className="absolute inset-0 bg-navy/0 group-hover:bg-navy/20 rounded-lg transition-colors flex items-center justify-center opacity-0 group-hover:opacity-100">
                <ZoomIn size={20} className="text-white" />
              </div>
            </motion.div>
          ))}
        </div>
      )}

      {/* Zoom modal */}
      <AnimatePresence>
        {zoomed && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-navy/80 z-50 flex items-center justify-center p-4"
            onClick={() => setZoomed(null)}
          >
            <motion.img
              initial={{ scale: 0.9 }}
              animate={{ scale: 1 }}
              exit={{ scale: 0.9 }}
              src={zoomed}
              alt={alt}
              className="max-w-full max-h-full rounded-lg shadow-2xl"
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function PhotoPair({ item }: { item: ChecklistItem }) {
  const moveIn = item.photos.filter((p) => p.phase === "move_in");
  const moveOut = item.photos.filter((p) => p.phase === "move_out");

  return (
    <Card className="p-6">
      <div className="mb-4">
        <h3 className="font-display font-semibold text-navy">{item.name}</h3>
        <p className="text-sm text-navy-soft mt-1">
          Condition: <span className="font-semibold capitalize">{item.condition}</span>
          {item.note && ` · ${item.note}`}
        </p>
      </div>
      <div className="flex flex-col lg:flex-row gap-6">
        <PhotoStrip photos={moveIn} alt={`Move-in — ${item.name}`} label="Move-in" />
        <div className="hidden lg:block w-px bg-navy/10" />
        <PhotoStrip photos={moveOut} alt={`Move-out — ${item.name}`} label="Move-out" />
      </div>
    </Card>
  );
}

export default function Compare() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<ChecklistResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<ChecklistResponse>(`/tenancies/${id}/checklist`)
      .then(setData)
      .catch((e) => setError(errMsg(e, "Failed to load comparison")));
  }, [id]);

  if (error) {
    return (
      <InnerPageShell title="Error" subtitle="Could not load comparison.">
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

  const { tenancy, rooms } = data;
  const hasMoveOut = rooms.some((r) => r.items.some((i) => i.photos.some((p) => p.phase === "move_out")));

  return (
    <InnerPageShell
      title="Move-in vs move-out"
      subtitle={`${tenancy.propertyLabel} — the locked move-in record next to move-out photos.`}
    >
      <div className="max-w-5xl space-y-6">
        <AnimatePresence>
          {!hasMoveOut && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="text-sm text-gold bg-gold/10 border border-gold/30 rounded-xl px-4 py-3"
            >
              No move-out photos yet — the tenant adds them on the move-out page.
            </motion.div>
          )}
        </AnimatePresence>

        {rooms.map((room, idx) => (
          <motion.section
            key={room.id}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: idx * 0.05 }}
          >
            <Card className="p-6">
              <h2 className="font-display font-semibold text-xl text-navy mb-6 flex items-center gap-2">
                <span className="w-8 h-8 rounded-lg bg-teal-soft text-teal grid place-items-center text-sm">
                  {idx + 1}
                </span>
                {room.name}
              </h2>
              <div className="space-y-4">
                {room.items.map((item) => (
                  <PhotoPair key={item.id} item={item} />
                ))}
              </div>
            </Card>
          </motion.section>
        ))}
      </div>
    </InnerPageShell>
  );
}
