import { Router } from "express";
import crypto from "crypto";
import multer from "multer";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { getDb } from "../lib/firebase";
import { requireMembership } from "../lib/access";
import { asyncHandler } from "../lib/asyncHandler";
import { audit } from "../lib/audit";
import { notFound, forbidden, ApiError } from "../lib/errors";
import { requireAuth } from "../middleware/auth";
import {
  uploadPhoto,
  signedDeliveryUrl,
  destroyPhoto,
  uploadVideo,
  signedVideoUrl,
  destroyVideo,
  MAX_VIDEO_DURATION_SEC,
} from "../lib/cloudinary";
import { tenancyCtx, loadItem, EDITABLE } from "./checklist";
import type { Photo } from "@rentproof/shared";

export const photosRouter = Router();

const uid = (req: { user?: { uid: string } }) => req.user!.uid;

// ── Upload validation ────────────────────────────────────────────
const ALLOWED_MIME = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "video/mp4",
  "video/quicktime", // MOV
]);
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB for images
export const MAX_VIDEO_BYTES = 50 * 1024 * 1024; // 50 MB for videos

const uploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 80,
  standardHeaders: "draft-7",
  legacyHeaders: false,
});

/**
 * Inspects file magic bytes to defeat spoofed Content-Type headers.
 * Returns the detected media category ("image" | "video") and canonical MIME, or null.
 */
export function verifyFileMagicBytes(
  buf: Buffer,
  declaredMime: string,
): { category: "image" | "video"; mime: string } | null {
  if (buf.length < 12) return null;

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return declaredMime === "image/jpeg" ? { category: "image", mime: "image/jpeg" } : null;
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return declaredMime === "image/png" ? { category: "image", mime: "image/png" } : null;
  }

  // WebP: "RIFF" .... "WEBP"
  if (
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return declaredMime === "image/webp" ? { category: "image", mime: "image/webp" } : null;
  }

  // MP4 / QuickTime (MOV): ISO BMFF box signature at bytes 4..8
  const boxType = buf.subarray(4, 8).toString("ascii");
  if (["ftyp", "moov", "mdat", "wide", "free", "skip", "pnot"].includes(boxType)) {
    if (declaredMime === "video/mp4" || declaredMime === "video/quicktime") {
      return { category: "video", mime: declaredMime };
    }
  }

  return null;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_VIDEO_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME.has(file.mimetype)) cb(null, true);
    else cb(new ApiError(400, "BAD_FILE_TYPE", "Only JPG, PNG, WebP images or MP4, MOV videos are allowed"));
  },
});

/**
 * POST /api/items/:itemId/photos?phase=move_in|move_out
 * Multipart form field: "file". Validates role, lock state, MIME, magic
 * bytes, byte size, and video duration (<= 30s). Records server upload
 * timestamp and SHA-256 over the exact uploaded bytes.
 */
photosRouter.post(
  "/items/:itemId/photos",
  requireAuth,
  uploadLimiter,
  (req, res, next) => {
    upload.single("file")(req, res, (err: unknown) => {
      if (err instanceof multer.MulterError) {
        if (err.code === "LIMIT_FILE_SIZE") {
          return next(new ApiError(400, "FILE_TOO_LARGE", "File exceeds maximum 50 MB upload size"));
        }
        return next(new ApiError(400, "UPLOAD_ERROR", err.message));
      }
      next(err);
    });
  },
  asyncHandler(async (req, res) => {
    const item = await loadItem(req.params.itemId);
    const phase = z.enum(["move_in", "move_out"]).parse(req.query.phase ?? "move_in");
    const ctx = await tenancyCtx(item.tenancyId, uid(req));

    if (ctx.role !== "tenant") throw forbidden("Only the tenant uploads photos or videos");
    if (phase === "move_in" && !EDITABLE.has(ctx.tenancy.status)) {
      throw new ApiError(409, "CHECKLIST_LOCKED", "Move-in evidence is locked and cannot be changed");
    }
    if (phase === "move_out" && ctx.tenancy.status !== "move_out_open") {
      throw new ApiError(409, "INVALID_STATE", "Move-out media can only be uploaded while move-out is open");
    }
    if (!req.file) throw new ApiError(400, "NO_FILE", "No file provided");

    const verified = verifyFileMagicBytes(req.file.buffer, req.file.mimetype);
    if (!verified) {
      throw new ApiError(
        400,
        "BAD_FILE_SIGNATURE",
        "File contents do not match a valid JPG, PNG, WebP, MP4, or MOV file",
      );
    }

    const isVideo = verified.category === "video";
    if (isVideo && req.file.size > MAX_VIDEO_BYTES) {
      throw new ApiError(400, "FILE_TOO_LARGE", "Video must be 50 MB or less");
    }
    if (!isVideo && req.file.size > MAX_IMAGE_BYTES) {
      throw new ApiError(400, "FILE_TOO_LARGE", "Image must be 10 MB or less");
    }

    const sha256 = crypto.createHash("sha256").update(req.file.buffer).digest("hex");
    const photoId = crypto.randomUUID();

    let cloudinaryPublicId: string;
    let duration = 0;

    if (isVideo) {
      const videoResult = await uploadVideo(req.file.buffer, verified.mime, item.tenancyId, photoId);
      cloudinaryPublicId = videoResult.publicId;
      duration = videoResult.duration;

      if (duration > MAX_VIDEO_DURATION_SEC + 0.5) {
        await destroyVideo(cloudinaryPublicId);
        throw new ApiError(400, "VIDEO_TOO_LONG", "Video must be 30 seconds or less");
      }
    } else {
      cloudinaryPublicId = await uploadPhoto(req.file.buffer, verified.mime, item.tenancyId, photoId);
    }

    const uploadedAt = new Date().toISOString();
    const doc: Omit<Photo, "id"> & { id: string } = {
      id: photoId,
      itemId: item.id,
      tenancyId: item.tenancyId,
      phase,
      cloudinaryPublicId,
      sha256,
      contentType: verified.mime,
      byteSize: req.file.size,
      uploadedAt, // trusted server upload timestamp
      uploadedBy: uid(req),
      ...(isVideo ? { duration } : {}),
    };
    await getDb().collection("photos").doc(photoId).set(doc);
    if (phase === "move_in") {
      await getDb().collection("items").doc(item.id).update({ updatedAt: uploadedAt });
    }
    await audit(item.tenancyId, uid(req), "photo.uploaded", "photo", photoId, {
      itemId: item.id,
      itemName: item.name,
      phase,
      byteSize: req.file.size,
      isVideo,
      duration,
      sha256: sha256.slice(0, 16),
    });

    res.status(201).json({
      photo: {
        id: photoId,
        phase,
        contentType: doc.contentType,
        byteSize: doc.byteSize,
        uploadedAt: doc.uploadedAt,
        sha256: doc.sha256,
        isVideo,
        duration,
      },
    });
  }),
);

/**
 * GET /api/photos/:photoId/image — the ONLY way a photo/video is served.
 * Permission check first, then a fresh signed Cloudinary URL whose
 * bytes we proxy back. The permanent Cloudinary URL is never exposed.
 */
photosRouter.get(
  "/photos/:photoId/image",
  requireAuth,
  asyncHandler(async (req, res) => {
    const snap = await getDb().collection("photos").doc(req.params.photoId).get();
    if (!snap.exists) throw notFound("Media not found");
    const photo = snap.data() as Photo;

    await requireMembership(photo.tenancyId, uid(req));

    const isVideo = photo.contentType.startsWith("video/");
    const signed = isVideo
      ? signedVideoUrl(photo.cloudinaryPublicId)
      : signedDeliveryUrl(photo.cloudinaryPublicId);

    const upstreamHeaders: Record<string, string> = {};
    if (typeof req.headers.range === "string") {
      upstreamHeaders["Range"] = req.headers.range;
    }

    const upstream = await fetch(signed, { headers: upstreamHeaders });
    if (!upstream.ok || !upstream.body) {
      throw new ApiError(502, "MEDIA_FETCH_FAILED", "Could not load media");
    }

    res.status(upstream.status === 206 ? 206 : 200);
    res.setHeader("Content-Type", photo.contentType);
    res.setHeader("Cache-Control", "private, max-age=300");
    res.setHeader("Accept-Ranges", "bytes");
    const contentRange = upstream.headers.get("content-range");
    if (contentRange) res.setHeader("Content-Range", contentRange);
    const buf = Buffer.from(await upstream.arrayBuffer());
    res.setHeader("Content-Length", String(buf.length));
    res.send(buf);
  }),
);

/** DELETE /api/photos/:photoId — tenant may remove own uploads pre-lock. */
photosRouter.delete(
  "/photos/:photoId",
  requireAuth,
  asyncHandler(async (req, res) => {
    const snap = await getDb().collection("photos").doc(req.params.photoId).get();
    if (!snap.exists) throw notFound("Media not found");
    const photo = snap.data() as Photo;
    const ctx = await tenancyCtx(photo.tenancyId, uid(req));
    if (ctx.role !== "tenant") throw forbidden("Only the tenant deletes media");
    const deletable =
      photo.phase === "move_in"
        ? EDITABLE.has(ctx.tenancy.status)
        : ctx.tenancy.status === "move_out_open";
    if (!deletable) {
      throw new ApiError(409, "LOCKED", "Locked evidence cannot be changed or deleted");
    }

    await getDb().collection("photos").doc(photo.id).delete();
    if (photo.phase === "move_in") {
      await getDb().collection("items").doc(photo.itemId).update({ updatedAt: new Date().toISOString() });
    }
    const isVideo = photo.contentType.startsWith("video/");
    if (isVideo) {
      await destroyVideo(photo.cloudinaryPublicId);
    } else {
      await destroyPhoto(photo.cloudinaryPublicId);
    }
    await audit(photo.tenancyId, uid(req), "photo.deleted", "photo", photo.id, {
      itemId: photo.itemId,
      phase: photo.phase,
      isVideo,
    });
    res.json({ ok: true });
  }),
);
