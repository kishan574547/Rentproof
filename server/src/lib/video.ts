import { v2 as cloudinary } from "cloudinary";
import { env } from "../config/env";
import { ApiError } from "./errors";

/**
 * Video frame extraction utilities using private signed Cloudinary
 * transformations so no FFmpeg binary is needed on Render's free tier.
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

/**
 * Signed JPG frame URL for a private Cloudinary video at `timeOffset` seconds.
 */
export function getFrameUrl(publicId: string, timeOffset: string = "0.0"): string {
  ensureConfigured();
  return cloudinary.url(publicId, {
    resource_type: "video",
    type: "private",
    format: "jpg",
    sign_url: true,
    secure: true,
    transformation: [
      { start_offset: timeOffset },
      { width: 1024, height: 768, crop: "limit" },
      { quality: "auto:good" },
    ],
  });
}

/**
 * Extracts up to 3 clear representative frames across a private video
 * (20%, 50%, 80% of duration) so AI comparison sees beginning, middle, and end.
 */
export function getVideoFrameUrls(publicId: string, durationSec: number): string[] {
  const dur = Math.max(1, Math.min(30, Number(durationSec) || 6));
  if (dur <= 2) {
    return [getFrameUrl(publicId, "0.5")];
  }
  const offsets = [0.2, 0.5, 0.8].map((ratio) => (dur * ratio).toFixed(1));
  return Array.from(new Set(offsets)).map((offset) => getFrameUrl(publicId, offset));
}

/**
 * Get video metadata (duration, width, height) from Cloudinary.
 */
export async function getVideoMetadata(
  publicId: string,
): Promise<{ duration: number; width: number; height: number }> {
  ensureConfigured();
  try {
    const result = await cloudinary.api.resource(publicId, {
      resource_type: "video",
      type: "private",
    });
    return {
      duration: result.duration || 0,
      width: result.width || 0,
      height: result.height || 0,
    };
  } catch {
    throw new ApiError(500, "VIDEO_METADATA_ERROR", "Could not fetch video metadata");
  }
}
