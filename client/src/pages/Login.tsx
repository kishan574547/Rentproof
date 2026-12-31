import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { ApiClientError } from "../lib/api";
import { useAuth } from "../auth/AuthContext";
import AuthSplitLayout from "../components/AuthSplitLayout";
import PasswordInput from "../components/PasswordInput";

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

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const destination = safeRedirectTarget(location.state);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password.trim()) {
      setError("Please enter your email and password");
      return;
    }
    setBusy(true);
    try {
      await login(email, password);
      navigate(destination, { replace: true });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Login failed — try again");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthSplitLayout
      panelTitle="Welcome back"
      panelSubtitle="Log in to continue documenting your rental deposit evidence."
    >
      <div className="mb-6">
        <h2 className="font-display font-bold text-2xl text-navy mb-1">Log in</h2>
        <p className="text-sm text-navy-soft">Enter your credentials to access your account.</p>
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
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="w-full rounded-xl border border-navy/15 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal focus:border-teal transition-all"
          />
        </div>

        <PasswordInput
          id="password"
          label="Password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
        />

        <div className="flex justify-end">
          <Link
            to="/forgot-password"
            className="text-sm text-teal font-semibold hover:underline"
          >
            Forgot password
          </Link>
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
              Logging in…
            </span>
          ) : (
            "Log in"
          )}
        </motion.button>
      </form>

      <p className="text-center text-sm text-navy-soft mt-6">
        Don't have an account?{" "}
        <Link to="/signup" state={location.state} className="text-teal font-semibold hover:underline">
          Sign up
        </Link>
      </p>
    </AuthSplitLayout>
  );
}
