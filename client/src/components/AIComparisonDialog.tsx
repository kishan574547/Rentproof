import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Sparkles, AlertTriangle, X, ArrowLeftRight } from "lucide-react";
import Button from "./ui/Button";
import Card from "./ui/Card";
import { api, ApiClientError } from "../lib/api";
import type { ChecklistPhoto } from "../lib/types";
import type { AIComparisonSuggestion } from "@rentproof/shared";

interface AIComparisonDialogProps {
  moveInPhotos: ChecklistPhoto[];
  moveOutPhotos: ChecklistPhoto[];
  itemName: string;
  tenancyId: string;
  aiConfigured: boolean;
  onResult: (result: AIComparisonSuggestion) => void;
  onSwitchToManual: () => void;
  onCancel: () => void;
}

export default function AIComparisonDialog({
  moveInPhotos,
  moveOutPhotos,
  itemName,
  tenancyId,
  aiConfigured,
  onResult,
  onSwitchToManual,
  onCancel,
}: AIComparisonDialogProps) {
  const [selectedInId, setSelectedInId] = useState(moveInPhotos[0]?.id ?? "");
  const [selectedOutId, setSelectedOutId] = useState(moveOutPhotos[0]?.id ?? "");
  const [consented, setConsented] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(!aiConfigured ? "AI is not set up yet" : null);

  const handleCompare = async () => {
    if (!consented || !selectedInId || !selectedOutId) return;
    setLoading(true);
    setError(null);

    try {
      const data = await api<{ result: AIComparisonSuggestion }>(`/tenancies/${tenancyId}/compare`, {
        method: "POST",
        body: {
          moveInPhotoId: selectedInId,
          moveOutPhotoId: selectedOutId,
          consent: true,
        },
      });
      onResult(data.result);
    } catch (e) {
      if (e instanceof ApiClientError) {
        if (e.code === "AI_NOT_CONFIGURED") {
          setError("AI is not set up yet");
        } else {
          setError(e.message);
        }
      } else {
        setError("Comparison failed. Your data is safe — try again or compare manually.");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 bg-navy/80 z-50 flex items-center justify-center p-4"
    >
      <motion.div
        initial={{ scale: 0.95, y: 20 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.95, y: 20 }}
        className="w-full max-w-md"
      >
        <Card className="p-6" noHover>
          <div className="flex items-start justify-between mb-4">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-lg bg-gold/20 grid place-items-center shrink-0">
                <Sparkles size={20} className="text-gold" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-display font-semibold text-navy">Compare with AI</h3>
                  <span className="rounded-full bg-gold/20 text-navy text-[10px] font-bold px-2 py-0.5 uppercase">
                    AI suggestion
                  </span>
                </div>
                <p className="text-xs text-navy-soft">Item: “{itemName}”</p>
              </div>
            </div>
            <button onClick={onCancel} className="text-navy-soft hover:text-navy" aria-label="Close">
              <X size={20} />
            </button>
          </div>

          <div className="space-y-4">
            <div className="bg-gold/10 border border-gold/30 rounded-xl p-3 text-xs text-navy space-y-1">
              <p>
                <strong>AI suggestion only:</strong> AI compares the accepted move-in media with your move-out media
                (extracting frames from videos automatically).
              </p>
              <p className="text-navy-soft">
                AI never invents damage and cannot accept, dispute, price deductions, or decide fault.
              </p>
            </div>

            {moveInPhotos.length > 1 && (
              <div>
                <label className="block text-xs font-semibold text-navy mb-1">Move-in media</label>
                <select
                  value={selectedInId}
                  onChange={(e) => setSelectedInId(e.target.value)}
                  className="w-full rounded-xl border border-navy/15 px-3 py-2 text-xs bg-white"
                >
                  {moveInPhotos.map((p, i) => (
                    <option key={p.id} value={p.id}>
                      Move-in #{i + 1} ({p.contentType?.startsWith("video/") ? "Video" : "Photo"})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {moveOutPhotos.length > 1 && (
              <div>
                <label className="block text-xs font-semibold text-navy mb-1">Move-out media</label>
                <select
                  value={selectedOutId}
                  onChange={(e) => setSelectedOutId(e.target.value)}
                  className="w-full rounded-xl border border-navy/15 px-3 py-2 text-xs bg-white"
                >
                  {moveOutPhotos.map((p, i) => (
                    <option key={p.id} value={p.id}>
                      Move-out #{i + 1} ({p.contentType?.startsWith("video/") ? "Video" : "Photo"})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={consented}
                onChange={(e) => setConsented(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded border-navy/20 text-teal focus:ring-teal"
              />
              <span className="text-xs text-navy leading-relaxed">
                I consent to sending this item's move-in and move-out media for AI comparison, and understand the
                output is an <strong>AI suggestion</strong> that both sides still review manually.
              </span>
            </label>

            <AnimatePresence>
              {error && (
                <motion.div
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="flex flex-col gap-2 text-xs text-coral bg-coral-soft rounded-xl p-3 border border-coral/20"
                >
                  <div className="flex items-start gap-2">
                    <AlertTriangle size={15} className="shrink-0 mt-0.5" />
                    <span className="font-semibold">{error}</span>
                  </div>
                  <button
                    type="button"
                    onClick={onSwitchToManual}
                    className="self-start inline-flex items-center gap-1 rounded-lg bg-white text-navy px-2.5 py-1 font-semibold border border-navy/15 hover:border-teal"
                  >
                    <ArrowLeftRight size={12} /> Compare manually instead
                  </button>
                </motion.div>
              )}
            </AnimatePresence>

            <div className="flex gap-2.5 pt-1">
              <Button variant="secondary" onClick={onCancel} disabled={loading}>
                Cancel
              </Button>
              <Button
                onClick={handleCompare}
                disabled={!consented || loading || !aiConfigured}
                loading={loading}
                className="flex-1"
              >
                {loading ? "Comparing…" : "Compare with AI"}
              </Button>
            </div>
          </div>
        </Card>
      </motion.div>
    </motion.div>
  );
}
