import { Link } from "react-router-dom";

export default function Home() {
  return (
    <main className="min-h-screen bg-bg text-navy">
      <header className="max-w-5xl mx-auto px-6 py-5 flex items-center justify-between">
        <span className="flex items-center gap-2">
          <span className="w-8 h-8 rounded-lg bg-navy text-gold grid place-items-center font-display font-bold">
            R
          </span>
          <span className="font-display font-bold text-lg">RentProof</span>
        </span>
        <nav className="flex items-center gap-4 text-sm font-semibold">
          <Link to="/login" className="text-navy-soft hover:text-navy">Log in</Link>
          <Link
            to="/signup"
            className="rounded-xl bg-teal text-white px-4 py-2 hover:bg-teal/90 transition-colors"
          >
            Sign up
          </Link>
        </nav>
      </header>

      <section className="max-w-5xl mx-auto px-6 pt-16 pb-20 text-center">
        <p className="text-teal font-semibold tracking-wide uppercase text-sm">
          Deposit evidence, minus the arguments
        </p>
        <h1 className="font-display font-bold text-4xl sm:text-5xl mt-3 leading-tight">
          Prove what the room looked like
          <br />
          <span className="text-teal">on day one.</span>
        </h1>
        <p className="mt-5 text-navy-soft max-w-xl mx-auto">
          RentProof records the agreed move-in condition with photos, compares it at move-out,
          and tracks every deduction dispute — with a clear settlement summary at the end.
        </p>
        <div className="mt-8 flex items-center justify-center gap-3">
          <Link
            to="/signup"
            className="rounded-xl bg-navy text-white font-semibold px-6 py-3 text-sm hover:bg-navy-soft transition-colors"
          >
            Start a tenancy
          </Link>
          <Link
            to="/login"
            className="rounded-xl border border-navy/20 text-navy font-semibold px-6 py-3 text-sm hover:border-teal hover:text-teal transition-colors"
          >
            I have an invite
          </Link>
        </div>
        <p className="mt-4 text-xs text-navy-soft/70">
          RentProof tracks evidence only — it never moves money and is not legal advice.
        </p>
      </section>
    </main>
  );
}
