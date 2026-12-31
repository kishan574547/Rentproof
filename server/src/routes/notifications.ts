import { Router } from "express";
import { getDb } from "../lib/firebase";
import { asyncHandler } from "../lib/asyncHandler";
import { requireAuth } from "../middleware/auth";
import type { Notification } from "@rentproof/shared";

export const notificationsRouter = Router();

const uid = (req: { user?: { uid: string } }) => req.user!.uid;

/**
 * GET /api/notifications
 * Get notifications for the current user (sorted server-side without requiring a composite index)
 */
notificationsRouter.get(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const db = getDb();
    const snap = await db.collection("notifications").where("userId", "==", uid(req)).get();

    const notifications = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }) as Notification & { id: string })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 50);

    const unreadCount = notifications.filter((n) => !n.read).length;
    res.json({ notifications, unreadCount });
  }),
);

/**
 * POST /api/notifications/:id/read
 * Mark a notification as read
 */
notificationsRouter.post(
  "/:id/read",
  requireAuth,
  asyncHandler(async (req, res) => {
    const db = getDb();
    const snap = await db.collection("notifications").doc(req.params.id).get();

    if (!snap.exists) {
      return res.status(404).json({ error: "Notification not found", code: "NOT_FOUND" });
    }

    const notification = snap.data() as Notification | undefined;
    if (!notification || notification.userId !== uid(req)) {
      return res.status(403).json({ error: "Not your notification", code: "FORBIDDEN" });
    }

    await db.collection("notifications").doc(req.params.id).update({
      read: true,
      readAt: new Date().toISOString(),
    });

    res.json({ ok: true });
  }),
);

/**
 * POST /api/notifications/read-all
 * Mark all notifications for the current user as read
 */
notificationsRouter.post(
  "/read-all",
  requireAuth,
  asyncHandler(async (req, res) => {
    const db = getDb();
    const snap = await db.collection("notifications").where("userId", "==", uid(req)).get();
    const unread = snap.docs.filter((d) => !d.data().read);
    if (unread.length > 0) {
      const now = new Date().toISOString();
      const batch = db.batch();
      unread.forEach((d) => batch.update(d.ref, { read: true, readAt: now }));
      await batch.commit();
    }
    res.json({ ok: true, updated: unread.length });
  }),
);
