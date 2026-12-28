import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ApiClientError } from "../lib/api";
import { useAuth } from "../auth/AuthContext";

export default function Signup() {
  const { signup } = useAuth();
  const navigate = useNavigate();
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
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
      navigate("/tenancies");
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Sign-up failed — try again");
    } finally {
      setBusy(false);
    }
  };

  const input =
    "w-full rounded-xl border border-navy/15 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal";
  const label = "block text-sm font-semibold text-navy mb-1";

  return (
    <main className="min-h-screen bg-bg flex items-center justify-center px-6 py-10">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <span className="inline-grid place-items-center w-12 h-12 rounded-2xl bg-navy text-gold font-display font-bold text-xl">
            R
          </span>
          <h1 className="font-display font-bold text-2xl text-navy mt-3">Create your account</h1>
          <p className="text-navy-soft text-sm mt-1">Free — no card needed</p>
        </div>

        <form onSubmit={onSubmit} className="bg-white rounded-2xl shadow-sm border border-navy/10 p-6 space-y-4">
          {error && (
            <p className="text-sm text-coral bg-coral-soft rounded-lg px-3 py-2">{error}</p>
          )}
          <div>
            <label className={label} htmlFor="name">Your name</label>
            <input id="name" required value={displayName} onChange={(e) => setDisplayName(e.target.value)} className={input} />
          </div>
          <div>
            <label className={label} htmlFor="email">Email</label>
            <input id="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={input} />
          </div>
          <div>
            <label className={label} htmlFor="password">Password</label>
            <input id="password" type="password" required minLength={8} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className={input} />
            <p className="text-xs text-navy-soft/70 mt-1">At least 8 characters.</p>
          </div>
          <div>
            <label className={label} htmlFor="confirm">Confirm password</label>
            <input id="confirm" type="password" required autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} className={input} />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-teal text-white font-semibold py-2.5 text-sm hover:bg-teal/90 disabled:opacity-60 transition-colors"
          >
            {busy ? "Creating account…" : "Sign up"}
          </button>
        </form>

        <p className="text-center text-sm text-navy-soft mt-4">
          Already have an account?{" "}
          <Link to="/login" className="text-teal font-semibold hover:underline">Log in</Link>
        </p>
      </div>
    </main>
  );
}
