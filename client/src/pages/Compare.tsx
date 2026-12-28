import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import BackButton from "../components/BackButton";
import { api, ApiClientError } from "../lib/api";
import type { ChecklistResponse, ChecklistItem } from "../lib/types";
import { ImageOff } from "lucide-react";

function errMsg(e: unknown, fallback: string) {
  return e instanceof ApiClientError ? e.message : fallback;
}

function PhotoPair({ item }: { item: ChecklistItem }) {
  const moveIn = item.photos.filter((p) => p.phase === "move_in");
  const moveOut = item.photos.filter((p) => p.phase === "move_out");

  const strip = (photos: typeof moveIn, alt: string) => (
    <div className="flex-1 min-w-0">
      <p className="text-xs font-semibold uppercase tracking-wide text-navy-soft/70 mb-2">{alt}</p>
      {photos.length === 0 ? (
        <div className="rounded-xl border border-dashed border-navy/20 h-28 grid place-items-center text-navy-soft/50">
          <ImageOff size={20} />
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {photos.map((p) => (
            <img
              key={p.id}
              src={`/api/photos/${p.id}/image`}
              alt={`${alt} — ${item.name}`}
              className="w-24 h-24 object-cover rounded-lg border border-navy/10"
            />
          ))}
        </div>
      )}
    </div>
  );

  return (
    <div className="rounded-xl border border-navy/10 bg-bg/50 p-4">
      <p className="font-semibold text-navy text-sm mb-3">
        {item.name} <span className="text-navy-soft font-normal">· {item.condition}</span>
      </p>
      <div className="flex flex-col sm:flex-row gap-4">
        {strip(moveIn, "Move-in")}
        {strip(moveOut, "Move-out")}
      </div>
    </div>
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
      <div>
        <BackButton fallback={`/tenancies/${id}`} />
        <div className="bg-coral-soft border border-coral/20 rounded-2xl p-6 text-coral text-sm">{error}</div>
      </div>
    );
  }
  if (!data) return <div className="h-40 rounded-2xl bg-white border border-navy/10 animate-pulse" />;

  const { tenancy, rooms } = data;
  const hasMoveOut = rooms.some((r) => r.items.some((i) => i.photos.some((p) => p.phase === "move_out")));

  return (
    <div className="max-w-4xl">
      <BackButton fallback={`/tenancies/${id}`} />
      <h1 className="font-display font-bold text-2xl text-navy">Move-in vs move-out</h1>
      <p className="text-navy-soft text-sm mt-1">
        {tenancy.propertyLabel} — the locked move-in record next to move-out photos.
      </p>

      {!hasMoveOut && (
        <p className="text-sm text-gold bg-gold/10 border border-gold/30 rounded-xl px-4 py-3 mt-4">
          No move-out photos yet — the tenant adds them on the move-out page.
        </p>
      )}

      <div className="mt-6 space-y-6">
        {rooms.map((room) => (
          <section key={room.id} className="bg-white rounded-2xl border border-navy/10 p-5">
            <h2 className="font-display font-semibold text-lg text-navy mb-4">{room.name}</h2>
            <div className="space-y-3">
              {room.items.map((item) => (
                <PhotoPair key={item.id} item={item} />
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
