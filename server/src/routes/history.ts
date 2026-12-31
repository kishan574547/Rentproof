import { Router } from "express";
import { getDb } from "../lib/firebase";
import { requireMembership } from "../lib/access";
import { asyncHandler } from "../lib/asyncHandler";
import { requireAuth } from "../middleware/auth";

export const historyRouter = Router();

const uid = (req: { user?: { uid: string } }) => req.user!.uid;

/**
 * GET /api/tenancies/:id/history
 * Get append-only activity history for a tenancy from tenancies/{id}/audit_log
 */
historyRouter.get(
  "/tenancies/:id/history",
  requireAuth,
  asyncHandler(async (req, res) => {
    const m = await requireMembership(req.params.id, uid(req));
    const db = getDb();

    const snap = await db
      .collection("tenancies")
      .doc(m.tenancy.id)
      .collection("audit_log")
      .orderBy("createdAt", "desc")
      .limit(100)
      .get();

    const auditLog = snap.docs.map((d) => ({
      id: d.id,
      ...d.data(),
    }));

    res.json({ auditLog });
  }),
);
