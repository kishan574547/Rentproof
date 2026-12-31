import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { ApiClientError } from "../lib/api";
import { useAuth } from "../auth/AuthContext";
import AuthSplitLayout from "../components/AuthSplitLayout";
import PasswordInput from "../components/PasswordInput";
import PasswordStrength from "../components/PasswordStrength";

function safeRedirectTarget(state: unknown): string {
  const from = (state as { from?: { pathname?: string; search?: string; hash?: string } } | null)?.from;
  const pathname = from?.pathname;
  if (pathname && pathname.startsWith("/") && !pathname.startsWith("//")) {
    return `${pathname}${from?.search ?? ""}${from?.hash ?? ""}`;
  }
  const pendingToken = sessionStorage.getItem("rp_pending_invite_token");
  if (pendingToken) {
    return `/invite#${encodeURIComponent(pendingToken)}`;
  }
  return "/tenancies";
}

export default function Signup() {
  const { signup } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const destination = safeRedirectTarget(location.state);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!displayName.trim() || !email.trim() || !password || !confirm) {
      setError("Please fill in all fields");
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters");
      return;
    }
    setBusy(true);
    try {
      await signup(email, password, displayName);
      navigate(destination, { replace: true });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Sign-up failed — try again");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthSplitLayout
      panelTitle="Create your account"
      panelSubtitle="Start documenting your rental deposit in minutes. Free, no credit card required."
    >
      <div className="mb-6">
        <h2 className="font-display font-bold text-2xl text-navy mb-1">Sign up</h2>
        <p className="text-sm text-navy-soft">Fill in your details to get started.</p>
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
          <label className="block text-sm font-semibold text-navy mb-1.5" htmlFor="name">
            Your name
          </label>
          <input
            id="name"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="Jane Smith"
            className="w-full rounded-xl border border-navy/15 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal focus:border-teal transition-all"
          />
        </div>

        <div>
          <label className="block text-sm font-semibold text-navy mb-1.5" htmlFor="email">
            Email
          </label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="w-full rounded-xl border border-navy/15 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal focus:border-teal transition-all"
          />
        </div>

        <div>
          <PasswordInput
            id="password"
            label="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
          />
          <PasswordStrength password={password} />
        </div>

        <PasswordInput
          id="confirm"
          label="Confirm password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          autoComplete="new-password"
        />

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
              Creating account…
            </span>
          ) : (
            "Sign up"
          )}
        </motion.button>
      </form>

      <p className="text-center text-sm text-navy-soft mt-6">
        Already have an account?{" "}
        <Link to="/login" state={location.state} className="text-teal font-semibold hover:underline">
          Log in
        </Link>
      </p>
    </AuthSplitLayout>
  );
}
