import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api, ApiClientError } from "../lib/api";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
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
    <main className="min-h-screen bg-bg flex items-center justify-center px-6">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <h1 className="font-display font-bold text-2xl text-navy">Reset your password</h1>
          <p className="text-navy-soft text-sm mt-1">
            We'll email you a secure reset link.
          </p>
        </div>

        {sent ? (
          <div className="bg-white rounded-2xl border border-teal/30 p-6 text-center">
            <p className="text-teal font-semibold">Check your inbox</p>
            <p className="text-sm text-navy-soft mt-2">
              If an account exists for {email}, a reset link is on its way.
            </p>
            <Link to="/login" className="inline-block mt-4 text-teal font-semibold hover:underline">
              Back to log in
            </Link>
          </div>
        ) : (
          <form onSubmit={onSubmit} className="bg-white rounded-2xl shadow-sm border border-navy/10 p-6 space-y-4">
            {error && <p className="text-sm text-coral bg-coral-soft rounded-lg px-3 py-2">{error}</p>}
            <div>
              <label className="block text-sm font-semibold text-navy mb-1" htmlFor="email">Email</label>
              <input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl border border-navy/15 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-teal text-white font-semibold py-2.5 text-sm hover:bg-teal/90 disabled:opacity-60 transition-colors"
            >
              {busy ? "Sending…" : "Send reset link"}
            </button>
          </form>
        )}

        {!sent && (
          <p className="text-center text-sm mt-4">
            <Link to="/login" className="text-navy-soft font-semibold hover:underline">Back to log in</Link>
          </p>
        )}
      </div>
    </main>
  );
}
