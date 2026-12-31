import { useEffect, useState, type FormEvent } from "react";
import { useParams } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import InnerPageShell from "../components/ui/InnerPageShell";
import Card from "../components/ui/Card";
import Button from "../components/ui/Button";
import StatusBadge from "../components/ui/StatusBadge";
import LoadingSkeleton from "../components/ui/LoadingSkeleton";
import ItemMediaManager from "../components/ItemMediaManager";
import NoAccess from "./NoAccess";
import { api, ApiClientError } from "../lib/api";
import {
  CONDITION_OPTIONS,
  type ChecklistResponse,
  type ChecklistRoom,
  type ChecklistItem,
  type ChecklistPhoto,
} from "../lib/types";
import type { ItemCondition, ItemComment } from "@rentproof/shared";
import { Camera, Plus, Trash2, Send, CheckCircle2, AlertCircle, MessageSquarePlus, Loader2 } from "lucide-react";

const input =
  "w-full rounded-xl border border-navy/15 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal bg-white";

function errMsg(e: unknown, fallback: string) {
  return e instanceof ApiClientError ? e.message : fallback;
}

// ── One item card ────────────────────────────────────────────────
function ItemCard({
  item,
  editable,
  onPatch,
  onDelete,
  onPhotoUploaded,
  onPhotoDeleted,
  onCommentAdded,
  setDirty,
}: {
  item: ChecklistItem;
  editable: boolean;
  onPatch: (itemId: string, patch: Partial<ChecklistItem>) => void;
  onDelete: (itemId: string) => void;
  onPhotoUploaded: (itemId: string, photo: ChecklistPhoto) => void;
  onPhotoDeleted: (itemId: string, photoId: string) => void;
  onCommentAdded: (itemId: string, comment: ItemComment) => void;
  setDirty: (d: boolean) => void;
}) {
  const [name, setName] = useState(item.name);
  const [note, setNote] = useState(item.note ?? "");
  const [commentOpen, setCommentOpen] = useState(false);
  const [commentText, setCommentText] = useState("");
  const [commentBusy, setCommentBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [itemError, setItemError] = useState<string | null>(null);

  const flashSaved = (msg: string) => {
    setSavedNotice(msg);
    setTimeout(() => setSavedNotice(null), 2200);
  };

  const saveName = async () => {
    if (name.trim() === item.name || !name.trim()) {
      setName(item.name);
      return;
    }
    setSaving(true);
    setItemError(null);
    try {
      await api(`/items/${item.id}`, { method: "PATCH", body: { name: name.trim() } });
      onPatch(item.id, { name: name.trim() });
      flashSaved("Saved item name.");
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
    setItemError(null);
    try {
      await api(`/items/${item.id}`, { method: "PATCH", body: { note: note.trim() || "" } });
      onPatch(item.id, { note: note.trim() || undefined });
      setDirty(false);
      flashSaved("Saved note.");
    } catch (e) {
      setItemError(errMsg(e, "Could not save note"));
    } finally {
      setSaving(false);
    }
  };

  const setCondition = async (condition: ItemCondition) => {
    setItemError(null);
    try {
      await api(`/items/${item.id}`, { method: "PATCH", body: { condition } });
      onPatch(item.id, { condition });
      flashSaved("Updated condition.");
    } catch (e) {
      setItemError(errMsg(e, "Could not save condition"));
    }
  };

  const removeItem = async () => {
    if (!window.confirm(`Delete "${item.name}" and its media?`)) return;
    setItemError(null);
    try {
      await api(`/items/${item.id}`, { method: "DELETE" });
      onDelete(item.id);
    } catch (e) {
      setItemError(errMsg(e, "Could not delete item"));
    }
  };

  const moveInMedia = item.photos.filter((p) => p.phase === "move_in");
  const comments = item.comments ?? [];

  const sendComment = async () => {
    if (!commentText.trim()) return;
    setCommentBusy(true);
    setItemError(null);
    try {
      const res = await api<{ comment: ItemComment }>(`/items/${item.id}/comments`, {
        method: "POST",
        body: { text: commentText.trim(), phase: "move_in" },
      });
      onCommentAdded(item.id, res.comment);
      setCommentText("");
      setCommentOpen(false);
      flashSaved("Comment added.");
    } catch (e) {
      setItemError(errMsg(e, "Could not add comment"));
    } finally {
      setCommentBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-navy/10 bg-bg/50 p-4">
      {item.latestOwnerResponse?.status === "disputed" && (
        <div className="mb-3 rounded-lg bg-coral-soft border border-coral/25 px-3 py-2 text-xs text-navy">
          <span className="font-bold text-coral uppercase">Disputed by owner: </span>
          {item.latestOwnerResponse.note}
          {item.latestOwnerResponse.proposedCondition && (
            <span className="block mt-0.5 text-navy-soft">
              Suggested condition: <strong className="capitalize">{item.latestOwnerResponse.proposedCondition}</strong>
            </span>
          )}
        </div>
      )}

      <div className="flex items-start gap-2">
        <div className="flex-1 grid grid-cols-1 sm:grid-cols-[1fr_160px] gap-2">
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
            aria-label={`Condition for ${item.name}`}
          >
            {CONDITION_OPTIONS.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </div>
        {editable && (
          <button
            type="button"
            onClick={removeItem}
            className="inline-flex items-center gap-1 rounded-lg border border-coral/30 px-2.5 py-2 text-xs font-semibold text-coral hover:bg-coral-soft transition-colors"
            title="Delete item"
          >
            <Trash2 size={14} /> Delete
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
        onBlur={() => {
          if (editable && (note.trim() || "") !== (item.note ?? "")) {
            void saveNote();
          }
        }}
        placeholder="Condition note (e.g. small scuff near left corner) — optional"
        rows={2}
        className={`${input} mt-2 resize-none`}
      />
      <div className="flex items-center justify-between mt-1">
        {editable && note !== (item.note ?? "") ? (
          <button
            type="button"
            onClick={saveNote}
            disabled={saving}
            className="text-xs font-semibold text-teal hover:underline"
          >
            Save note
          </button>
        ) : (
          <span />
        )}
        {savedNotice && <span className="text-xs font-semibold text-teal">{savedNotice}</span>}
      </div>

      {/* Media manager: [Take photo] [Upload photo/video] [Update photo] [Delete] + preview/progress/retry */}
      <ItemMediaManager
        itemId={item.id}
        itemName={item.name}
        phase="move_in"
        photos={moveInMedia}
        editable={editable}
        onUploaded={(photo) => onPhotoUploaded(item.id, photo)}
        onDeleted={(photoId) => onPhotoDeleted(item.id, photoId)}
      />

      {/* Move-in comments thread + [Add comment] */}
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
              <p className="text-navy-soft mt-0.5">{c.text}</p>
            </div>
          ))}
        </div>
      )}

      {editable && (
        <div className="mt-2.5">
          {!commentOpen ? (
            <button
              type="button"
              onClick={() => setCommentOpen(true)}
              className="inline-flex items-center gap-1 rounded-lg border border-navy/20 bg-white text-navy text-xs font-semibold px-3 py-1.5 hover:border-teal hover:text-teal transition-colors"
            >
              <MessageSquarePlus size={13} /> Add comment
            </button>
          ) : (
            <div className="mt-2 space-y-2 rounded-xl border border-teal/30 bg-white p-3">
              <textarea
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                rows={2}
                placeholder="Add a comment or reply to the owner…"
                className="w-full rounded-lg border border-navy/15 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void sendComment()}
                  disabled={commentBusy || !commentText.trim()}
                  className="rounded-lg bg-navy text-white text-xs font-semibold px-3 py-1.5 disabled:opacity-50 inline-flex items-center gap-1"
                >
                  {commentBusy ? <Loader2 size={12} className="animate-spin" /> : <MessageSquarePlus size={12} />}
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
        </div>
      )}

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
        type="button"
        onClick={() => setOpen(true)}
        className="mt-3 inline-flex items-center gap-1.5 rounded-xl border border-teal/40 bg-teal-soft/40 px-3.5 py-2 text-xs font-semibold text-teal hover:bg-teal-soft transition-colors"
      >
        <Plus size={14} /> Add item
      </button>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="mt-3 rounded-xl border border-teal/30 bg-teal-soft/30 p-3.5 space-y-2.5">
      {error && <p className="text-xs text-coral bg-coral-soft rounded px-2 py-1">{error}</p>}
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Item name (e.g. Ceiling fan, Wardrobe)"
        className={input}
        autoFocus
      />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <select value={condition} onChange={(e) => setCondition(e.target.value as ItemCondition)} className={input}>
          {CONDITION_OPTIONS.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Condition note (optional)" className={input} />
      </div>
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={busy || !name.trim()}
          className="rounded-lg bg-teal text-white text-xs font-semibold px-4 py-2 disabled:opacity-50"
        >
          {busy ? "Adding…" : "Add item"}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="text-xs font-semibold text-navy-soft px-3 py-2">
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
  const [error, setError] = useState<{ status?: number; message: string } | null>(null);
  const [notice, setNotice] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [newRoom, setNewRoom] = useState("");
  const [addingRoom, setAddingRoom] = useState(false);

  const load = () =>
    api<ChecklistResponse>(`/tenancies/${id}/checklist`)
      .then(setData)
      .catch((e) =>
        setError({
          status: e instanceof ApiClientError ? e.status : undefined,
          message: errMsg(e, "Failed to load checklist"),
        }),
      );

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
      setNotice({ kind: "success", text: `Renamed room to "${name.trim()}".` });
    } catch (e) {
      setNotice({ kind: "error", text: errMsg(e, "Could not rename room") });
    }
  };

  const deleteRoom = async (room: ChecklistRoom) => {
    if (!window.confirm(`Delete "${room.name}" and everything in it?`)) return;
    try {
      await api(`/rooms/${room.id}`, { method: "DELETE" });
      setData((d) => (d ? { ...d, rooms: d.rooms.filter((r) => r.id !== room.id) } : d));
      setNotice({ kind: "success", text: `Deleted room "${room.name}".` });
    } catch (e) {
      setNotice({ kind: "error", text: errMsg(e, "Could not delete room") });
    }
  };

  const addRoom = async (e: FormEvent) => {
    e.preventDefault();
    if (!newRoom.trim()) {
      setNotice({ kind: "error", text: "Please enter a room name" });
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
      setNotice({ kind: "success", text: `Added room "${res.room.name}".` });
    } catch (err) {
      setNotice({ kind: "error", text: errMsg(err, "Could not add room") });
    } finally {
      setAddingRoom(false);
    }
  };

  const appendItem = (roomId: string, item: ChecklistItem) => {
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
    setNotice({ kind: "success", text: `Added item "${item.name}".` });
  };

  const submit = async () => {
    setSubmitting(true);
    setNotice(null);
    try {
      await api(`/tenancies/${id}/submit-checklist`, { method: "POST" });
      setDirty(false);
      await load();
      setNotice({
        kind: "success",
        text: "Move-in checklist submitted! Waiting for the owner to review each item.",
      });
    } catch (e) {
      setNotice({ kind: "error", text: errMsg(e, "Could not submit move-in checklist") });
    } finally {
      setSubmitting(false);
    }
  };

  if (error?.status === 403) return <NoAccess />;

  if (error) {
    return (
      <InnerPageShell title="Error" subtitle="Could not load checklist.">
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
        <LoadingSkeleton className="h-64" />
      </InnerPageShell>
    );
  }

  const { editable, rooms, tenancy, role } = data;
  const allItems = rooms.flatMap((r) => r.items);
  const totalItems = allItems.length;
  const itemsWithMedia = allItems.filter((i) => i.photos.some((p) => p.phase === "move_in")).length;
  const totalMedia = allItems.reduce((s, i) => s + i.photos.filter((p) => p.phase === "move_in").length, 0);
  const progressPercent = totalItems > 0 ? Math.min(100, Math.round((itemsWithMedia / totalItems) * 100)) : 0;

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
              <h3 className="font-display font-semibold text-navy">Checklist coverage</h3>
              <p className="text-sm text-navy-soft mt-1">
                {totalMedia} photo/video file(s) across {totalItems} item(s) in {rooms.length} room(s)
              </p>
            </div>
            <div className="text-right">
              <p className="font-display font-bold text-2xl text-teal">{progressPercent}%</p>
              <p className="text-xs text-navy-soft">items with media</p>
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
              ? "Submitted — awaiting the owner's review. Silence is never acceptance; nothing locks until the owner accepts every item."
              : role === "owner" && ["move_in_open", "move_in_disputed"].includes(tenancy.status)
                ? "Read-only — the tenant builds and submits the move-in checklist."
                : "This move-in record is locked and read-only."}
          </motion.div>
        )}

        {editable && (
          <p className="text-sm text-navy-soft">
            Document every room and item with photos or short videos (up to 30s), condition, and notes, then click{" "}
            <strong>Submit move-in</strong>. Do not include ID or bank details.
          </p>
        )}

        <AnimatePresence>
          {notice && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className={`text-sm rounded-xl px-4 py-3 flex items-center gap-2 border ${
                notice.kind === "success"
                  ? "text-teal bg-teal-soft border-teal/20"
                  : "text-coral bg-coral-soft border-coral/20"
              }`}
            >
              {notice.kind === "success" ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
              <span>{notice.text}</span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Add room form */}
        {editable && (
          <form onSubmit={addRoom} noValidate className="flex flex-col sm:flex-row gap-2">
            <input
              value={newRoom}
              onChange={(e) => setNewRoom(e.target.value)}
              placeholder="Room name (e.g. Bedroom, Kitchen, Bathroom)"
              className="flex-1 rounded-xl border border-navy/15 bg-white px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal focus:border-teal transition-all"
            />
            <Button type="submit" disabled={addingRoom || !newRoom.trim()} loading={addingRoom}>
              <span className="inline-flex items-center gap-1.5">
                <Plus size={15} /> Add room
              </span>
            </Button>
          </form>
        )}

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
                  <span className="text-xs text-navy-soft bg-navy/5 rounded-full px-2.5 py-1">
                    {room.items.length} item(s)
                  </span>
                  {editable && (
                    <button
                      type="button"
                      onClick={() => deleteRoom(room)}
                      className="inline-flex items-center gap-1 rounded-lg border border-coral/25 px-2.5 py-1 text-xs font-semibold text-coral hover:bg-coral-soft"
                      title="Delete room"
                    >
                      <Trash2 size={13} /> Delete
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
                      onPatch={(itemId, patch) => updateItemInState(room.id, itemId, patch)}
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
                      onCommentAdded={(itemId, comment) =>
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
                                            ? { ...i, comments: [...(i.comments ?? []), comment] }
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

          {rooms.length === 0 && (
            <Card className="p-12 text-center">
              <div className="w-16 h-16 rounded-full bg-teal-soft grid place-items-center mx-auto mb-4">
                <Camera size={32} className="text-teal" />
              </div>
              <p className="font-display font-semibold text-navy mb-2">No rooms yet</p>
              <p className="text-sm text-navy-soft">
                {editable
                  ? "Add your first room above to start documenting the move-in condition."
                  : "The tenant hasn't added any rooms yet."}
              </p>
            </Card>
          )}
        </div>

        {editable && (
          <div className="pt-2">
            <Button
              onClick={submit}
              disabled={submitting || totalItems === 0}
              loading={submitting}
              size="lg"
              className="w-full"
            >
              <span className="inline-flex items-center gap-2">
                <Send size={16} />
                {submitting
                  ? tenancy.status === "move_in_disputed"
                    ? "Resubmitting…"
                    : "Submitting…"
                  : tenancy.status === "move_in_disputed"
                    ? "Resubmit"
                    : "Submit move-in"}
              </span>
            </Button>
          </div>
        )}
      </div>
    </InnerPageShell>
  );
}
