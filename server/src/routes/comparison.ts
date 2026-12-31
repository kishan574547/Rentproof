import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { getDb } from "../lib/firebase";
import { requireMembership, getProfile } from "../lib/access";
import { asyncHandler } from "../lib/asyncHandler";
import { parseBody, assertNoSensitiveData } from "../lib/validate";
import { audit } from "../lib/audit";
import { notifyUser } from "../lib/notify";
import { forbidden, conflict, notFound, ApiError } from "../lib/errors";
import { requireAuth } from "../middleware/auth";
import { loadItem } from "./checklist";
import {
  compareWithAI,
  checkAIConfigured,
  getRemainingDailyAILimit,
  DAILY_AI_LIMIT,
  AI_NOT_SETUP_MESSAGE,
} from "../lib/ai";
import { signedDeliveryUrl } from "../lib/cloudinary";
import { getVideoFrameUrls } from "../lib/video";
import type {
  AIComparisonSuggestion,
  ManualComparisonRecord,
  ComparisonDecision,
  ItemComment,
} from "@rentproof/shared";

export const comparisonRouter = Router();

const uid = (req: { user?: { uid: string } }) => req.user!.uid;

const aiCompareLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-7",
  legacyHeaders: false,
});

const compareSchema = z.object({
  moveInPhotoId: z.string().min(1),
  moveOutPhotoId: z.string().min(1),
  consent: z.literal(true, {
    errorMap: () => ({ message: "Explicit consent is required before running AI comparison" }),
  }),
});

const manualCompareSchema = z.object({
  changeType: z.enum(["no_visible_change", "possible_change", "unclear"]),
  note: z.string().trim().min(1, "Add a short note describing what you observed").max(500),
});

const decisionSchema = z.object({
  decision: z.enum(["agree", "disagree"]),
  note: z.string().trim().max(500).optional(),
});

const COMPARISON_ACTIVE_STATES = new Set(["move_in_locked", "move_out_open", "deductions_open"]);

/**
 * GET /api/tenancies/:id/comparisons
 * Returns AI configuration status, remaining daily quota, and per-item
 * latest AI suggestions, manual comparison records, owner/tenant human
 * decisions, and comparison comments.
 */
comparisonRouter.get(
  "/tenancies/:id/comparisons",
  requireAuth,
  asyncHandler(async (req, res) => {
    const m = await requireMembership(req.params.id, uid(req));
    const db = getDb();
    const tRef = db.collection("tenancies").doc(m.tenancy.id);

    const [aiSnap, manualSnap, decisionsSnap, commentsSnap, remainingToday] = await Promise.all([
      tRef.collection("ai_comparisons").get(),
      tRef.collection("manual_comparisons").get(),
      tRef.collection("comparison_decisions").get(),
      tRef.collection("item_comments").get(),
      getRemainingDailyAILimit(m.tenancy.id),
    ]);

    const comparisons: Record<
      string,
      {
        itemId: string;
        latestAI: AIComparisonSuggestion | null;
        latestManual: ManualComparisonRecord | null;
        ownerDecision: ComparisonDecision | null;
        tenantDecision: ComparisonDecision | null;
        comments: ItemComment[];
      }
    > = {};

    const ensureEntry = (itemId: string) => {
      if (!comparisons[itemId]) {
        comparisons[itemId] = {
          itemId,
          latestAI: null,
          latestManual: null,
          ownerDecision: null,
          tenantDecision: null,
          comments: [],
        };
      }
      return comparisons[itemId];
    };

    for (const d of aiSnap.docs) {
      const rec = { id: d.id, ...d.data() } as AIComparisonSuggestion;
      const entry = ensureEntry(rec.itemId);
      if (!entry.latestAI || rec.createdAt > entry.latestAI.createdAt) {
        entry.latestAI = rec;
      }
    }

    for (const d of manualSnap.docs) {
      const rec = { id: d.id, ...d.data() } as ManualComparisonRecord;
      const entry = ensureEntry(rec.itemId);
      if (!entry.latestManual || rec.createdAt > entry.latestManual.createdAt) {
        entry.latestManual = rec;
      }
    }

    for (const d of decisionsSnap.docs) {
      const rec = { id: d.id, ...d.data() } as ComparisonDecision;
      const entry = ensureEntry(rec.itemId);
      if (rec.userRole === "owner") {
        if (!entry.ownerDecision || rec.seq > entry.ownerDecision.seq) {
          entry.ownerDecision = rec;
        }
      } else if (rec.userRole === "tenant") {
        if (!entry.tenantDecision || rec.seq > entry.tenantDecision.seq) {
          entry.tenantDecision = rec;
        }
      }
    }

    for (const d of commentsSnap.docs) {
      const c = { id: d.id, ...d.data() } as ItemComment;
      if (c.phase !== "comparison") continue;
      const entry = ensureEntry(c.itemId);
      entry.comments.push(c);
    }

    for (const entry of Object.values(comparisons)) {
      entry.comments.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    }

    const aiConfig = checkAIConfigured();
    res.json({
      aiConfigured: aiConfig.configured,
      aiProvider: aiConfig.provider,
      dailyLimit: DAILY_AI_LIMIT,
      remainingToday,
      comparisons,
    });
  }),
);

/**
 * GET /api/tenancies/:id/ai-status
 */
comparisonRouter.get(
  "/tenancies/:id/ai-status",
  requireAuth,
  asyncHandler(async (req, res) => {
    const m = await requireMembership(req.params.id, uid(req));
    const aiConfig = checkAIConfigured();
    const remaining = await getRemainingDailyAILimit(m.tenancy.id);

    res.json({
      configured: aiConfig.configured,
      message: aiConfig.configured ? undefined : AI_NOT_SETUP_MESSAGE,
      provider: aiConfig.provider,
      dailyLimit: DAILY_AI_LIMIT,
      remaining,
    });
  }),
);

/**
 * POST /api/tenancies/:id/compare
 * AI comparison of accepted move-in media vs move-out media of the same item.
 * Requires explicit user consent, checks daily limits, extracts multiple frames
 * from videos, and persists the "AI suggestion" append-only in Firestore.
 */
comparisonRouter.post(
  "/tenancies/:id/compare",
  requireAuth,
  aiCompareLimiter,
  asyncHandler(async (req, res) => {
    const m = await requireMembership(req.params.id, uid(req));

    if (!COMPARISON_ACTIVE_STATES.has(m.tenancy.status)) {
      throw conflict(
        "Comparison is only available after the move-in record is locked",
        "INVALID_STATE",
      );
    }

    const input = parseBody(compareSchema, req.body);

    const aiConfig = checkAIConfigured();
    if (!aiConfig.configured) {
      throw new ApiError(503, "AI_NOT_CONFIGURED", AI_NOT_SETUP_MESSAGE);
    }

    const [moveInSnap, moveOutSnap] = await Promise.all([
      getDb().collection("photos").doc(input.moveInPhotoId).get(),
      getDb().collection("photos").doc(input.moveOutPhotoId).get(),
    ]);

    if (!moveInSnap.exists || !moveOutSnap.exists) {
      throw notFound("One or both media files were not found");
    }

    const moveInPhoto = moveInSnap.data()!;
    const moveOutPhoto = moveOutSnap.data()!;

    if (moveInPhoto.tenancyId !== m.tenancy.id || moveOutPhoto.tenancyId !== m.tenancy.id) {
      throw forbidden("Media files do not belong to this tenancy");
    }

    if (moveInPhoto.itemId !== moveOutPhoto.itemId) {
      throw conflict("Move-in and move-out media must belong to the same item", "ITEM_MISMATCH");
    }

    if ((moveInPhoto.phase ?? "move_in") !== "move_in" || moveOutPhoto.phase !== "move_out") {
      throw conflict(
        "Must compare accepted move-in media against move-out media",
        "PHASE_MISMATCH",
      );
    }

    const item = await loadItem(String(moveInPhoto.itemId));

    const moveInIsVideo = String(moveInPhoto.contentType ?? "").startsWith("video/");
    const moveOutIsVideo = String(moveOutPhoto.contentType ?? "").startsWith("video/");

    const moveInUrls = moveInIsVideo
      ? getVideoFrameUrls(String(moveInPhoto.cloudinaryPublicId), Number(moveInPhoto.duration || 6))
      : [signedDeliveryUrl(String(moveInPhoto.cloudinaryPublicId))];

    const moveOutUrls = moveOutIsVideo
      ? getVideoFrameUrls(String(moveOutPhoto.cloudinaryPublicId), Number(moveOutPhoto.duration || 6))
      : [signedDeliveryUrl(String(moveOutPhoto.cloudinaryPublicId))];

    const { result, provider } = await compareWithAI(
      {
        moveInUrls,
        moveOutUrls,
        itemName: item.name,
        itemCondition: item.condition,
        itemNote: item.note,
      },
      m.tenancy.id,
    );

    const now = new Date().toISOString();
    const ref = getDb()
      .collection("tenancies")
      .doc(m.tenancy.id)
      .collection("ai_comparisons")
      .doc();

    const suggestion: AIComparisonSuggestion = {
      id: ref.id,
      tenancyId: m.tenancy.id,
      itemId: item.id,
      moveInPhotoId: input.moveInPhotoId,
      moveOutPhotoId: input.moveOutPhotoId,
      changeType: result.changeType,
      description: result.description,
      ...(result.location ? { location: result.location } : {}),
      confidence: result.confidence,
      ...(result.retakeAdvice ? { retakeAdvice: result.retakeAdvice } : {}),
      provider,
      requestedBy: uid(req),
      createdAt: now,
      isSuggestion: true,
    };

    await ref.set(suggestion);
    await audit(m.tenancy.id, uid(req), "ai.comparison", "item", item.id, {
      itemName: item.name,
      moveInPhotoId: input.moveInPhotoId,
      moveOutPhotoId: input.moveOutPhotoId,
      changeType: result.changeType,
      confidence: result.confidence,
    });

    res.json({ result: suggestion });
  }),
);

/**
 * POST /api/items/:itemId/manual-compare
 * Always available (even without AI keys): records an append-only manual
 * comparison observation for an item.
 */
comparisonRouter.post(
  "/items/:itemId/manual-compare",
  requireAuth,
  asyncHandler(async (req, res) => {
    const item = await loadItem(req.params.itemId);
    const m = await requireMembership(item.tenancyId, uid(req));

    if (!COMPARISON_ACTIVE_STATES.has(m.tenancy.status)) {
      throw conflict(
        "Manual comparison is only available after the move-in record is locked",
        "INVALID_STATE",
      );
    }

    const input = parseBody(manualCompareSchema, req.body);
    assertNoSensitiveData(input.note);

    const profile = await getProfile(uid(req));
    const now = new Date().toISOString();
    const ref = getDb()
      .collection("tenancies")
      .doc(item.tenancyId)
      .collection("manual_comparisons")
      .doc();

    const record: ManualComparisonRecord = {
      id: ref.id,
      tenancyId: item.tenancyId,
      itemId: item.id,
      changeType: input.changeType,
      note: input.note,
      authorId: uid(req),
      authorRole: m.role,
      authorName: profile?.displayName || (m.role === "owner" ? "Owner" : "Tenant"),
      createdAt: now,
    };

    await ref.set(record);
    await audit(item.tenancyId, uid(req), "comparison.manual_recorded", "item", item.id, {
      itemName: item.name,
      changeType: input.changeType,
    });

    const otherUid = m.role === "owner" ? m.tenancy.tenantId : m.tenancy.ownerId;
    await notifyUser({
      userId: otherUid,
      tenancyId: item.tenancyId,
      type: "info",
      title: `Manual comparison added for ${item.name}`,
      message: `${record.authorName} recorded "${input.changeType.replace(/_/g, " ")}": ${input.note.slice(0, 100)}`,
      actionUrl: `/tenancies/${item.tenancyId}/compare`,
    });

    res.status(201).json({ manual: record });
  }),
);

/**
 * POST /api/items/:itemId/comparison-decision
 * Step 8: Both owner and tenant can [Agree] or [Disagree] on each item's
 * comparison result. Append-only (seq increments per user per item).
 */
comparisonRouter.post(
  "/items/:itemId/comparison-decision",
  requireAuth,
  asyncHandler(async (req, res) => {
    const item = await loadItem(req.params.itemId);
    const m = await requireMembership(item.tenancyId, uid(req));

    if (!COMPARISON_ACTIVE_STATES.has(m.tenancy.status)) {
      throw conflict(
        "Comparison decisions can only be recorded during move-out / deductions",
        "INVALID_STATE",
      );
    }

    const input = parseBody(decisionSchema, req.body);
    assertNoSensitiveData(input.note);

    const db = getDb();
    const col = db.collection("tenancies").doc(item.tenancyId).collection("comparison_decisions");
    const prior = await col.where("itemId", "==", item.id).get();
    const myPrior = prior.docs.filter((d) => d.data().userId === uid(req));
    const seq = myPrior.reduce((max, d) => Math.max(max, Number(d.data().seq ?? 0)), -1) + 1;

    const profile = await getProfile(uid(req));
    const now = new Date().toISOString();
    const docId = `${item.id}_${uid(req)}_${seq}`;

    const decision: ComparisonDecision = {
      id: docId,
      tenancyId: item.tenancyId,
      itemId: item.id,
      userId: uid(req),
      userRole: m.role,
      userName: profile?.displayName || (m.role === "owner" ? "Owner" : "Tenant"),
      decision: input.decision,
      ...(input.note ? { note: input.note } : {}),
      seq,
      createdAt: now,
    };

    await col.doc(docId).set(decision);
    await audit(
      item.tenancyId,
      uid(req),
      `comparison.${input.decision === "agree" ? "agreed" : "disagreed"}`,
      "item",
      item.id,
      {
        itemName: item.name,
        role: m.role,
        note: input.note,
      },
    );

    const otherUid = m.role === "owner" ? m.tenancy.tenantId : m.tenancy.ownerId;
    await notifyUser({
      userId: otherUid,
      tenancyId: item.tenancyId,
      type: input.decision === "agree" ? "success" : "warning",
      title: `${decision.userName} ${input.decision === "agree" ? "agreed" : "disagreed"} on ${item.name}`,
      message: input.note
        ? `${decision.userName} (${m.role}): "${input.note.slice(0, 120)}"`
        : `${decision.userName} (${m.role}) marked ${input.decision} on "${item.name}".`,
      actionUrl: `/tenancies/${item.tenancyId}/compare`,
    });

    res.status(201).json({ decision });
  }),
);
