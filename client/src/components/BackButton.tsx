import { useNavigate } from "react-router-dom";
import { ArrowLeft } from "lucide-react";

/**
 * Back button for inner pages. Uses history when available so the
 * user returns to wherever they came from; falls back to `fallback`
 * (e.g. "/tenancies") when the page was opened directly.
 */
export default function BackButton({ fallback = "/tenancies" }: { fallback?: string }) {
  const navigate = useNavigate();
  return (
    <button
      onClick={() => {
        // history.state.idx > 0 means there's an in-app page behind us.
        if (window.history.state && window.history.state.idx > 0) navigate(-1);
        else navigate(fallback);
      }}
      className="inline-flex items-center gap-1.5 text-sm font-semibold text-navy-soft hover:text-navy mb-4"
    >
      <ArrowLeft size={16} /> Back
    </button>
  );
}
