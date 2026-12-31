import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Camera,
  Upload,
  RotateCcw,
  Trash2,
  RefreshCw,
  X,
  Video,
  ZoomIn,
  Eye,
  ShieldCheck,
  AlertCircle,
} from "lucide-react";
import { api, uploadFileWithProgress, ApiClientError } from "../lib/api";
import { prepareMediaForUpload } from "../lib/media";
import type { ChecklistPhoto } from "../lib/types";
import Button from "./ui/Button";

interface PendingUpload {
  tempId: string;
  file: File;
  previewUrl: string;
  isVideo: boolean;
  progress: number;
  status: "uploading" | "error";
  error?: string;
  replacingPhotoId?: string;
}

interface ItemMediaManagerProps {
  itemId: string;
  itemName: string;
  phase: "move_in" | "move_out";
  photos: ChecklistPhoto[];
  editable: boolean;
  /** Locked move-in photos shown as framing guide during move-out capture */
  guidePhotos?: ChecklistPhoto[];
  guideCondition?: string;
  guideNote?: string;
  onUploaded: (photo: ChecklistPhoto) => void;
  onDeleted: (photoId: string) => void;
}

export default function ItemMediaManager({
  itemId,
  itemName,
  phase,
  photos,
  editable,
  guidePhotos = [],
  guideCondition,
  guideNote,
  onUploaded,
  onDeleted,
}: ItemMediaManagerProps) {
  const [pending, setPending] = useState<PendingUpload[]>([]);
  const [zoomed, setZoomed] = useState<{ url: string; isVideo: boolean; sha256?: string; uploadedAt?: string } | null>(
    null,
  );
  const [actionError, setActionError] = useState<string | null>(null);
  const [retakeTargetId, setRetakeTargetId] = useState<string | null>(null);

  // Live camera modal state
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [showOverlayGuide, setShowOverlayGuide] = useState(true);
  const [selectedGuideIdx, setSelectedGuideIdx] = useState(0);
  const videoPreviewRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [draggingOver, setDraggingOver] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const fallbackCameraInputRef = useRef<HTMLInputElement>(null);
  const pendingRef = useRef<PendingUpload[]>([]);
  pendingRef.current = pending;

  useEffect(() => {
    return () => {
      stopCameraStream();
      pendingRef.current.forEach((u) => URL.revokeObjectURL(u.previewUrl));
    };
  }, []);

  const stopCameraStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  const openCamera = async (replaceId?: string) => {
    setRetakeTargetId(replaceId ?? null);
    setActionError(null);
    setCameraError(null);

    if (!navigator.mediaDevices?.getUserMedia) {
      fallbackCameraInputRef.current?.click();
      return;
    }

    setCameraOpen(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1600 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoPreviewRef.current) {
        videoPreviewRef.current.srcObject = stream;
      }
    } catch {
      setCameraError("Camera access was blocked or unavailable. Use the device file/camera picker below instead.");
    }
  };

  const closeCamera = () => {
    stopCameraStream();
    setCameraOpen(false);
    setCameraError(null);
  };

  const captureCameraFrame = async () => {
    const video = videoPreviewRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88));
    if (!blob) return;
    const file = new File([blob], `${itemName.replace(/\s+/g, "-").toLowerCase()}-${Date.now()}.jpg`, {
      type: "image/jpeg",
    });
    const targetReplace = retakeTargetId;
    setRetakeTargetId(null);
    closeCamera();
    void startUpload(file, targetReplace ?? undefined);
  };

  const startUpload = async (file: File, replacingPhotoId?: string) => {
    setActionError(null);
    const tempId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const previewUrl = URL.createObjectURL(file);
    const looksLikeVideo =
      file.type.startsWith("video/") || /\.(mp4|mov)$/i.test(file.name);

    const entry: PendingUpload = {
      tempId,
      file,
      previewUrl,
      isVideo: looksLikeVideo,
      progress: 2,
      status: "uploading",
      replacingPhotoId,
    };

    setPending((prev) => [...prev, entry]);

    try {
      const prepared = await prepareMediaForUpload(file);
      const res = await uploadFileWithProgress<{ photo: ChecklistPhoto }>(
        `/items/${itemId}/photos?phase=${phase}`,
        prepared.blob,
        {
          fileName: prepared.fileName,
          onProgress: (pct) => {
            setPending((prev) =>
              prev.map((u) => (u.tempId === tempId ? { ...u, progress: pct } : u)),
            );
          },
        },
      );

      // If this was a [Retake], delete the replaced photo only AFTER the new upload succeeded
      if (replacingPhotoId) {
        try {
          await api(`/photos/${replacingPhotoId}`, { method: "DELETE" });
          onDeleted(replacingPhotoId);
        } catch {
          // Best-effort cleanup; new evidence is safely stored
        }
      }

      onUploaded(res.photo);
      URL.revokeObjectURL(previewUrl);
      setPending((prev) => prev.filter((u) => u.tempId !== tempId));
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : err instanceof Error
            ? err.message
            : "Upload failed — your text is safe, click Retry to try again.";
      setPending((prev) =>
        prev.map((u) =>
          u.tempId === tempId ? { ...u, status: "error", error: msg, progress: 0 } : u,
        ),
      );
    }
  };

  const retryUpload = (item: PendingUpload) => {
    URL.revokeObjectURL(item.previewUrl);
    setPending((prev) => prev.filter((u) => u.tempId !== item.tempId));
    void startUpload(item.file, item.replacingPhotoId);
  };

  const dismissFailed = (item: PendingUpload) => {
    URL.revokeObjectURL(item.previewUrl);
    setPending((prev) => prev.filter((u) => u.tempId !== item.tempId));
  };

  const handleDelete = async (photoId: string) => {
    setActionError(null);
    try {
      await api(`/photos/${photoId}`, { method: "DELETE" });
      onDeleted(photoId);
    } catch (e) {
      setActionError(e instanceof ApiClientError ? e.message : "Could not delete media");
    }
  };

  const imageGuides = guidePhotos.filter((g) => !g.contentType?.startsWith("video/"));
  const activeGuide = imageGuides[selectedGuideIdx] ?? imageGuides[0] ?? null;

  return (
    <div className="mt-3 space-y-3">
      {/* Existing uploaded photos & videos */}
      {photos.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
          {photos.map((p) => {
            const isVideo = Boolean(p.isVideo || p.contentType?.startsWith("video/"));
            return (
              <div
                key={p.id}
                className="rounded-xl border border-navy/10 bg-white overflow-hidden shadow-xs flex flex-col"
              >
                <div className="relative aspect-4/3 bg-navy/5 group">
                  {isVideo ? (
                    <video
                      src={`/api/photos/${p.id}/image`}
                      controls
                      preload="metadata"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <>
                      <img
                        src={`/api/photos/${p.id}/image`}
                        alt={`${phase === "move_in" ? "Move-in" : "Move-out"} — ${itemName}`}
                        className="w-full h-full object-cover cursor-pointer"
                        onClick={() =>
                          setZoomed({
                            url: `/api/photos/${p.id}/image`,
                            isVideo: false,
                            sha256: p.sha256,
                            uploadedAt: p.uploadedAt,
                          })
                        }
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setZoomed({
                            url: `/api/photos/${p.id}/image`,
                            isVideo: false,
                            sha256: p.sha256,
                            uploadedAt: p.uploadedAt,
                          })
                        }
                        className="absolute top-1.5 right-1.5 w-7 h-7 rounded-lg bg-navy/70 text-white grid place-items-center opacity-0 group-hover:opacity-100 transition-opacity"
                        title="Preview full size"
                      >
                        <ZoomIn size={14} />
                      </button>
                    </>
                  )}
                  {isVideo && (
                    <span className="absolute top-1.5 left-1.5 rounded bg-navy/80 text-white text-[10px] font-semibold px-1.5 py-0.5 inline-flex items-center gap-1 pointer-events-none">
                      <Video size={10} />
                      {p.duration ? `${Math.round(p.duration)}s` : "Video"}
                    </span>
                  )}
                </div>

                {/* Integrity metadata + Retake / Delete buttons */}
                <div className="px-2.5 py-2 flex flex-col gap-1.5 border-t border-navy/5">
                  <div className="flex items-center justify-between text-[10px] text-navy-soft/70">
                    <span className="inline-flex items-center gap-1 truncate" title={`SHA-256: ${p.sha256}`}>
                      <ShieldCheck size={11} className="text-teal shrink-0" />
                      {p.sha256 ? `${p.sha256.slice(0, 8)}…` : "verified"}
                    </span>
                    {p.uploadedAt && (
                      <span>{new Date(p.uploadedAt).toLocaleDateString()}</span>
                    )}
                  </div>

                  {editable && (
                    <div className="flex items-center gap-1.5 pt-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setRetakeTargetId(p.id);
                          fileInputRef.current?.click();
                        }}
                        className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-navy/15 px-2 py-1 text-[11px] font-semibold text-navy hover:border-teal hover:text-teal transition-colors"
                      >
                        <RotateCcw size={11} /> {phase === "move_in" ? "Update photo" : "Retake"}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(p.id)}
                        className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-coral/30 px-2 py-1 text-[11px] font-semibold text-coral hover:bg-coral-soft transition-colors"
                      >
                        <Trash2 size={11} /> Delete
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Active & failed upload previews with progress bar and Retry */}
      <AnimatePresence>
        {pending.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {pending.map((u) => (
              <motion.div
                key={u.tempId}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className={`rounded-xl border p-3 flex items-center gap-3 bg-white ${
                  u.status === "error" ? "border-coral/40 bg-coral-soft/30" : "border-teal/30"
                }`}
              >
                <div className="w-16 h-16 rounded-lg overflow-hidden bg-navy/5 shrink-0 border border-navy/10">
                  {u.isVideo ? (
                    <video src={u.previewUrl} className="w-full h-full object-cover" muted />
                  ) : (
                    <img src={u.previewUrl} alt="Upload preview" className="w-full h-full object-cover" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold text-navy truncate">{u.file.name}</p>
                  {u.status === "uploading" ? (
                    <div className="mt-1.5 space-y-1">
                      <div className="h-2 bg-navy/10 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-teal transition-all duration-150"
                          style={{ width: `${u.progress}%` }}
                        />
                      </div>
                      <p className="text-[11px] text-navy-soft">Uploading… {u.progress}%</p>
                    </div>
                  ) : (
                    <div className="mt-1 space-y-1.5">
                      <p className="text-[11px] text-coral leading-snug">{u.error}</p>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => retryUpload(u)}
                          className="inline-flex items-center gap-1 rounded-lg bg-navy text-white text-[11px] font-semibold px-2.5 py-1 hover:bg-navy-soft"
                        >
                          <RefreshCw size={11} /> Retry
                        </button>
                        <button
                          type="button"
                          onClick={() => dismissFailed(u)}
                          className="text-[11px] font-semibold text-navy-soft hover:text-navy"
                        >
                          Dismiss
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </motion.div>
            ))}
          </div>
        )}
      </AnimatePresence>

      {/* Action buttons & dropzone: [Upload photo/video] and [Take photo] */}
      {editable && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDraggingOver(true);
          }}
          onDragLeave={() => setDraggingOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDraggingOver(false);
            const files = Array.from(e.dataTransfer.files ?? []);
            setRetakeTargetId(null);
            files.forEach((f) => void startUpload(f));
          }}
          className={`rounded-xl border border-dashed p-3 transition-colors ${
            draggingOver
              ? "border-teal bg-teal-soft/50"
              : photos.length === 0
                ? "border-teal/35 bg-teal-soft/20"
                : "border-navy/15 bg-white/70"
          }`}
        >
          {/* Hidden file picker for photo/video (supports multiple files when not replacing) */}
          <input
            ref={fileInputRef}
            type="file"
            multiple={!retakeTargetId}
            accept=".jpg,.jpeg,.png,.webp,.mp4,.mov,image/jpeg,image/png,image/webp,video/mp4,video/quicktime"
            className="hidden"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              const replaceId = retakeTargetId ?? undefined;
              setRetakeTargetId(null);
              if (replaceId && files[0]) {
                void startUpload(files[0], replaceId);
              } else {
                files.forEach((f) => void startUpload(f));
              }
              e.target.value = "";
            }}
          />
          {/* Hidden fallback camera input */}
          <input
            ref={fallbackCameraInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              const replaceId = retakeTargetId ?? undefined;
              setRetakeTargetId(null);
              if (f) void startUpload(f, replaceId);
              e.target.value = "";
            }}
          />

          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setRetakeTargetId(null);
                  fileInputRef.current?.click();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-teal text-white text-xs font-semibold px-3.5 py-2 hover:bg-teal/90 shadow-2xs transition-colors"
              >
                <Upload size={14} /> Upload photo/video
              </button>

              <button
                type="button"
                onClick={() => void openCamera()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-navy/20 bg-white text-navy text-xs font-semibold px-3.5 py-2 hover:border-teal hover:text-teal transition-colors"
              >
                <Camera size={14} /> Take photo
              </button>
            </div>

            <span className="text-[11px] text-navy-soft/75">
              Drop files or browse · JPG/PNG/WebP ≤ 10 MB · MP4/MOV ≤ 30s (50 MB)
            </span>
          </div>
        </div>
      )}

      {actionError && (
        <p className="text-xs text-coral flex items-center gap-1">
          <AlertCircle size={13} /> {actionError}
        </p>
      )}

      {/* Fullscreen media preview modal */}
      <AnimatePresence>
        {zoomed && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-navy/85 z-50 flex flex-col items-center justify-center p-4"
            onClick={() => setZoomed(null)}
          >
            <div className="max-w-3xl w-full space-y-3" onClick={(e) => e.stopPropagation()}>
              <div className="flex justify-between items-center text-white text-xs">
                <span>
                  {itemName}
                  {zoomed.uploadedAt ? ` · Uploaded ${new Date(zoomed.uploadedAt).toLocaleString()}` : ""}
                </span>
                <button
                  type="button"
                  onClick={() => setZoomed(null)}
                  className="rounded-lg bg-white/15 px-3 py-1.5 font-semibold hover:bg-white/25"
                >
                  Close
                </button>
              </div>
              <img
                src={zoomed.url}
                alt={itemName}
                className="max-h-[78vh] w-auto mx-auto rounded-xl shadow-2xl"
              />
              {zoomed.sha256 && (
                <p className="text-[11px] text-white/70 font-mono text-center break-all">
                  SHA-256: {zoomed.sha256}
                </p>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Camera capture modal (with Move-in Photo Guide overlay during move-out!) */}
      <AnimatePresence>
        {cameraOpen && (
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
              className="bg-white rounded-2xl max-w-2xl w-full p-5 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-display font-semibold text-navy">
                    Take {phase === "move_out" ? "move-out" : "move-in"} photo — {itemName}
                  </h3>
                  {phase === "move_out" && activeGuide && (
                    <p className="text-xs text-teal font-medium mt-0.5">
                      Match the framing of your locked move-in reference photo
                    </p>
                  )}
                </div>
                <button type="button" onClick={closeCamera} className="text-navy-soft hover:text-navy">
                  <X size={20} />
                </button>
              </div>

              {/* Move-in guide strip inside camera modal when capturing move-out */}
              {phase === "move_out" && imageGuides.length > 0 && (
                <div className="rounded-xl bg-teal-soft/40 border border-teal/25 p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-navy">
                      Move-in photo guide
                      {guideCondition ? ` · Condition: ${guideCondition}` : ""}
                      {guideNote ? ` · “${guideNote}”` : ""}
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowOverlayGuide((v) => !v)}
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                        showOverlayGuide ? "bg-teal text-white" : "bg-white text-navy border border-navy/15"
                      }`}
                    >
                      <Eye size={12} /> {showOverlayGuide ? "Ghost overlay ON" : "Ghost overlay OFF"}
                    </button>
                  </div>
                  {imageGuides.length > 1 && (
                    <div className="flex gap-2 overflow-x-auto pb-1">
                      {imageGuides.map((g, idx) => (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => setSelectedGuideIdx(idx)}
                          className={`w-12 h-12 rounded-lg overflow-hidden border-2 shrink-0 ${
                            idx === selectedGuideIdx ? "border-teal" : "border-transparent opacity-70"
                          }`}
                        >
                          <img src={`/api/photos/${g.id}/image`} alt="Move-in guide" className="w-full h-full object-cover" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {cameraError ? (
                <div className="rounded-xl bg-coral-soft border border-coral/25 p-4 text-sm text-navy space-y-3">
                  <p className="text-coral font-medium">{cameraError}</p>
                  <Button
                    size="sm"
                    onClick={() => {
                      closeCamera();
                      fallbackCameraInputRef.current?.click();
                    }}
                  >
                    Open device camera / picker
                  </Button>
                </div>
              ) : (
                <div className="relative rounded-xl overflow-hidden bg-navy aspect-4/3">
                  <video
                    ref={videoPreviewRef}
                    autoPlay
                    playsInline
                    muted
                    className="w-full h-full object-cover"
                  />
                  {phase === "move_out" && activeGuide && showOverlayGuide && (
                    <img
                      src={`/api/photos/${activeGuide.id}/image`}
                      alt="Move-in framing guide overlay"
                      className="absolute inset-0 w-full h-full object-cover opacity-35 pointer-events-none"
                    />
                  )}
                </div>
              )}

              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="secondary" onClick={closeCamera}>
                  Cancel
                </Button>
                {!cameraError && (
                  <Button onClick={() => void captureCameraFrame()}>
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
    </div>
  );
}
