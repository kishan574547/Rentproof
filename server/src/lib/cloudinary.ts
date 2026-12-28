import { v2 as cloudinary } from "cloudinary";
import { env } from "../config/env";
import { ApiError } from "./errors";

/**
 * Cloudinary is configured entirely server-side. We upload photos as
 * `private` assets — they have no public URL. The only way to see a
 * photo is through GET /api/photos/:id/image, which checks tenancy
 * membership first and then generates a fresh signed delivery URL.
 * The permanent public_id is stored in Firestore; the signed URL is
 * generated per request and never stored or shared.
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
    // Strip metadata; we keep our own SHA-256 + timestamp in Firestore.
    context: { tenancy: tenancyId },
  });
  return result.public_id;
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

/** Fresh signed URL for a private asset — generate per request only. */
export function signedDeliveryUrl(publicId: string): string {
  ensureConfigured();
  return cloudinary.url(publicId, {
    type: "private",
    sign_url: true,
    secure: true,
    resource_type: "image",
  });
}
