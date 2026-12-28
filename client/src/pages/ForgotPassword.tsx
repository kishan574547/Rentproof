import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { CheckCircle, Mail } from "lucide-react";
import { api, ApiClientError } from "../lib/api";
import AuthSplitLayout from "../components/AuthSplitLayout";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.trim()) {
      setError("Please enter your email address");
      return;
    }
    setBusy(true);
    try {
      await api("/auth/password-reset", { method: "POST", body: { email } });
      setSent(true);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Something went wrong — try again");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthSplitLayout
      panelTitle="Reset your password"
      panelSubtitle="We'll send you a secure link to get back into your account."
    >
      {sent ? (
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="text-center space-y-4"
        >
          <motion.div
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ delay: 0.2, type: "spring", stiffness: 200 }}
            className="w-16 h-16 rounded-full bg-teal-soft grid place-items-center mx-auto"
          >
            <CheckCircle size={32} className="text-teal" />
          </motion.div>
          <div>
            <h2 className="font-display font-bold text-xl text-navy mb-2">Check your inbox</h2>
            <p className="text-sm text-navy-soft">
              If an account exists for <span className="font-semibold text-navy">{email}</span>, a reset link is on its way.
            </p>
          </div>
          <Link
            to="/login"
            className="inline-flex items-center gap-2 text-teal font-semibold hover:underline text-sm mt-4"
          >
            <Mail size={16} />
            Back to log in
          </Link>
        </motion.div>
      ) : (
        <>
          <div className="mb-6">
            <h2 className="font-display font-bold text-2xl text-navy mb-1">Forgot password?</h2>
            <p className="text-sm text-navy-soft">Enter your email and we'll send you a reset link.</p>
          </div>

          <form onSubmit={onSubmit} noValidate className="space-y-5">
            <AnimatePresence>
              {error && (
                <motion.div
                  initial={{ opacity: 0, y: -10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  className="text-sm text-coral bg-coral-soft rounded-lg px-4 py-3 border border-coral/20"
                >
                  {error}
                </motion.div>
              )}
            </AnimatePresence>

            <div>
              <label className="block text-sm font-semibold text-navy mb-1.5" htmlFor="email">
                Email
              </label>
              <input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-xl border border-navy/15 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal focus:border-teal transition-all"
              />
            </div>

            <motion.button
              type="submit"
              disabled={busy}
              whileTap={{ scale: 0.98 }}
              className="w-full rounded-xl bg-teal text-white font-semibold py-3 text-sm hover:bg-teal/90 disabled:opacity-60 disabled:cursor-not-allowed transition-all shadow-sm hover:shadow-md"
            >
              {busy ? (
                <span className="flex items-center justify-center gap-2">
                  <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                  </svg>
                  Sending…
                </span>
              ) : (
                "Send reset link"
              )}
            </motion.button>
          </form>

          <p className="text-center text-sm mt-6">
            <Link to="/login" className="text-navy-soft font-semibold hover:underline">
              Back to log in
            </Link>
          </p>
        </>
      )}
    </AuthSplitLayout>
  );
}
