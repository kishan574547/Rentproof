import { useEffect, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowLeft } from "lucide-react";
import Button from "./Button";

interface InnerPageShellProps {
  children: React.ReactNode;
  maxWidth?: string;
  title?: string;
  subtitle?: string;
  actions?: React.ReactNode;
  hasUnsavedChanges?: boolean;
}

export default function InnerPageShell({
  children,
  maxWidth = "max-w-6xl",
  title,
  subtitle,
  actions,
  hasUnsavedChanges = false,
}: InnerPageShellProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const [showWarning, setShowWarning] = useState(false);

  // Warn before leaving if there are unsaved changes
  useEffect(() => {
    if (!hasUnsavedChanges) return;

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [hasUnsavedChanges]);

  const handleBack = () => {
    if (hasUnsavedChanges) {
      setShowWarning(true);
    } else {
      goBack();
    }
  };

  const goBack = () => {
    // If we have history within the app, go back; otherwise fallback
    if (location.key !== "default") {
      navigate(-1);
    } else {
      // Fallback: go to dashboard if signed in, else home
      navigate("/tenancies");
    }
  };

  const confirmLeave = () => {
    setShowWarning(false);
    goBack();
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.22 }}
      className={`mx-auto py-1 sm:py-2 ${maxWidth}`}
    >
      {/* Back button */}
      <motion.button
        type="button"
        onClick={handleBack}
        whileHover={{ x: -2 }}
        transition={{ duration: 0.15 }}
        className="mb-4 inline-flex items-center gap-1.5 rounded-lg px-2 py-1 -ml-2 text-sm font-semibold text-navy-soft hover:text-navy hover:bg-navy/5 transition-colors"
      >
        <ArrowLeft size={16} />
        Back
      </motion.button>

      {/* Page header */}
      {(title || subtitle || actions) && (
        <motion.div
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
          className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
        >
          <div>
            {title && <h1 className="font-display font-bold text-2xl sm:text-3xl text-navy">{title}</h1>}
            {subtitle && <p className="mt-1 text-sm text-navy-soft">{subtitle}</p>}
          </div>
          {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
        </motion.div>
      )}

      {children}

      {/* Unsaved changes warning modal */}
      {showWarning && (
        <div className="fixed inset-0 bg-navy/50 flex items-center justify-center z-50 p-4">
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-white rounded-2xl p-6 max-w-sm w-full shadow-xl"
          >
            <h2 className="font-display font-bold text-lg text-navy mb-2">Unsaved changes</h2>
            <p className="text-sm text-navy-soft mb-6">You have unsaved changes. Are you sure you want to leave?</p>
            <div className="flex gap-3">
              <Button variant="secondary" onClick={() => setShowWarning(false)}>
                Stay
              </Button>
              <Button variant="danger" onClick={confirmLeave}>
                Leave anyway
              </Button>
            </div>
          </motion.div>
        </div>
      )}
    </motion.div>
  );
}
