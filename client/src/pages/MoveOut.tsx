import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import BackButton from "../components/BackButton";
import { api, uploadFile, ApiClientError } from "../lib/api";
import { compressImage } from "../lib/image";
import type { ChecklistResponse, ChecklistItem } from "../lib/types";
import { Camera, Loader2 } from "lucide-react";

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
      <p className="font-semibold text-navy text-sm">{item.name}</p>
      <p className="text-xs text-navy-soft mt-0.5">Move-in condition: {item.condition}</p>

      <div className="flex flex-wrap gap-2 mt-3">
        {photos.map((p) => (
          <div key={p.id} className="relative group">
            <img
              src={`/api/photos/${p.id}/image`}
              alt={`Move-out photo of ${item.name}`}
              className="w-20 h-20 object-cover rounded-lg border border-navy/10"
            />
            {canUpload && (
              <button
                onClick={() => remove(p.id)}
                className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-coral text-white text-[10px] grid place-items-center opacity-0 group-hover:opacity-100"
              >
                ×
              </button>
            )}
          </div>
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
            <button
              onClick={() => fileRef.current?.click()}
              disabled={busy}
              className="w-20 h-20 rounded-lg border-2 border-dashed border-teal/40 text-teal grid place-items-center hover:bg-teal-soft/50 transition-colors disabled:opacity-50"
            >
              {busy ? <Loader2 size={18} className="animate-spin" /> : <Camera size={20} />}
            </button>
          </>
        )}
      </div>
      {error && <p className="text-xs text-coral mt-2">{error}</p>}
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
      <div>
        <BackButton fallback={`/tenancies/${id}`} />
        <div className="bg-coral-soft border border-coral/20 rounded-2xl p-6 text-coral text-sm">{error}</div>
      </div>
    );
  }
  if (!data) return <div className="h-40 rounded-2xl bg-white border border-navy/10 animate-pulse" />;

  const { tenancy, role, rooms } = data;
  const canUpload = role === "tenant" && tenancy.status === "move_out_open";

  return (
    <div className="max-w-3xl">
      <BackButton fallback={`/tenancies/${id}`} />
      <h1 className="font-display font-bold text-2xl text-navy">Move-out photos</h1>
      <p className="text-navy-soft text-sm mt-1">{tenancy.propertyLabel}</p>

      {tenancy.status === "move_in_locked" && (
        <div className="mt-6 bg-white rounded-2xl border border-navy/10 p-6">
          <p className="text-sm text-navy-soft mb-4">
            The move-in record is locked. When you move out, photograph the same items so both
            sides can compare condition.
          </p>
          <label className="block text-xs font-semibold text-navy-soft mb-1">Actual move-out date</label>
          <input
            type="date"
            value={moveOutDate}
            onChange={(e) => setMoveOutDate(e.target.value)}
            className="rounded-xl border border-navy/15 px-3 py-2 text-sm mb-4"
          />
          <button
            onClick={start}
            disabled={starting}
            className="rounded-xl bg-teal text-white text-sm font-semibold px-5 py-2.5 hover:bg-teal/90 disabled:opacity-50"
          >
            {starting ? "Starting…" : "Start move-out"}
          </button>
        </div>
      )}

      {tenancy.status === "move_out_open" && (
        <p className="text-sm text-navy-soft bg-teal-soft/50 border border-teal/20 rounded-xl px-4 py-3 mt-4">
          Photograph each item as it is <strong>now</strong> — same angles help. The owner will
          see these next to the locked move-in photos.
        </p>
      )}

      <div className="mt-6 space-y-6">
        {rooms.map((room) => (
          <section key={room.id} className="bg-white rounded-2xl border border-navy/10 p-5">
            <h2 className="font-display font-semibold text-lg text-navy mb-4">{room.name}</h2>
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
          </section>
        ))}
      </div>
    </div>
  );
}
