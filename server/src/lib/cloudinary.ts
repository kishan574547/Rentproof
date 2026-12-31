import { v2 as cloudinary } from "cloudinary";
import { env } from "../config/env";
import { ApiError } from "./errors";

export const MAX_VIDEO_DURATION_SEC = 30;

/**
 * Cloudinary is configured entirely server-side. We upload photos and
 * videos as `private` assets — they have no public URL. The only way to
 * view media is through GET /api/photos/:id/image, which checks tenancy
 * membership first and then fetches from a short-lived signed URL.
 */

export function isCloudinaryConfigured(): boolean {
  return Boolean(env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET);
}

function ensureConfigured() {
  if (!isCloudinaryConfigured()) {
    throw new ApiError(503, "STORAGE_NOT_CONFIGURED", "Photo storage is not configured yet");
  }
  cloudinary.config({
    cloud_name: env.CLOUDINARY_CLOUD_NAME,
    api_key: env.CLOUDINARY_API_KEY,
    api_secret: env.CLOUDINARY_API_SECRET,
    secure: true,
  });
}

/** Uploads raw image bytes; returns the Cloudinary public_id to store. */
export async function uploadPhoto(
  buffer: Buffer,
  contentType: string,
  tenancyId: string,
  photoId: string,
): Promise<string> {
  ensureConfigured();
  const dataUri = `data:${contentType};base64,${buffer.toString("base64")}`;
  const result = await cloudinary.uploader.upload(dataUri, {
    folder: `rentproof/${tenancyId}`,
    public_id: photoId,
    resource_type: "image",
    type: "private",
    overwrite: false,
    context: { tenancy: tenancyId },
  });
  return result.public_id;
}

/**
 * Uploads raw video bytes as a private Cloudinary asset and returns its
 * true duration so the route can reject videos > 30 seconds instead of
 * silently truncating evidence.
 */
export async function uploadVideo(
  buffer: Buffer,
  contentType: string,
  tenancyId: string,
  photoId: string,
): Promise<{ publicId: string; duration: number }> {
  ensureConfigured();
  const dataUri = `data:${contentType};base64,${buffer.toString("base64")}`;
  const result = await cloudinary.uploader.upload(dataUri, {
    folder: `rentproof/${tenancyId}`,
    public_id: photoId,
    resource_type: "video",
    type: "private",
    overwrite: false,
    context: { tenancy: tenancyId },
  });
  return {
    publicId: result.public_id,
    duration: Number(result.duration || 0),
  };
}

/** Fresh signed URL for a private video asset — generate per request only. */
export function signedVideoUrl(publicId: string): string {
  ensureConfigured();
  return cloudinary.url(publicId, {
    type: "private",
    sign_url: true,
    secure: true,
    resource_type: "video",
  });
}

/** Best-effort delete for videos. */
export async function destroyVideo(publicId: string): Promise<void> {
  if (!isCloudinaryConfigured()) return;
  ensureConfigured();
  try {
    await cloudinary.uploader.destroy(publicId, { resource_type: "video", type: "private" });
  } catch {
    // Orphaned Cloudinary asset is harmless; Firestore is the source of truth.
  }
}

/** Best-effort delete — used when a photo/item is removed pre-lock. */
export async function destroyPhoto(publicId: string): Promise<void> {
  if (!isCloudinaryConfigured()) return;
  ensureConfigured();
  try {
    await cloudinary.uploader.destroy(publicId, { resource_type: "image", type: "private" });
  } catch {
    // Orphaned Cloudinary asset is harmless; Firestore is the source of truth.
  }
}

/** Fresh signed URL for a private image asset — generate per request only. */
export function signedDeliveryUrl(publicId: string): string {
  ensureConfigured();
  return cloudinary.url(publicId, {
    type: "private",
    sign_url: true,
    secure: true,
    resource_type: "image",
  });
}
