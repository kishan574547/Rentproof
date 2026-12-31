import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Loader2, RefreshCw } from "lucide-react";
import { subscribeServerWake, retryWakeServer, type ServerWakeState } from "../lib/api";

/**
 * Global banner shown automatically when the free-tier Render backend
 * takes > 3.5s to respond or returns a cold-start gateway error.
 */
export default function ServerWakeBanner() {
  const [state, setState] = useState<ServerWakeState>({
    waking: false,
    retrying: false,
    failed: false,
  });

  useEffect(() => subscribeServerWake(setState), []);

  const onRetry = async () => {
    const ok = await retryWakeServer();
    if (ok) {
      window.location.reload();
    }
  };

  return (
    <AnimatePresence>
      {state.waking && (
        <motion.div
          role="status"
          aria-live="polite"
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -20 }}
          className="fixed top-0 inset-x-0 z-50 bg-navy text-white px-4 py-2.5 shadow-lg border-b border-gold/30"
        >
          <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm">
            <div className="flex items-center gap-2.5">
              <Loader2 size={16} className="text-gold animate-spin shrink-0" />
              <span>
                <strong>Server is waking up…</strong> Free Render hosting can take 30–50 seconds after idle.
              </span>
            </div>
            <button
              type="button"
              onClick={() => void onRetry()}
              disabled={state.retrying}
              className="inline-flex items-center gap-1.5 rounded-lg bg-gold text-navy font-semibold px-3 py-1 text-xs hover:bg-gold/90 disabled:opacity-60 transition-colors"
            >
              <RefreshCw size={13} className={state.retrying ? "animate-spin" : ""} />
              {state.retrying ? "Checking…" : "Retry"}
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
