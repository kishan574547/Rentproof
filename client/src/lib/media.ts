import { compressImage } from "./image";

export const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
export const ALLOWED_VIDEO_TYPES = new Set(["video/mp4", "video/quicktime"]);

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_VIDEO_BYTES = 50 * 1024 * 1024; // 50 MB
export const MAX_VIDEO_DURATION_SEC = 30;

export function inferMimeType(file: File): string {
  if (file.type) return file.type.toLowerCase();
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  switch (ext) {
    case "jpg":
    case "jpeg":
      return "image/jpeg";
    case "png":
      return "image/png";
    case "webp":
      return "image/webp";
    case "mp4":
      return "video/mp4";
    case "mov":
      return "video/quicktime";
    default:
      return "";
  }
}

export function getVideoDuration(file: Blob): Promise<number> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "metadata";
    const cleanup = () => {
      URL.revokeObjectURL(url);
      video.removeAttribute("src");
    };
    video.onloadedmetadata = () => {
      const dur = video.duration;
      cleanup();
      if (Number.isFinite(dur)) resolve(dur);
      else resolve(0);
    };
    video.onerror = () => {
      cleanup();
      reject(new Error("Could not read video file — ensure it is a valid MP4 or MOV video."));
    };
    video.src = url;
  });
}

/**
 * Validates file type, byte size, and video duration (<= 30s) before upload,
 * and compresses oversized JPEG photos while keeping PNG/WebP/under-limit images intact.
 */
export async function prepareMediaForUpload(file: File): Promise<{
  blob: Blob;
  fileName: string;
  isVideo: boolean;
}> {
  const mime = inferMimeType(file);
  const isImage = ALLOWED_IMAGE_TYPES.has(mime);
  const isVideo = ALLOWED_VIDEO_TYPES.has(mime);

  if (!isImage && !isVideo) {
    throw new Error("Unsupported format. Use JPG, PNG, WebP (up to 10 MB) or MP4, MOV (up to 30s and 50 MB).");
  }

  if (isImage) {
    if (file.size > MAX_IMAGE_BYTES) {
      throw new Error("Image must be 10 MB or smaller.");
    }
    // Compress large JPEGs (> 2 MB) for mobile upload speed; preserve PNG/WebP & smaller JPEGs verbatim
    if (mime === "image/jpeg" && file.size > 2 * 1024 * 1024) {
      const compressed = await compressImage(file);
      return {
        blob: compressed.size < file.size ? compressed : file,
        fileName: file.name || "photo.jpg",
        isVideo: false,
      };
    }
    const normalized = file.type ? file : new File([file], file.name || "photo.jpg", { type: mime });
    return { blob: normalized, fileName: normalized.name, isVideo: false };
  }

  // Video checks
  if (file.size > MAX_VIDEO_BYTES) {
    throw new Error("Video must be 50 MB or smaller.");
  }
  const duration = await getVideoDuration(file);
  if (duration > MAX_VIDEO_DURATION_SEC + 0.5) {
    throw new Error(`Video is ${Math.round(duration)}s long — maximum allowed length is 30 seconds.`);
  }
  const normalized = file.type ? file : new File([file], file.name || "video.mp4", { type: mime });
  return { blob: normalized, fileName: normalized.name, isVideo: true };
}
