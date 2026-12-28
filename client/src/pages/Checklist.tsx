import { useEffect, useRef, useState, type FormEvent } from "react";
import { useParams } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import InnerPageShell from "../components/ui/InnerPageShell";
import Card from "../components/ui/Card";
import Button from "../components/ui/Button";
import StatusBadge from "../components/ui/StatusBadge";
import LoadingSkeleton from "../components/ui/LoadingSkeleton";
import { api, uploadFile, ApiClientError } from "../lib/api";
import { compressImage } from "../lib/image";
import { CONDITION_OPTIONS, type ChecklistResponse, type ChecklistRoom, type ChecklistItem } from "../lib/types";
import type { ItemCondition } from "@rentproof/shared";
import { Camera, Plus, Trash2, Send, Loader2 } from "lucide-react";

const input =
  "w-full rounded-xl border border-navy/15 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal bg-white";

function errMsg(e: unknown, fallback: string) {
  return e instanceof ApiClientError ? e.message : fallback;
}

/** Warn before leaving while there are unsaved text edits. */
function useUnsavedWarning(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);
}

// ── One item card ────────────────────────────────────────────────
function ItemCard({
  item,
  editable,
  onPatch,
  onDelete,
  onPhotoUploaded,
  onPhotoDeleted,
  setDirty,
}: {
  item: ChecklistItem;
  editable: boolean;
  onPatch: (itemId: string, patch: Partial<ChecklistItem>) => void;
  onDelete: (itemId: string) => void;
  onPhotoUploaded: (itemId: string, photo: ChecklistItem["photos"][number]) => void;
  onPhotoDeleted: (itemId: string, photoId: string) => void;
  setDirty: (d: boolean) => void;
}) {
  const [name, setName] = useState(item.name);
  const [note, setNote] = useState(item.note ?? "");
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [itemError, setItemError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const saveName = async () => {
    if (name.trim() === item.name || !name.trim()) {
      setName(item.name);
      return;
    }
    setSaving(true);
    try {
      await api(`/items/${item.id}`, { method: "PATCH", body: { name: name.trim() } });
      onPatch(item.id, { name: name.trim() });
    } catch (e) {
      setItemError(errMsg(e, "Could not save name"));
      setName(item.name);
    } finally {
      setSaving(false);
    }
  };

  const saveNote = async () => {
    if ((note.trim() || "") === (item.note ?? "")) return;
    setSaving(true);
    try {
      await api(`/items/${item.id}`, { method: "PATCH", body: { note: note.trim() || "" } });
      onPatch(item.id, { note: note.trim() || undefined });
      setDirty(false);
    } catch (e) {
      setItemError(errMsg(e, "Could not save note"));
    } finally {
      setSaving(false);
    }
  };

  const setCondition = async (condition: ItemCondition) => {
    try {
      await api(`/items/${item.id}`, { method: "PATCH", body: { condition } });
      onPatch(item.id, { condition });
    } catch (e) {
      setItemError(errMsg(e, "Could not save condition"));
    }
  };

  const pickPhoto = async (file: File) => {
    setUploading(true);
    setItemError(null);
    try {
      const blob = await compressImage(file);
      const res = await uploadFile<{ photo: ChecklistItem["photos"][number] }>(
        `/items/${item.id}/photos?phase=move_in`,
        blob,
      );
      onPhotoUploaded(item.id, res.photo);
    } catch (e) {
      // Text fields are untouched — nothing is lost on upload failure.
      setItemError(errMsg(e, "Photo upload failed — your text is safe, try again"));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const removePhoto = async (photoId: string) => {
    try {
      await api(`/photos/${photoId}`, { method: "DELETE" });
      onPhotoDeleted(item.id, photoId);
    } catch (e) {
      setItemError(errMsg(e, "Could not delete photo"));
    }
  };

  const removeItem = async () => {
    if (!window.confirm(`Delete "${item.name}" and its photos?`)) return;
    try {
      await api(`/items/${item.id}`, { method: "DELETE" });
      onDelete(item.id);
    } catch (e) {
      setItemError(errMsg(e, "Could not delete item"));
    }
  };

  return (
    <div className="rounded-xl border border-navy/10 bg-bg/50 p-4">
      <div className="flex items-start gap-2">
        <div className="flex-1 grid grid-cols-1 sm:grid-cols-[1fr_150px] gap-2">
          <input
            value={name}
            disabled={!editable || saving}
            onChange={(e) => setName(e.target.value)}
            onBlur={saveName}
            className={input}
            placeholder="Item name (e.g. North wall, Fridge)"
          />
          <select
            value={item.condition}
            disabled={!editable}
            onChange={(e) => setCondition(e.target.value as ItemCondition)}
            className={input}
          >
            {CONDITION_OPTIONS.map((c) => (
              <option key={c.value} value={c.value}>{c.label}</option>
            ))}
          </select>
        </div>
        {editable && (
          <button onClick={removeItem} className="p-2 text-coral/70 hover:text-coral" title="Delete item">
            <Trash2 size={16} />
          </button>
        )}
      </div>

      <textarea
        value={note}
        disabled={!editable}
        onChange={(e) => {
          setNote(e.target.value);
          setDirty(true);
        }}
        placeholder="Note (e.g. small scuff on left side) — optional"
        rows={2}
        className={`${input} mt-2 resize-none`}
      />
      {editable && note !== (item.note ?? "") && (
        <button onClick={saveNote} disabled={saving} className="mt-1 text-xs font-semibold text-teal hover:underline">
          Save note
        </button>
      )}

      {/* Photos */}
      <div className="mt-3 flex flex-wrap gap-2">
        {item.photos.filter((p) => p.phase === "move_in").map((p) => (
          <div key={p.id} className="relative group">
            <img
              src={`/api/photos/${p.id}/image`}
              alt={`Photo of ${item.name}`}
              className="w-20 h-20 object-cover rounded-lg border border-navy/10"
            />
            {editable && (
              <button
                onClick={() => removePhoto(p.id)}
                className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-coral text-white text-[10px] grid place-items-center opacity-0 group-hover:opacity-100"
                title="Delete photo"
              >
                ×
              </button>
            )}
          </div>
        ))}
        {editable && (
          <>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void pickPhoto(f);
              }}
            />
            <button
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
              className="w-20 h-20 rounded-lg border-2 border-dashed border-teal/40 text-teal grid place-items-center hover:bg-teal-soft/50 transition-colors disabled:opacity-50"
              title="Add photo"
            >
              {uploading ? <Loader2 size={18} className="animate-spin" /> : <Camera size={18} />}
            </button>
          </>
        )}
      </div>

      {itemError && <p className="text-xs text-coral mt-2">{itemError}</p>}
    </div>
  );
}

// ── Add-item form inside a room ──────────────────────────────────
function AddItemForm({ roomId, onAdded }: { roomId: string; onAdded: (item: ChecklistItem) => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [condition, setCondition] = useState<ItemCondition>("good");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError("Please enter an item name");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ item: ChecklistItem }>(`/rooms/${roomId}/items`, {
        method: "POST",
        body: { name: name.trim(), condition, note: note.trim() || undefined },
      });
      onAdded(res.item);
      setName("");
      setNote("");
      setOpen(false);
    } catch (err) {
      setError(errMsg(err, "Could not add item"));
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-teal hover:underline"
      >
        <Plus size={15} /> Add item
      </button>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="mt-2 rounded-xl border border-teal/30 bg-teal-soft/30 p-3 space-y-2">
      {error && <p className="text-xs text-coral bg-coral-soft rounded px-2 py-1">{error}</p>}
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Item name" className={input} autoFocus />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <select value={condition} onChange={(e) => setCondition(e.target.value as ItemCondition)} className={input}>
          {CONDITION_OPTIONS.map((c) => (
            <option key={c.value} value={c.value}>{c.label}</option>
          ))}
        </select>
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional)" className={input} />
      </div>
      <div className="flex gap-2">
        <button type="submit" disabled={busy || !name.trim()} className="rounded-lg bg-teal text-white text-sm font-semibold px-4 py-1.5 disabled:opacity-50">
          {busy ? "Adding…" : "Add"}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="text-sm text-navy-soft px-3 py-1.5">
          Cancel
        </button>
      </div>
    </form>
  );
}

// ── Main page ────────────────────────────────────────────────────
export default function Checklist() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<ChecklistResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [newRoom, setNewRoom] = useState("");
  const [addingRoom, setAddingRoom] = useState(false);

  useUnsavedWarning(dirty);

  const load = () =>
    api<ChecklistResponse>(`/tenancies/${id}/checklist`)
      .then(setData)
      .catch((e) => setError(errMsg(e, "Failed to load checklist")));

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const updateItemInState = (roomId: string, itemId: string, patch: Partial<ChecklistItem>) =>
    setData((d) =>
      d
        ? {
            ...d,
            rooms: d.rooms.map((r) =>
              r.id === roomId
                ? { ...r, items: r.items.map((i) => (i.id === itemId ? { ...i, ...patch } : i)) }
                : r,
            ),
          }
        : d,
    );

  const removeItemFromState = (roomId: string, itemId: string) =>
    setData((d) =>
      d
        ? {
            ...d,
            rooms: d.rooms.map((r) =>
              r.id === roomId ? { ...r, items: r.items.filter((i) => i.id !== itemId) } : r,
            ),
          }
        : d,
    );

  const renameRoom = async (room: ChecklistRoom, name: string) => {
    if (!name.trim() || name === room.name) return;
    try {
      await api(`/rooms/${room.id}`, { method: "PATCH", body: { name: name.trim() } });
      setData((d) =>
        d ? { ...d, rooms: d.rooms.map((r) => (r.id === room.id ? { ...r, name: name.trim() } : r)) } : d,
      );
    } catch (e) {
      setNotice(errMsg(e, "Could not rename room"));
    }
  };

  const deleteRoom = async (room: ChecklistRoom) => {
    if (!window.confirm(`Delete "${room.name}" and everything in it?`)) return;
    try {
      await api(`/rooms/${room.id}`, { method: "DELETE" });
      setData((d) => (d ? { ...d, rooms: d.rooms.filter((r) => r.id !== room.id) } : d));
    } catch (e) {
      setNotice(errMsg(e, "Could not delete room"));
    }
  };

  const addRoom = async (e: FormEvent) => {
    e.preventDefault();
    if (!newRoom.trim()) {
      setNotice("Please enter a room name");
      return;
    }
    setAddingRoom(true);
    try {
      const res = await api<{ room: ChecklistRoom }>(`/tenancies/${id}/rooms`, {
        method: "POST",
        body: { name: newRoom.trim() },
      });
      setData((d) => (d ? { ...d, rooms: [...d.rooms, { ...res.room, items: [] }] } : d));
      setNewRoom("");
    } catch (err) {
      setNotice(errMsg(err, "Could not add room"));
    } finally {
      setAddingRoom(false);
    }
  };

  const appendItem = (roomId: string, item: ChecklistItem) =>
    setData((d) =>
      d
        ? {
            ...d,
            rooms: d.rooms.map((r) =>
              r.id === roomId ? { ...r, items: [...r.items, { ...item, photos: item.photos ?? [] }] } : r,
            ),
          }
        : d,
    );

  const submit = async () => {
    if (!window.confirm("Submit this checklist for the owner's review? You can still fix disputes afterwards.")) return;
    setSubmitting(true);
    setNotice(null);
    try {
      await api(`/tenancies/${id}/submit-checklist`, { method: "POST" });
      setDirty(false);
      await load();
      setNotice("Submitted — the owner has been notified. Status: Awaiting review.");
    } catch (e) {
      setNotice(errMsg(e, "Could not submit"));
    } finally {
      setSubmitting(false);
    }
  };

  if (error) {
    return (
      <InnerPageShell title="Error" subtitle="Could not load checklist.">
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
        <LoadingSkeleton className="h-64" />
      </InnerPageShell>
    );
  }

  const { editable, rooms, tenancy, role } = data;
  const totalItems = rooms.reduce((sum, r) => sum + r.items.length, 0);
  const totalPhotos = rooms.reduce((sum, r) => sum + r.items.reduce((s, i) => s + i.photos.filter((p) => p.phase === "move_in").length, 0), 0);
  const progressPercent = totalItems > 0 ? Math.round((totalPhotos / Math.max(totalItems, 1)) * 100) : 0;

  return (
    <InnerPageShell
      title="Move-in checklist"
      subtitle={`${tenancy.propertyLabel} · you are the ${role}`}
      actions={<StatusBadge status={tenancy.status} />}
      hasUnsavedChanges={dirty}
    >
      <div className="max-w-4xl space-y-6">
        {/* Progress overview */}
        <Card className="p-6">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="font-display font-semibold text-navy">Progress</h3>
              <p className="text-sm text-navy-soft mt-1">
                {totalPhotos} photos across {totalItems} items in {rooms.length} rooms
              </p>
            </div>
            <div className="text-right">
              <p className="font-display font-bold text-2xl text-teal">{progressPercent}%</p>
              <p className="text-xs text-navy-soft">complete</p>
            </div>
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

        {!editable && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-sm text-navy-soft bg-white border border-navy/10 rounded-xl px-4 py-3"
          >
            {tenancy.status === "awaiting_owner_review"
              ? "Submitted — awaiting the owner's review. Silence is never acceptance; nothing changes until they respond."
              : "This checklist is locked and read-only."}
          </motion.div>
        )}
        {editable && (
          <p className="text-sm text-navy-soft">
            Photograph each item as it is <em>today</em>. Add rooms and items, then submit for review.
          </p>
        )}
        <AnimatePresence>
          {notice && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="text-sm text-teal bg-teal-soft border border-teal/20 rounded-xl px-4 py-3"
            >
              {notice}
            </motion.div>
          )}
        </AnimatePresence>

        <div className="space-y-6">
        {rooms.map((room, roomIdx) => (
          <motion.section
            key={room.id}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: roomIdx * 0.05 }}
          >
            <Card className="p-6">
            <div className="flex items-center gap-2 mb-4">
              {editable ? (
                <input
                  key={room.id + room.name}
                  defaultValue={room.name}
                  onBlur={(e) => renameRoom(room, e.target.value)}
                  className="font-display font-semibold text-lg text-navy bg-transparent border-b border-transparent hover:border-navy/20 focus:border-teal focus:outline-none flex-1"
                />
              ) : (
                <h2 className="font-display font-semibold text-lg text-navy flex-1">{room.name}</h2>
              )}
              <span className="text-xs text-navy-soft bg-navy/5 rounded-full px-2 py-1">
                {room.items.length} items
              </span>
              {editable && (
                <button onClick={() => deleteRoom(room)} className="p-1.5 text-coral/70 hover:text-coral" title="Delete room">
                  <Trash2 size={16} />
                </button>
              )}
            </div>

            <div className="space-y-3">
              {room.items.map((item) => (
                <ItemCard
                  key={item.id}
                  item={item}
                  editable={editable}
                  setDirty={setDirty}
                  onPatch={(itemId, patch) => {
                    const ownerRoom = rooms.find((r) => r.id === room.id);
                    if (ownerRoom) updateItemInState(room.id, itemId, patch);
                  }}
                  onDelete={(itemId) => removeItemFromState(room.id, itemId)}
                  onPhotoUploaded={(itemId, photo) =>
                    setData((d) =>
                      d
                        ? {
                            ...d,
                            rooms: d.rooms.map((r) =>
                              r.id === room.id
                                ? {
                                    ...r,
                                    items: r.items.map((i) =>
                                      i.id === itemId ? { ...i, photos: [...i.photos, photo] } : i,
                                    ),
                                  }
                                : r,
                            ),
                          }
                        : d,
                    )
                  }
                  onPhotoDeleted={(itemId, photoId) =>
                    setData((d) =>
                      d
                        ? {
                            ...d,
                            rooms: d.rooms.map((r) =>
                              r.id === room.id
                                ? {
                                    ...r,
                                    items: r.items.map((i) =>
                                      i.id === itemId
                                        ? { ...i, photos: i.photos.filter((p) => p.id !== photoId) }
                                        : i,
                                    ),
                                  }
                                : r,
                            ),
                          }
                        : d,
                    )
                  }
                />
              ))}
            </div>

            {editable && <AddItemForm roomId={room.id} onAdded={(item) => appendItem(room.id, item)} />}
            </Card>
          </motion.section>
        ))}

        {editable && (
          <form onSubmit={addRoom} noValidate className="flex gap-2">
            <input
              value={newRoom}
              onChange={(e) => setNewRoom(e.target.value)}
              placeholder="Add a room (e.g. Bedroom, Kitchen)"
              className="flex-1 rounded-xl border border-navy/15 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal focus:border-teal transition-all"
            />
            <Button type="submit" disabled={addingRoom || !newRoom.trim()}>
              <Plus size={15} className="inline mr-1" /> Room
            </Button>
          </form>
        )}

        {rooms.length === 0 && (
          <Card className="p-12 text-center">
            <div className="w-16 h-16 rounded-full bg-teal-soft grid place-items-center mx-auto mb-4">
              <Camera size={32} className="text-teal" />
            </div>
            <p className="font-display font-semibold text-navy mb-2">No rooms yet</p>
            <p className="text-sm text-navy-soft">Add your first room above to start documenting the move-in condition.</p>
          </Card>
        )}
      </div>

      {editable && (
        <div className="mt-8">
          <Button
            onClick={submit}
            disabled={submitting || rooms.length === 0}
            loading={submitting}
            size="lg"
            className="w-full"
          >
            <Send size={16} className="inline mr-2" />
            {submitting ? "Submitting…" : "Submit for owner review"}
          </Button>
        </div>
      )}
      </div>
    </InnerPageShell>
  );
}
