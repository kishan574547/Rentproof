import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import InnerPageShell from "../components/ui/InnerPageShell";
import Card from "../components/ui/Card";
import Button from "../components/ui/Button";
import LoadingSkeleton from "../components/ui/LoadingSkeleton";
import { api, ApiClientError } from "../lib/api";
import type { Notification } from "@rentproof/shared";
import { Bell, AlertCircle, Info, CheckCircle, AlertTriangle, CheckCheck, ArrowRight } from "lucide-react";

export default function Notifications() {
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState<(Notification & { id: string })[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    api<{ notifications: (Notification & { id: string })[] }>("/notifications")
      .then((data) => setNotifications(data.notifications))
      .catch((e) => setError(e instanceof ApiClientError ? e.message : "Could not load notifications"))
      .finally(() => setLoading(false));
  }, []);

  const markAsRead = async (notif: Notification & { id: string }) => {
    if (!notif.read) {
      try {
        await api(`/notifications/${notif.id}/read`, { method: "POST" });
        setNotifications((prev) =>
          prev.map((n) => (n.id === notif.id ? { ...n, read: true, readAt: new Date().toISOString() } : n)),
        );
        window.dispatchEvent(new Event("rp:notifications-updated"));
      } catch {
        // Keep navigation responsive even if read-receipt lags
      }
    }
    if (notif.actionUrl) {
      navigate(notif.actionUrl);
    }
  };

  const markAllRead = async () => {
    setMarkingAll(true);
    try {
      await api("/notifications/read-all", { method: "POST" });
      const now = new Date().toISOString();
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true, readAt: n.readAt ?? now })));
      setNotice("All notifications marked as read.");
      window.dispatchEvent(new Event("rp:notifications-updated"));
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : "Could not mark notifications as read");
    } finally {
      setMarkingAll(false);
    }
  };

  const getIcon = (type: string) => {
    switch (type) {
      case "success":
        return <CheckCircle size={20} className="text-teal" />;
      case "warning":
        return <AlertTriangle size={20} className="text-gold" />;
      case "alert":
        return <AlertCircle size={20} className="text-coral" />;
      default:
        return <Info size={20} className="text-navy" />;
    }
  };

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <InnerPageShell
      title="Notifications"
      subtitle="In-app updates on invites, move-in reviews, comparisons, and deductions."
      actions={
        unreadCount > 0 ? (
          <Button size="sm" variant="secondary" onClick={markAllRead} loading={markingAll}>
            <span className="inline-flex items-center gap-1.5">
              <CheckCheck size={15} /> Mark all read ({unreadCount})
            </span>
          </Button>
        ) : undefined
      }
    >
      <div className="max-w-2xl space-y-4">
        <AnimatePresence>
          {notice && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="rounded-xl bg-teal-soft border border-teal/25 px-4 py-3 text-sm text-teal font-medium rp-tilt-card"
            >
              {notice}
            </motion.div>
          )}
        </AnimatePresence>

        {error && (
          <div className="rounded-xl bg-coral-soft border border-coral/25 px-4 py-3 text-sm text-coral flex items-center gap-2">
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}

        {loading ? (
          <>
            <LoadingSkeleton className="h-20" />
            <LoadingSkeleton className="h-20" />
            <LoadingSkeleton className="h-20" />
          </>
        ) : notifications.length === 0 && !error ? (
          <Card className="p-10 text-center">
            <Bell size={44} className="text-navy/20 mx-auto mb-3" />
            <p className="font-display font-semibold text-navy">No notifications yet</p>
            <p className="text-sm text-navy-soft mt-1">
              You'll be notified here when your counterparty joins, submits a checklist, responds to reviews, or
              proposes deductions.
            </p>
          </Card>
        ) : (
          notifications.map((notif, idx) => (
            <motion.div
              key={notif.id}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: idx * 0.03 }}
            >
              <Card
                className={`p-4 cursor-pointer transition-colors ${
                  !notif.read ? "border-l-4 border-l-teal bg-teal-soft/20" : ""
                }`}
                onClick={() => void markAsRead(notif)}
              >
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-lg bg-navy/5 grid place-items-center shrink-0">
                    {getIcon(notif.type)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold text-navy text-sm">{notif.title}</p>
                      {!notif.read && (
                        <span className="rounded-full bg-teal text-white text-[10px] font-bold px-2 py-0.5 shrink-0">
                          New
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-navy-soft mt-1">{notif.message}</p>
                    <div className="flex items-center justify-between mt-2">
                      <p className="text-xs text-navy-soft/60">
                        {new Date(notif.createdAt).toLocaleString()}
                      </p>
                      {notif.actionUrl && (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-teal">
                          Open <ArrowRight size={12} />
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </Card>
            </motion.div>
          ))
        )}
      </div>
    </InnerPageShell>
  );
}
