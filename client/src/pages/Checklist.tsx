import { useEffect, useRef, useState, type FormEvent } from "react";
import { useParams } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import InnerPageShell from "../components/ui/InnerPageShell";
import Card from "../components/ui/Card";
import Button from "../components/ui/Button";
import StatusBadge from "../components/ui/StatusBadge";
import LoadingSkeleton from "../components/ui/LoadingSkeleton";
import ItemMediaManager from "../components/ItemMediaManager";
import NoAccess from "./NoAccess";
import { api, uploadFileWithProgress, ApiClientError } from "../lib/api";
import { prepareMediaForUpload } from "../lib/media";
import {
  CONDITION_OPTIONS,
  type ChecklistResponse,
  type ChecklistRoom,
  type ChecklistItem,
  type ChecklistPhoto,
} from "../lib/types";
import type { ItemCondition, ItemComment } from "@rentproof/shared";
import {
  Camera,
  Upload,
  Plus,
  Trash2,
  Send,
  CheckCircle2,
  AlertCircle,
  MessageSquarePlus,
  Loader2,
  Video,
  X,
  Home as HomeIcon,
  Layers,
} from "lucide-react";

const inputCls =
  "w-full rounded-xl border border-navy/15 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal focus:border-teal bg-white transition-all";

const COMMON_ROOM_PRESETS = ["Living Room", "Bedroom", "Kitchen", "Bathroom", "Balcony", "Dining Area"];

function errMsg(e: unknown, fallback: string) {
  return e instanceof ApiClientError ? e.message : fallback;
}

/** Smart area/item presets tailored to the selected room's name */
function getRoomAreaPresets(roomName: string): string[] {
  const lower = roomName.toLowerCase();
  if (lower.includes("bath") || lower.includes("wash") || lower.includes("toilet")) {
    return [
      "Bathroom overview",
      "Wall & floor tiles",
      "Washbasin & mirror",
      "Shower & taps",
      "Toilet & flush",
      "Geyser / exhaust fan",
      "Door & latch",
    ];
  }
  if (lower.includes("kitchen")) {
    return [
      "Kitchen overview",
      "Countertop & sink",
      "Cabinets & drawers",
      "Wall & floor tiles",
      "Chimney / exhaust",
      "Stove / utility area",
      "Windows & switches",
    ];
  }
  if (lower.includes("bed")) {
    return [
      "Room overview",
      "Walls & paint",
      "Flooring",
      "Window & curtains",
      "Wardrobe / cupboard",
      "Bed & mattress",
      "Ceiling fan / AC",
      "Door & lock",
    ];
  }
  if (lower.includes("balcon") || lower.includes("terrace")) {
    return ["Balcony overview", "Railing & grill", "Flooring & drain", "Sliding door / glass", "Walls & ceiling"];
  }
  return [
    "Room overview",
    "Walls & paint",
    "Flooring",
    "Windows & curtains",
    "Main door & lock",
    "Ceiling fan & lights",
    "Switchboards & sockets",
  ];
}

interface StagedMediaFile {
  id: string;
  file: File;
  previewUrl: string;
  isVideo: boolean;
}

function makeStagedFiles(files: File[]): StagedMediaFile[] {
  return files.map((file) => ({
    id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    file,
    previewUrl: URL.createObjectURL(file),
    isVideo: file.type.startsWith("video/") || /\.(mp4|mov)$/i.test(file.name),
  }));
}

// ── Reusable Live Camera Modal for staged capture ────────────────
function StagedCameraModal({
  open,
  title,
  onClose,
  onCapture,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  onCapture: (file: File) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fallbackInputRef = useRef<HTMLInputElement>(null);
  const [camError, setCamError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setCamError(null);

    if (!navigator.mediaDevices?.getUserMedia) {
      setCamError("Live camera preview is unavailable on this browser. Use the device camera picker below.");
      return;
    }

    navigator.mediaDevices
      .getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1600 } },
        audio: false,
      })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      })
      .catch(() => {
        if (!cancelled) {
          setCamError("Camera permission was blocked or unavailable. Use the device file/camera picker below.");
        }
      });

    return () => {
      cancelled = true;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [open]);

  const snapPhoto = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88));
    if (!blob) return;
    const file = new File([blob], `capture-${Date.now()}.jpg`, { type: "image/jpeg" });
    onCapture(file);
    onClose();
  };

  return (
    <>
      <input
        ref={fallbackInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) {
            onCapture(f);
            onClose();
          }
          e.target.value = "";
        }}
      />
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-navy/85 z-50 flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ scale: 0.96, y: 12 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.96, y: 12 }}
              className="bg-white rounded-2xl max-w-xl w-full p-5 shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-display font-semibold text-navy">{title}</h3>
                <button type="button" onClick={onClose} className="text-navy-soft hover:text-navy">
                  <X size={20} />
                </button>
              </div>

              {camError ? (
                <div className="rounded-xl bg-coral-soft border border-coral/25 p-4 text-sm text-navy space-y-3">
                  <p className="text-coral font-medium">{camError}</p>
                  <Button size="sm" onClick={() => fallbackInputRef.current?.click()}>
                    Open device camera / picker
                  </Button>
                </div>
              ) : (
                <div className="relative rounded-xl overflow-hidden bg-navy aspect-4/3">
                  <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
                </div>
              )}

              <div className="flex justify-end gap-2">
                <Button variant="secondary" onClick={onClose}>
                  Cancel
                </Button>
                {!camError && (
                  <Button onClick={() => void snapPhoto()}>
                    <span className="inline-flex items-center gap-1.5">
                      <Camera size={15} /> Capture photo
                    </span>
                  </Button>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

// ── Inline Composer: Add Item + Upload Photos/Videos in One Step ─
function RoomEvidenceComposer({
  room,
  open,
  autoTriggerPicker,
  autoTriggerCamera,
  onClearTriggers,
  onClose,
  onItemCreatedWithMedia,
}: {
  room: ChecklistRoom;
  open: boolean;
  autoTriggerPicker: boolean;
  autoTriggerCamera: boolean;
  onClearTriggers: () => void;
  onClose: () => void;
  onItemCreatedWithMedia: (item: ChecklistItem) => void;
}) {
  const [name, setName] = useState("");
  const [condition, setCondition] = useState<ItemCondition>("good");
  const [note, setNote] = useState("");
  const [staged, setStaged] = useState<StagedMediaFile[]>([]);
  const [dragging, setDragging] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [uploadPct, setUploadPct] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const filePickerRef = useRef<HTMLInputElement>(null);
  const stagedRef = useRef<StagedMediaFile[]>([]);
  stagedRef.current = staged;

  useEffect(() => {
    return () => {
      stagedRef.current.forEach((s) => URL.revokeObjectURL(s.previewUrl));
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    if (autoTriggerPicker) {
      onClearTriggers();
      setTimeout(() => filePickerRef.current?.click(), 60);
    } else if (autoTriggerCamera) {
      onClearTriggers();
      setCameraOpen(true);
    }
  }, [open, autoTriggerPicker, autoTriggerCamera, onClearTriggers]);

  const addFiles = (files: File[]) => {
    if (files.length === 0) return;
    setError(null);
    setStaged((prev) => [...prev, ...makeStagedFiles(files)]);
  };

  const removeStaged = (id: string) => {
    setStaged((prev) => {
      const target = prev.find((f) => f.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((f) => f.id !== id);
    });
  };

  const existingNamesLower = new Set(room.items.map((i) => i.name.toLowerCase()));
  const areaPresets = getRoomAreaPresets(room.name).filter((p) => !existingNamesLower.has(p.toLowerCase()));

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const effectiveName =
      name.trim() || (staged.length > 0 ? `${room.name} — General view` : "");
    if (!effectiveName) {
      setError("Select or type an item/area name, or attach a photo/video first.");
      return;
    }

    setBusy(true);
    setError(null);
    setUploadPct(0);

    try {
      setUploadStatus("Saving item details…");
      const created = await api<{ item: ChecklistItem }>(`/rooms/${room.id}/items`, {
        method: "POST",
        body: {
          name: effectiveName,
          condition,
          note: note.trim() || undefined,
        },
      });

      const uploadedPhotos: ChecklistPhoto[] = [];
      const failedFiles: StagedMediaFile[] = [];

      for (let idx = 0; idx < staged.length; idx++) {
        const entry = staged[idx];
        setUploadStatus(`Uploading file ${idx + 1} of ${staged.length} (${entry.file.name})…`);
        setUploadPct(Math.round((idx / staged.length) * 100));
        try {
          const prepared = await prepareMediaForUpload(entry.file);
          const upRes = await uploadFileWithProgress<{ photo: ChecklistPhoto }>(
            `/items/${created.item.id}/photos?phase=move_in`,
            prepared.blob,
            {
              fileName: prepared.fileName,
              onProgress: (pct) => {
                const overall = Math.round(((idx + pct / 100) / staged.length) * 100);
                setUploadPct(overall);
              },
            },
          );
          uploadedPhotos.push(upRes.photo);
          URL.revokeObjectURL(entry.previewUrl);
        } catch (upErr) {
          failedFiles.push(entry);
          setError(
            `${errMsg(upErr, `Failed uploading ${entry.file.name}`)} — item was saved; you can retry directly on the item card below.`,
          );
        }
      }

      onItemCreatedWithMedia({
        ...created.item,
        photos: [...(created.item.photos ?? []), ...uploadedPhotos],
      });

      failedFiles.forEach((f) => URL.revokeObjectURL(f.previewUrl));
      setStaged([]);
      setName("");
      setNote("");
      setCondition("good");
      setUploadStatus(null);
      setUploadPct(0);
      if (failedFiles.length === 0 && room.items.length > 0) {
        onClose();
      }
    } catch (err) {
      setError(errMsg(err, "Could not add item"));
      setUploadStatus(null);
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <div className="pt-2 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onClose}
          className="hidden"
          aria-hidden="true"
        />
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="rounded-2xl border border-teal/30 bg-gradient-to-b from-teal-soft/35 to-white p-4 sm:p-5 space-y-4 shadow-2xs"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-display font-semibold text-sm sm:text-base text-navy">
            Add item &amp; upload photos / videos for <span className="text-teal">{room.name}</span>
          </h3>
          <p className="text-xs text-navy-soft mt-0.5">
            Pick an area below (or type your own), choose its condition, and upload photos or short 30s videos right here.
          </p>
        </div>
        {room.items.length > 0 && (
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-navy-soft hover:text-navy hover:bg-navy/5 transition-colors"
            title="Close form"
          >
            <X size={16} />
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-xl bg-coral-soft border border-coral/25 px-3.5 py-2.5 text-xs text-coral flex items-start gap-2">
          <AlertCircle size={14} className="shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Step 1: Quick area chips + Item name */}
      <div className="space-y-2">
        <label className="block text-xs font-semibold text-navy">
          1. What part of <span className="capitalize">{room.name}</span> are you documenting?
        </label>
        {areaPresets.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {areaPresets.map((preset) => {
              const active = name.trim().toLowerCase() === preset.toLowerCase();
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setName(preset)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold border transition-all ${
                    active
                      ? "bg-teal text-white border-teal shadow-2xs"
                      : "bg-white text-navy-soft border-navy/15 hover:border-teal hover:text-teal"
                  }`}
                >
                  + {preset}
                </button>
              );
            })}
          </div>
        )}
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={`Item or area name (e.g. ${room.name} overview, Walls, Wardrobe)`}
          className={inputCls}
        />
      </div>

      {/* Step 2: Condition pills & Note */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-semibold text-navy mb-1.5">2. Move-in condition</label>
          <div className="flex flex-wrap gap-1.5">
            {CONDITION_OPTIONS.map((c) => {
              const active = condition === c.value;
              return (
                <button
                  key={c.value}
                  type="button"
                  onClick={() => setCondition(c.value)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-semibold border transition-all ${
                    active
                      ? "bg-navy text-white border-navy shadow-2xs"
                      : "bg-white text-navy-soft border-navy/15 hover:border-navy/40"
                  }`}
                >
                  {c.label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-navy mb-1.5">
            Condition note <span className="font-normal text-navy-soft/70">(optional)</span>
          </label>
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="e.g. Clean paint, minor scuff near switchboard"
            className={inputCls}
          />
        </div>
      </div>

      {/* Step 3: Photos & Videos Upload Dropzone + Take Photo */}
      <div className="space-y-2.5">
        <label className="block text-xs font-semibold text-navy">
          3. Upload photos or videos of this room / item
        </label>

        <input
          ref={filePickerRef}
          type="file"
          multiple
          accept=".jpg,.jpeg,.png,.webp,.mp4,.mov,image/jpeg,image/png,image/webp,video/mp4,video/quicktime"
          className="hidden"
          onChange={(e) => {
            addFiles(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            addFiles(Array.from(e.dataTransfer.files ?? []));
          }}
          className={`rounded-2xl border-2 border-dashed p-4 sm:p-5 text-center transition-all ${
            dragging
              ? "border-teal bg-teal-soft/60"
              : "border-teal/40 bg-white hover:border-teal"
          }`}
        >
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="flex items-center gap-3 text-left">
              <div className="w-10 h-10 rounded-xl bg-teal-soft text-teal grid place-items-center shrink-0">
                <Upload size={19} />
              </div>
              <div>
                <p className="text-xs sm:text-sm font-semibold text-navy">
                  Select or drag &amp; drop room photos and videos
                </p>
                <p className="text-[11px] text-navy-soft/75 mt-0.5">
                  JPG, PNG, WebP up to 10 MB · MP4, MOV up to 30 seconds &amp; 50 MB
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0 w-full sm:w-auto justify-center sm:justify-end">
              <button
                type="button"
                onClick={() => filePickerRef.current?.click()}
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-xl bg-teal text-white text-xs font-semibold px-4 py-2.5 hover:bg-teal/90 shadow-xs disabled:opacity-50 transition-all"
              >
                <Upload size={14} /> Upload photo/video
              </button>
              <button
                type="button"
                onClick={() => setCameraOpen(true)}
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-xl border border-navy/20 bg-white text-navy text-xs font-semibold px-3.5 py-2.5 hover:border-teal hover:text-teal disabled:opacity-50 transition-all"
              >
                <Camera size={14} /> Take photo
              </button>
            </div>
          </div>

          {/* Staged media thumbnails */}
          {staged.length > 0 && (
            <div className="mt-4 pt-3.5 border-t border-navy/10 grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-left">
              {staged.map((s) => (
                <div
                  key={s.id}
                  className="relative rounded-xl border border-navy/15 bg-bg overflow-hidden group"
                >
                  <div className="aspect-4/3 bg-navy/5">
                    {s.isVideo ? (
                      <video src={s.previewUrl} className="w-full h-full object-cover" muted />
                    ) : (
                      <img src={s.previewUrl} alt={s.file.name} className="w-full h-full object-cover" />
                    )}
                  </div>
                  {s.isVideo && (
                    <span className="absolute top-1.5 left-1.5 rounded bg-navy/80 text-white text-[10px] font-semibold px-1.5 py-0.5 inline-flex items-center gap-1">
                      <Video size={10} /> Video
                    </span>
                  )}
                  {!busy && (
                    <button
                      type="button"
                      onClick={() => removeStaged(s.id)}
                      className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-navy/80 text-white grid place-items-center hover:bg-coral transition-colors"
                      title="Remove file"
                    >
                      <X size={12} />
                    </button>
                  )}
                  <p className="px-2 py-1 text-[10px] font-medium text-navy truncate">{s.file.name}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Live progress bar when saving & uploading */}
      {busy && uploadStatus && (
        <div className="rounded-xl bg-white border border-teal/30 p-3 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-semibold text-navy">
            <span className="inline-flex items-center gap-1.5">
              <Loader2 size={13} className="animate-spin text-teal" />
              {uploadStatus}
            </span>
            {staged.length > 0 && <span className="text-teal">{uploadPct}%</span>}
          </div>
          {staged.length > 0 && (
            <div className="h-2 rounded-full bg-navy/10 overflow-hidden">
              <div
                className="h-full bg-teal transition-all duration-150"
                style={{ width: `${Math.max(5, uploadPct)}%` }}
              />
            </div>
          )}
        </div>
      )}

      {/* Action footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="submit"
            disabled={busy || (!name.trim() && staged.length === 0)}
            className="inline-flex items-center gap-2 rounded-xl bg-navy text-white text-xs sm:text-sm font-semibold px-5 py-2.5 hover:bg-navy-soft disabled:opacity-50 shadow-xs transition-all"
          >
            {busy ? (
              <>
                <Loader2 size={15} className="animate-spin" /> Saving…
              </>
            ) : staged.length > 0 ? (
              <>
                <CheckCircle2 size={15} className="text-gold" />
                Save item &amp; upload {staged.length} {staged.length === 1 ? "file" : "files"}
              </>
            ) : (
              <>
                <Plus size={15} /> Add item
              </>
            )}
          </button>

          {room.items.length > 0 && !busy && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl px-3.5 py-2.5 text-xs font-semibold text-navy-soft hover:bg-navy/5 transition-colors"
            >
              Cancel
            </button>
          )}
        </div>

        {staged.length === 0 && (
          <span className="text-[11px] text-navy-soft/70">
            Tip: Pick photos/videos above to save and upload in one click.
          </span>
        )}
      </div>

      <StagedCameraModal
        open={cameraOpen}
        title={`Take photo — ${name.trim() || room.name}`}
        onClose={() => setCameraOpen(false)}
        onCapture={(file) => addFiles([file])}
      />
    </form>
  );
}

// ── Saved Item Card inside a Room ────────────────────────────────
function ItemCard({
  item,
  index,
  editable,
  onPatch,
  onDelete,
  onPhotoUploaded,
  onPhotoDeleted,
  onCommentAdded,
  setDirty,
}: {
  item: ChecklistItem;
  index: number;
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
    <div className="rounded-2xl border border-navy/10 bg-white p-4 sm:p-5 shadow-2xs space-y-3">
      {item.latestOwnerResponse?.status === "disputed" && (
        <div className="rounded-xl bg-coral-soft border border-coral/25 px-3.5 py-2.5 text-xs text-navy">
          <span className="font-bold text-coral uppercase">Disputed by owner: </span>
          {item.latestOwnerResponse.note}
          {item.latestOwnerResponse.proposedCondition && (
            <span className="block mt-0.5 text-navy-soft">
              Suggested condition:{" "}
              <strong className="capitalize">{item.latestOwnerResponse.proposedCondition}</strong>
            </span>
          )}
        </div>
      )}

      {/* Top row: index badge + item name + condition + media badge + delete */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
        <div className="flex items-center gap-2.5 flex-1 min-w-0">
          <span className="w-7 h-7 rounded-lg bg-navy/5 text-navy text-xs font-bold grid place-items-center shrink-0">
            {index + 1}
          </span>
          <input
            value={name}
            disabled={!editable || saving}
            onChange={(e) => setName(e.target.value)}
            onBlur={saveName}
            className={inputCls}
            placeholder="Item name (e.g. North wall, Fridge)"
          />
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <select
            value={item.condition}
            disabled={!editable}
            onChange={(e) => setCondition(e.target.value as ItemCondition)}
            className="rounded-xl border border-navy/15 px-3 py-2.5 text-xs font-semibold text-navy bg-bg focus:outline-none focus:ring-2 focus:ring-teal"
            aria-label={`Condition for ${item.name}`}
          >
            {CONDITION_OPTIONS.map((c) => (
              <option key={c.value} value={c.value}>
                Condition: {c.label}
              </option>
            ))}
          </select>

          <span
            className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
              moveInMedia.length > 0 ? "bg-teal-soft text-teal" : "bg-gold/15 text-navy"
            }`}
          >
            {moveInMedia.length} {moveInMedia.length === 1 ? "file" : "files"}
          </span>

          {editable && (
            <button
              type="button"
              onClick={removeItem}
              className="inline-flex items-center gap-1 rounded-xl border border-coral/25 px-2.5 py-2 text-xs font-semibold text-coral hover:bg-coral-soft transition-colors"
              title="Delete item"
            >
              <Trash2 size={14} /> <span className="hidden sm:inline">Delete</span>
            </button>
          )}
        </div>
      </div>

      {/* Note field */}
      <div>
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
          className={`${inputCls} resize-none`}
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
      </div>

      {/* Media manager: [Upload photo/video] [Take photo] [Update photo] [Delete] */}
      <ItemMediaManager
        itemId={item.id}
        itemName={item.name}
        phase="move_in"
        photos={moveInMedia}
        editable={editable}
        onUploaded={(photo) => onPhotoUploaded(item.id, photo)}
        onDeleted={(photoId) => onPhotoDeleted(item.id, photoId)}
      />

      {/* Comments thread */}
      {comments.length > 0 && (
        <div className="space-y-1.5 border-t border-navy/10 pt-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-navy-soft/70">Comments</p>
          {comments.map((c) => (
            <div key={c.id} className="rounded-xl bg-bg border border-navy/10 px-3 py-2 text-xs">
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
        <div className="pt-1">
          {!commentOpen ? (
            <button
              type="button"
              onClick={() => setCommentOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-navy/15 bg-bg/70 text-navy-soft text-xs font-semibold px-3 py-1.5 hover:border-teal hover:text-teal transition-colors"
            >
              <MessageSquarePlus size={13} /> Add comment
            </button>
          ) : (
            <div className="space-y-2 rounded-xl border border-teal/30 bg-bg/40 p-3">
              <textarea
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                rows={2}
                placeholder="Add a comment or reply to the owner…"
                className="w-full rounded-xl border border-navy/15 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void sendComment()}
                  disabled={commentBusy || !commentText.trim()}
                  className="rounded-xl bg-navy text-white text-xs font-semibold px-3.5 py-1.5 disabled:opacity-50 inline-flex items-center gap-1"
                >
                  {commentBusy ? <Loader2 size={12} className="animate-spin" /> : <MessageSquarePlus size={12} />}
                  Add comment
                </button>
                <button
                  type="button"
                  onClick={() => setCommentOpen(false)}
                  className="text-xs font-semibold text-navy-soft px-2.5 py-1.5"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {itemError && <p className="text-xs text-coral">{itemError}</p>}
    </div>
  );
}

// ── Main Move-In Checklist Page ──────────────────────────────────
export default function Checklist() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<ChecklistResponse | null>(null);
  const [error, setError] = useState<{ status?: number; message: string } | null>(null);
  const [notice, setNotice] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [dirty, setDirty] = useState(false);

  // Selected room filter ("ALL" or specific room.id)
  const [selectedRoomId, setSelectedRoomId] = useState<string>("");

  // Per-room composer open/trigger state
  const [composerRoomId, setComposerRoomId] = useState<string | null>(null);
  const [triggerPickerRoomId, setTriggerPickerRoomId] = useState<string | null>(null);
  const [triggerCameraRoomId, setTriggerCameraRoomId] = useState<string | null>(null);

  // Add Room + immediate media upload state
  const [newRoom, setNewRoom] = useState("");
  const [newRoomArea, setNewRoomArea] = useState("");
  const [newRoomCondition, setNewRoomCondition] = useState<ItemCondition>("good");
  const [newRoomNote, setNewRoomNote] = useState("");
  const [newRoomFiles, setNewRoomFiles] = useState<StagedMediaFile[]>([]);
  const [newRoomCameraOpen, setNewRoomCameraOpen] = useState(false);
  const [addingRoom, setAddingRoom] = useState(false);
  const [addingRoomStatus, setAddingRoomStatus] = useState<string | null>(null);
  const newRoomPickerRef = useRef<HTMLInputElement>(null);
  const newRoomFilesRef = useRef<StagedMediaFile[]>([]);
  newRoomFilesRef.current = newRoomFiles;

  useEffect(() => {
    return () => {
      newRoomFilesRef.current.forEach((f) => URL.revokeObjectURL(f.previewUrl));
    };
  }, []);

  const load = () =>
    api<ChecklistResponse>(`/tenancies/${id}/checklist`)
      .then((res) => {
        setData(res);
        setSelectedRoomId((prev) => {
          if (prev === "ALL") return "ALL";
          if (prev && res.rooms.some((r) => r.id === prev)) return prev;
          return res.rooms[0]?.id ?? "";
        });
      })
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
      setData((d) => {
        if (!d) return d;
        const remaining = d.rooms.filter((r) => r.id !== room.id);
        if (selectedRoomId === room.id) {
          setSelectedRoomId(remaining[0]?.id ?? "");
        }
        return { ...d, rooms: remaining };
      });
      setNotice({ kind: "success", text: `Deleted room "${room.name}".` });
    } catch (e) {
      setNotice({ kind: "error", text: errMsg(e, "Could not delete room") });
    }
  };

  const addNewRoomFiles = (files: File[]) => {
    if (files.length === 0) return;
    setNewRoomFiles((prev) => [...prev, ...makeStagedFiles(files)]);
  };

  const removeNewRoomFile = (fid: string) => {
    setNewRoomFiles((prev) => {
      const target = prev.find((f) => f.id === fid);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((f) => f.id !== fid);
    });
  };

  const addRoom = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedRoom = newRoom.trim();
    if (!trimmedRoom) {
      setNotice({ kind: "error", text: "Please enter or pick a room name." });
      return;
    }

    setAddingRoom(true);
    setAddingRoomStatus("Creating room…");
    try {
      const res = await api<{ room: ChecklistRoom }>(`/tenancies/${id}/rooms`, {
        method: "POST",
        body: { name: trimmedRoom },
      });

      const createdItems: ChecklistItem[] = [];
      let uploadWarn: string | null = null;

      // If the user attached initial photos/videos or typed an initial area while adding the room, save & upload them right away!
      if (newRoomFiles.length > 0 || newRoomArea.trim()) {
        const itemLabel = newRoomArea.trim() || `${trimmedRoom} overview`;
        setAddingRoomStatus(`Adding "${itemLabel}"…`);
        const itemRes = await api<{ item: ChecklistItem }>(`/rooms/${res.room.id}/items`, {
          method: "POST",
          body: {
            name: itemLabel,
            condition: newRoomCondition,
            note: newRoomNote.trim() || undefined,
          },
        });

        const uploadedPhotos: ChecklistPhoto[] = [];
        for (let i = 0; i < newRoomFiles.length; i++) {
          const entry = newRoomFiles[i];
          setAddingRoomStatus(`Uploading ${i + 1}/${newRoomFiles.length} (${entry.file.name})…`);
          try {
            const prepared = await prepareMediaForUpload(entry.file);
            const up = await uploadFileWithProgress<{ photo: ChecklistPhoto }>(
              `/items/${itemRes.item.id}/photos?phase=move_in`,
              prepared.blob,
              { fileName: prepared.fileName },
            );
            uploadedPhotos.push(up.photo);
          } catch (upErr) {
            uploadWarn = errMsg(upErr, `Could not upload ${entry.file.name}`);
          }
          URL.revokeObjectURL(entry.previewUrl);
        }

        createdItems.push({
          ...itemRes.item,
          photos: [...(itemRes.item.photos ?? []), ...uploadedPhotos],
        });
      }

      const hydratedRoom: ChecklistRoom = { ...res.room, items: createdItems };
      setData((d) => (d ? { ...d, rooms: [...d.rooms, hydratedRoom] } : d));
      setSelectedRoomId(res.room.id);
      if (createdItems.length === 0) {
        setComposerRoomId(res.room.id);
      }

      setNewRoom("");
      setNewRoomArea("");
      setNewRoomNote("");
      setNewRoomCondition("good");
      setNewRoomFiles([]);
      setAddingRoomStatus(null);

      if (uploadWarn) {
        setNotice({
          kind: "error",
          text: `Added room "${res.room.name}", but one upload failed: ${uploadWarn}. You can retry inside the room card.`,
        });
      } else {
        setNotice({
          kind: "success",
          text:
            createdItems.length > 0
              ? `Added "${res.room.name}" with ${createdItems[0].photos.length} uploaded file(s).`
              : `Added room "${res.room.name}" — now upload photos or videos below.`,
        });
      }
    } catch (err) {
      setNotice({ kind: "error", text: errMsg(err, "Could not add room") });
      setAddingRoomStatus(null);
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
    const mediaCount = (item.photos ?? []).length;
    setNotice({
      kind: "success",
      text:
        mediaCount > 0
          ? `Saved "${item.name}" with ${mediaCount} uploaded photo/video file(s).`
          : `Added item "${item.name}".`,
    });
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

  const existingRoomNamesLower = new Set(rooms.map((r) => r.name.trim().toLowerCase()));
  const availableRoomPresets = COMMON_ROOM_PRESETS.filter((p) => !existingRoomNamesLower.has(p.toLowerCase()));

  const visibleRooms =
    selectedRoomId === "ALL" || !selectedRoomId
      ? rooms
      : rooms.filter((r) => r.id === selectedRoomId);

  return (
    <InnerPageShell
      title="Move-in checklist"
      subtitle={`${tenancy.propertyLabel} · you are the ${role}`}
      actions={<StatusBadge status={tenancy.status} />}
      hasUnsavedChanges={dirty}
    >
      <div className="space-y-6">
        {/* Coverage Summary Card */}
        <Card className="p-5 sm:p-6" noHover>
          <div className="flex flex-wrap items-center justify-between gap-4 mb-3">
            <div>
              <h2 className="font-display font-semibold text-navy text-base sm:text-lg">Checklist coverage</h2>
              <p className="text-xs sm:text-sm text-navy-soft mt-0.5">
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
              transition={{ duration: 0.45 }}
              className="h-full bg-gradient-to-r from-teal to-teal/70"
            />
          </div>
        </Card>

        {!editable && (
          <div className="text-sm text-navy-soft bg-white border border-navy/10 rounded-2xl px-4 py-3.5">
            {tenancy.status === "awaiting_owner_review"
              ? "Submitted — awaiting the owner's review. Silence is never acceptance; nothing locks until the owner accepts every item."
              : role === "owner" && ["move_in_open", "move_in_disputed"].includes(tenancy.status)
                ? "Read-only — the tenant builds and submits the move-in checklist."
                : "This move-in record is locked and read-only."}
          </div>
        )}

        <AnimatePresence>
          {notice && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className={`text-sm rounded-2xl px-4 py-3 flex items-center gap-2.5 border ${
                notice.kind === "success"
                  ? "text-teal bg-teal-soft border-teal/25"
                  : "text-coral bg-coral-soft border-coral/25"
              }`}
            >
              {notice.kind === "success" ? (
                <CheckCircle2 size={16} className="shrink-0" />
              ) : (
                <AlertCircle size={16} className="shrink-0" />
              )}
              <span>{notice.text}</span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Add Room Card (prompts for photos/videos right while adding!) */}
        {editable && (
          <Card className="p-5 sm:p-6 space-y-4" noHover>
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h3 className="font-display font-semibold text-navy text-base">Add a room</h3>
                <p className="text-xs text-navy-soft mt-0.5">
                  Pick or type a room name — you can attach its initial photos &amp; videos right now or inside the room tab.
                </p>
              </div>
              <span className="text-[11px] text-navy-soft/70">No IDs, Aadhaar, or bank details</span>
            </div>

            {availableRoomPresets.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-medium text-navy-soft mr-1">Quick add:</span>
                {availableRoomPresets.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setNewRoom(preset);
                      if (!newRoomArea) setNewRoomArea(`${preset} overview`);
                    }}
                    className={`rounded-full px-3 py-1 text-xs font-semibold border transition-all ${
                      newRoom.trim().toLowerCase() === preset.toLowerCase()
                        ? "bg-navy text-white border-navy"
                        : "bg-bg text-navy-soft border-navy/15 hover:border-teal hover:text-teal"
                    }`}
                  >
                    + {preset}
                  </button>
                ))}
              </div>
            )}

            <form onSubmit={addRoom} noValidate className="space-y-3.5">
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  value={newRoom}
                  onChange={(e) => setNewRoom(e.target.value)}
                  placeholder="Room name (e.g. Master Bedroom, Kitchen, Bathroom)"
                  className="flex-1 rounded-xl border border-navy/15 bg-white px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal focus:border-teal transition-all"
                />
                {newRoomFiles.length === 0 && (
                  <Button type="submit" disabled={addingRoom || !newRoom.trim()} loading={addingRoom}>
                    <span className="inline-flex items-center gap-1.5">
                      <Plus size={15} /> Add room
                    </span>
                  </Button>
                )}
              </div>

              {/* Inline Photo/Video Upload Prompt while adding a room */}
              <AnimatePresence>
                {newRoom.trim().length > 0 && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    className="overflow-hidden"
                  >
                    <div className="rounded-2xl border border-teal/30 bg-teal-soft/25 p-4 space-y-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-navy">
                          Upload photos or videos for <span className="text-teal">{newRoom.trim()}</span> right now{" "}
                          <span className="font-normal text-navy-soft">(optional)</span>
                        </p>

                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            ref={newRoomPickerRef}
                            type="file"
                            multiple
                            accept=".jpg,.jpeg,.png,.webp,.mp4,.mov,image/jpeg,image/png,image/webp,video/mp4,video/quicktime"
                            className="hidden"
                            onChange={(e) => {
                              addNewRoomFiles(Array.from(e.target.files ?? []));
                              e.target.value = "";
                            }}
                          />
                          <button
                            type="button"
                            onClick={() => newRoomPickerRef.current?.click()}
                            disabled={addingRoom}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-teal text-white text-xs font-semibold px-3.5 py-2 hover:bg-teal/90 shadow-2xs transition-colors"
                          >
                            <Upload size={14} /> Upload photo/video
                          </button>
                          <button
                            type="button"
                            onClick={() => setNewRoomCameraOpen(true)}
                            disabled={addingRoom}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-navy/20 bg-white text-navy text-xs font-semibold px-3.5 py-2 hover:border-teal hover:text-teal transition-colors"
                          >
                            <Camera size={14} /> Take photo
                          </button>
                        </div>
                      </div>

                      {(newRoomFiles.length > 0 || newRoomArea.trim().length > 0) && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          <input
                            value={newRoomArea}
                            onChange={(e) => setNewRoomArea(e.target.value)}
                            placeholder={`Item / area (default: ${newRoom.trim()} overview)`}
                            className={inputCls}
                          />
                          <select
                            value={newRoomCondition}
                            onChange={(e) => setNewRoomCondition(e.target.value as ItemCondition)}
                            className={inputCls}
                          >
                            {CONDITION_OPTIONS.map((c) => (
                              <option key={c.value} value={c.value}>
                                Condition: {c.label}
                              </option>
                            ))}
                          </select>
                          <input
                            value={newRoomNote}
                            onChange={(e) => setNewRoomNote(e.target.value)}
                            placeholder="Condition note (optional)"
                            className={inputCls}
                          />
                        </div>
                      )}

                      {newRoomFiles.length > 0 && (
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                          {newRoomFiles.map((s) => (
                            <div
                              key={s.id}
                              className="relative rounded-xl border border-navy/15 bg-white overflow-hidden"
                            >
                              <div className="aspect-4/3 bg-navy/5">
                                {s.isVideo ? (
                                  <video src={s.previewUrl} className="w-full h-full object-cover" muted />
                                ) : (
                                  <img src={s.previewUrl} alt={s.file.name} className="w-full h-full object-cover" />
                                )}
                              </div>
                              {!addingRoom && (
                                <button
                                  type="button"
                                  onClick={() => removeNewRoomFile(s.id)}
                                  className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-navy/80 text-white grid place-items-center hover:bg-coral"
                                >
                                  <X size={12} />
                                </button>
                              )}
                              <p className="px-2 py-1 text-[10px] font-medium text-navy truncate">{s.file.name}</p>
                            </div>
                          ))}
                        </div>
                      )}

                      {addingRoom && addingRoomStatus && (
                        <p className="text-xs font-semibold text-teal inline-flex items-center gap-1.5">
                          <Loader2 size={13} className="animate-spin" /> {addingRoomStatus}
                        </p>
                      )}

                      {newRoomFiles.length > 0 && (
                        <div className="flex justify-end">
                          <Button type="submit" disabled={addingRoom} loading={addingRoom}>
                            <span className="inline-flex items-center gap-1.5">
                              <CheckCircle2 size={15} />
                              Add "{newRoom.trim()}" &amp; upload {newRoomFiles.length}{" "}
                              {newRoomFiles.length === 1 ? "file" : "files"}
                            </span>
                          </Button>
                        </div>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </form>

            <StagedCameraModal
              open={newRoomCameraOpen}
              title={`Take photo — ${newRoom.trim() || "New room"}`}
              onClose={() => setNewRoomCameraOpen(false)}
              onCapture={(file) => addNewRoomFiles([file])}
            />
          </Card>
        )}

        {/* Individual Room Selector Tabs */}
        {rooms.length > 0 && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 max-w-full">
                {rooms.map((r) => {
                  const roomMediaCount = r.items.reduce(
                    (sum, i) => sum + i.photos.filter((p) => p.phase === "move_in").length,
                    0,
                  );
                  const isSelected = selectedRoomId === r.id;
                  const roomComplete =
                    r.items.length > 0 && r.items.every((i) => i.photos.some((p) => p.phase === "move_in"));

                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setSelectedRoomId(r.id)}
                      className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-semibold border transition-all shrink-0 ${
                        isSelected
                          ? "bg-navy text-white border-navy shadow-sm"
                          : "bg-white text-navy-soft border-navy/15 hover:border-teal hover:text-navy"
                      }`}
                    >
                      <HomeIcon size={14} className={isSelected ? "text-gold" : "text-teal"} />
                      <span className="capitalize">{r.name}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          isSelected
                            ? "bg-white/15 text-white"
                            : roomComplete
                              ? "bg-teal-soft text-teal"
                              : "bg-navy/8 text-navy-soft"
                        }`}
                      >
                        {roomMediaCount} media
                      </span>
                    </button>
                  );
                })}

                {rooms.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setSelectedRoomId("ALL")}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm font-semibold border transition-all shrink-0 ${
                      selectedRoomId === "ALL"
                        ? "bg-navy text-white border-navy shadow-sm"
                        : "bg-white text-navy-soft border-navy/15 hover:border-teal hover:text-navy"
                    }`}
                  >
                    <Layers size={14} className={selectedRoomId === "ALL" ? "text-gold" : "text-navy-soft"} />
                    All rooms ({rooms.length})
                  </button>
                )}
              </div>
            </div>

            {/* Selected Room Card(s) */}
            <div className="space-y-6">
              {visibleRooms.map((room) => {
                const roomMediaCount = room.items.reduce(
                  (sum, i) => sum + i.photos.filter((p) => p.phase === "move_in").length,
                  0,
                );
                // Always keep the photo/video composer open when a room has 0 items, or when explicitly opened for this room
                const isComposerOpen = editable && (room.items.length === 0 || composerRoomId === room.id);

                return (
                  <Card key={room.id} className="p-5 sm:p-6 space-y-5" noHover>
                    {/* Clean Room Header & Action Buttons Toolbar */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-navy/10">
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div className="w-10 h-10 rounded-xl bg-teal-soft text-teal grid place-items-center shrink-0">
                          <HomeIcon size={20} />
                        </div>
                        <div className="min-w-0 flex-1">
                          {editable ? (
                            <input
                              key={room.id + room.name}
                              defaultValue={room.name}
                              onBlur={(e) => renameRoom(room, e.target.value)}
                              aria-label="Room name"
                              className="font-display font-bold text-lg sm:text-xl text-navy capitalize bg-transparent border-b border-transparent hover:border-navy/20 focus:border-teal focus:outline-none w-full"
                            />
                          ) : (
                            <h2 className="font-display font-bold text-lg sm:text-xl text-navy capitalize truncate">
                              {room.name}
                            </h2>
                          )}
                          <p className="text-xs text-navy-soft mt-0.5">
                            {room.items.length} {room.items.length === 1 ? "item" : "items"} · {roomMediaCount}{" "}
                            {roomMediaCount === 1 ? "photo/video" : "photos/videos"}
                          </p>
                        </div>
                      </div>

                      {/* Neatly Arranged Room Action Buttons */}
                      {editable && (
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setComposerRoomId(room.id);
                              setTriggerPickerRoomId(room.id);
                            }}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-teal text-white text-xs font-semibold px-3.5 py-2 hover:bg-teal/90 shadow-2xs transition-all"
                          >
                            <Upload size={14} /> Upload photo/video
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setComposerRoomId(room.id);
                              setTriggerCameraRoomId(room.id);
                            }}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-navy/20 bg-white text-navy text-xs font-semibold px-3 py-2 hover:border-teal hover:text-teal transition-all"
                          >
                            <Camera size={14} /> Take photo
                          </button>

                          <button
                            type="button"
                            onClick={() => setComposerRoomId(room.id)}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-navy/20 bg-white text-navy text-xs font-semibold px-3 py-2 hover:border-teal hover:text-teal transition-all"
                          >
                            <Plus size={14} /> Add item
                          </button>

                          <button
                            type="button"
                            onClick={() => deleteRoom(room)}
                            className="inline-flex items-center gap-1 rounded-xl border border-coral/25 px-2.5 py-2 text-xs font-semibold text-coral hover:bg-coral-soft transition-colors"
                            title={`Delete ${room.name}`}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Existing items in this room */}
                    {room.items.length > 0 && (
                      <div className="space-y-3.5">
                        {room.items.map((item, idx) => (
                          <ItemCard
                            key={item.id}
                            item={item}
                            index={idx}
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
                    )}

                    {/* Inline Composer: Add item & upload photos/videos */}
                    {editable && (
                      <>
                        <RoomEvidenceComposer
                          room={room}
                          open={isComposerOpen}
                          autoTriggerPicker={triggerPickerRoomId === room.id}
                          autoTriggerCamera={triggerCameraRoomId === room.id}
                          onClearTriggers={() => {
                            setTriggerPickerRoomId(null);
                            setTriggerCameraRoomId(null);
                          }}
                          onClose={() => setComposerRoomId(null)}
                          onItemCreatedWithMedia={(item) => appendItem(room.id, item)}
                        />

                        {!isComposerOpen && (
                          <div className="pt-1 flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setComposerRoomId(room.id)}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-teal/40 bg-teal-soft/40 px-4 py-2 text-xs font-semibold text-teal hover:bg-teal-soft transition-colors"
                            >
                              <Plus size={14} /> Add another item or upload media in {room.name}
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </Card>
                );
              })}
            </div>
          </div>
        )}

        {rooms.length === 0 && (
          <Card className="p-10 sm:p-12 text-center" noHover>
            <div className="w-16 h-16 rounded-2xl bg-teal-soft grid place-items-center mx-auto mb-4">
              <Camera size={30} className="text-teal" />
            </div>
            <p className="font-display font-semibold text-navy text-lg mb-1.5">Start by adding your first room</p>
            <p className="text-sm text-navy-soft max-w-md mx-auto">
              {editable
                ? "Click one of the quick room buttons above (like Bedroom or Bathroom) to add the room and upload its move-in photos and videos."
                : "The tenant hasn't added any rooms yet."}
            </p>
          </Card>
        )}

        {/* Clean Submission Footer Card */}
        {editable && (
          <Card className="p-5 sm:p-6 bg-white border-navy/15" noHover>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h3 className="font-display font-semibold text-navy text-base">
                  {tenancy.status === "move_in_disputed" ? "Ready to resubmit corrections?" : "Ready to send for owner approval?"}
                </h3>
                <p className="text-xs sm:text-sm text-navy-soft mt-0.5">
                  {totalItems === 0
                    ? "Add at least one room item with photos or videos before submitting."
                    : itemsWithMedia < totalItems
                      ? `${itemsWithMedia} of ${totalItems} item(s) have photos/videos attached. Attaching media to every item gives the strongest protection.`
                      : `All ${totalItems} item(s) across ${rooms.length} room(s) have photo/video evidence attached.`}
                </p>
              </div>
              <Button
                onClick={submit}
                disabled={submitting || totalItems === 0}
                loading={submitting}
                size="lg"
                className="shrink-0"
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
          </Card>
        )}
      </div>
    </InnerPageShell>
  );
}
