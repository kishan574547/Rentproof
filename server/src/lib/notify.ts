import { getDb } from "./firebase";
import type { Notification } from "@rentproof/shared";

export interface NotifyInput {
  userId?: string | null;
  tenancyId?: string;
  type: Notification["type"];
  title: string;
  message: string;
  actionUrl?: string;
}

/**
 * Creates an in-app notification for a user. Best-effort and non-blocking
 * for missing userIds (e.g. before the second party has joined).
 */
export async function notifyUser(input: NotifyInput): Promise<void> {
  if (!input.userId || !input.userId.trim()) return;
  try {
    const doc: Omit<Notification, "id"> = {
      userId: input.userId,
      tenancyId: input.tenancyId,
      type: input.type,
      title: input.title,
      message: input.message,
      actionUrl: input.actionUrl,
      read: false,
      createdAt: new Date().toISOString(),
    };
    await getDb().collection("notifications").add(doc);
  } catch (err) {
    console.error("Failed to create notification:", err instanceof Error ? err.message : err);
  }
}
