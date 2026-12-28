import { Router } from "express";
import crypto from "crypto";
import multer from "multer";
import { z } from "zod";
import { getDb } from "../lib/firebase";
import { requireMembership } from "../lib/access";
import { asyncHandler } from "../lib/asyncHandler";
import { audit } from "../lib/audit";
import { notFound, forbidden, ApiError } from "../lib/errors";
import { requireAuth } from "../middleware/auth";
import { uploadPhoto, signedDeliveryUrl, destroyPhoto } from "../lib/cloudinary";
import { tenancyCtx, assertTenantEditable, loadItem, EDITABLE } from "./checklist";
import type { Photo } from "@rentproof/shared";

export const photosRouter = Router();

const uid = (req: { user?: { uid: string } }) => req.user!.uid;

// ── Upload validation ────────────────────────────────────────────
const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_BYTES = 10 * 1024 * 1024; // 10 MB — client compresses well below this

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME.has(file.mimetype)) cb(null, true);
    else cb(new ApiError(400, "BAD_FILE_TYPE", "Only JPEG, PNG or WebP images are allowed"));
  },
});

/**
 * POST /api/items/:itemId/photos?phase=move_in|move_out
 * Multipart form field: "file". The client compresses before upload;
 * we still validate type + size here. SHA-256 is computed over the
 * exact bytes we received, and uploadedAt is server time — both are
 * the evidence trail.
 */
photosRouter.post(
  "/items/:itemId/photos",
  requireAuth,
  upload.single("file"),
  asyncHandler(async (req, res) => {
    const item = await loadItem(req.params.itemId);
    const phase = z.enum(["move_in", "move_out"]).parse(req.query.phase ?? "move_in");
    const ctx = await tenancyCtx(item.tenancyId, uid(req));

    // Photos are part of the evidence trail — tenant uploads while the
    // relevant phase is still open.
    if (ctx.role !== "tenant") throw forbidden("Only the tenant uploads photos");
    if (phase === "move_in" && !EDITABLE.has(ctx.tenancy.status)) {
      throw new ApiError(409, "CHECKLIST_LOCKED", "Move-in photos can no longer be added");
    }
    if (phase === "move_out" && ctx.tenancy.status !== "move_out_open") {
      throw new ApiError(409, "INVALID_STATE", "Move-out photos can only be added while move-out is open");
    }
    if (!req.file) throw new ApiError(400, "NO_FILE", "No image file provided");

    const sha256 = crypto.createHash("sha256").update(req.file.buffer).digest("hex");
    const photoId = crypto.randomUUID();

    const cloudinaryPublicId = await uploadPhoto(
      req.file.buffer,
      req.file.mimetype,
      item.tenancyId,
      photoId,
    );

    const doc: Omit<Photo, "id"> & { id: string } = {
      id: photoId,
      itemId: item.id,
      tenancyId: item.tenancyId,
      phase,
      cloudinaryPublicId,
      sha256,
      contentType: req.file.mimetype,
      byteSize: req.file.size,
      uploadedAt: new Date().toISOString(), // server clock — trusted timestamp
      uploadedBy: uid(req),
    };
    await getDb().collection("photos").doc(photoId).set(doc);
    await audit(item.tenancyId, uid(req), "photo.uploaded", "photo", photoId, {
      itemId: item.id,
      phase,
      byteSize: req.file.size,
    });

    res.status(201).json({
      photo: {
        id: photoId,
        phase,
        contentType: doc.contentType,
        byteSize: doc.byteSize,
        uploadedAt: doc.uploadedAt,
        sha256: doc.sha256,
      },
    });
  }),
);

/**
 * GET /api/photos/:photoId/image — the ONLY way a photo is served.
 * Permission check first, then a fresh signed Cloudinary URL whose
 * bytes we proxy back. The permanent Cloudinary URL is never exposed.
 */
photosRouter.get(
  "/photos/:photoId/image",
  requireAuth,
  asyncHandler(async (req, res) => {
    const snap = await getDb().collection("photos").doc(req.params.photoId).get();
    if (!snap.exists) throw notFound("Photo not found");
    const photo = snap.data() as Photo;

    // Any member of the tenancy may view its photos.
    await requireMembership(photo.tenancyId, uid(req));

    const signed = signedDeliveryUrl(photo.cloudinaryPublicId);
    const upstream = await fetch(signed);
    if (!upstream.ok || !upstream.body) {
      throw new ApiError(502, "IMAGE_FETCH_FAILED", "Could not load photo");
    }
    res.setHeader("Content-Type", photo.contentType);
    res.setHeader("Cache-Control", "private, max-age=300"); // short private cache only
    const buf = Buffer.from(await upstream.arrayBuffer());
    res.send(buf);
  }),
);

/** DELETE /api/photos/:photoId — tenant may remove own uploads pre-lock. */
photosRouter.delete(
  "/photos/:photoId",
  requireAuth,
  asyncHandler(async (req, res) => {
    const snap = await getDb().collection("photos").doc(req.params.photoId).get();
    if (!snap.exists) throw notFound("Photo not found");
    const photo = snap.data() as Photo;
    const ctx = await tenancyCtx(photo.tenancyId, uid(req));
    if (ctx.role !== "tenant") throw forbidden("Only the tenant deletes photos");
    const deletable =
      photo.phase === "move_in"
        ? EDITABLE.has(ctx.tenancy.status)
        : ctx.tenancy.status === "move_out_open";
    if (!deletable) {
      throw new ApiError(409, "LOCKED", "Photos can no longer be deleted in this state");
    }

    await getDb().collection("photos").doc(photo.id).delete();
    await destroyPhoto(photo.cloudinaryPublicId);
    await audit(photo.tenancyId, uid(req), "photo.deleted", "photo", photo.id, {});
    res.json({ ok: true });
  }),
);
