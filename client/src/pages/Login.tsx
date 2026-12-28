import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ApiClientError } from "../lib/api";
import { useAuth } from "../auth/AuthContext";

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await login(email, password);
      navigate("/tenancies");
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Login failed — try again");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="min-h-screen bg-bg flex items-center justify-center px-6">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <span className="inline-grid place-items-center w-12 h-12 rounded-2xl bg-navy text-gold font-display font-bold text-xl">
            R
          </span>
          <h1 className="font-display font-bold text-2xl text-navy mt-3">Welcome back</h1>
          <p className="text-navy-soft text-sm mt-1">Log in to your RentProof account</p>
        </div>

        <form onSubmit={onSubmit} className="bg-white rounded-2xl shadow-sm border border-navy/10 p-6 space-y-4">
          {error && (
            <p className="text-sm text-coral bg-coral-soft rounded-lg px-3 py-2">{error}</p>
          )}
          <div>
            <label className="block text-sm font-semibold text-navy mb-1" htmlFor="email">
              Email
            </label>
            <input
              id="email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-xl border border-navy/15 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal"
            />
          </div>
          <div>
            <label className="block text-sm font-semibold text-navy mb-1" htmlFor="password">
              Password
            </label>
            <input
              id="password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-xl border border-navy/15 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-teal text-white font-semibold py-2.5 text-sm hover:bg-teal/90 disabled:opacity-60 transition-colors"
          >
            {busy ? "Logging in…" : "Log in"}
          </button>
        </form>

        <div className="flex justify-between mt-4 text-sm">
          <Link to="/forgot-password" className="text-teal font-semibold hover:underline">
            Forgot password?
          </Link>
          <Link to="/signup" className="text-navy-soft font-semibold hover:underline">
            Create account
          </Link>
        </div>
      </div>
    </main>
  );
}
