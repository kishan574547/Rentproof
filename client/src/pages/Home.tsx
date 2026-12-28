import { Suspense, lazy, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Camera, ArrowLeftRight, FileCheck, ShieldCheck } from "lucide-react";

// The 3D scene is lazy-loaded so it never blocks first paint.
const Home3D = lazy(() => import("../components/Home3D"));

/** True only when we can actually show WebGL 3D: not reduced-motion, not a small phone. */
function useCanShow3D() {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const small = window.matchMedia("(max-width: 640px)").matches;
    let webgl = false;
    try {
      const c = document.createElement("canvas");
      webgl = Boolean(c.getContext("webgl2") ?? c.getContext("webgl"));
    } catch {
      webgl = false;
    }
    setOk(!reduced && !small && webgl);
  }, []);
  return ok;
}

/** Draggable before/after slider — labelled as an example, not real data. */
function CompareSlider() {
  const [pos, setPos] = useState(50);
  const ref = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  const update = (clientX: number) => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    setPos(Math.min(100, Math.max(0, ((clientX - rect.left) / rect.width) * 100)));
  };

  return (
    <div
      ref={ref}
      className="relative rounded-2xl overflow-hidden aspect-[4/3] bg-navy/10 cursor-ew-resize touch-none select-none"
      onPointerDown={(e) => {
        dragging.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        update(e.clientX);
      }}
      onPointerMove={(e) => dragging.current && update(e.clientX)}
      onPointerUp={() => (dragging.current = false)}
      role="slider"
      aria-label="Example comparison slider — drag to compare"
      aria-valuenow={Math.round(pos)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      {/* Move-out ("after") — full background */}
      <img src="/img/compare-out.webp" alt="Example room at move-out" className="absolute inset-0 w-full h-full object-cover" />
      {/* Move-in ("before") — clipped to the left of the divider */}
      <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}>
        <img src="/img/compare-in.webp" alt="Example room at move-in" className="w-full h-full object-cover" />
      </div>

      <span className="absolute top-3 left-3 rounded-full bg-navy/80 text-white text-xs font-semibold px-3 py-1">
        Move-in · example
      </span>
      <span className="absolute top-3 right-3 rounded-full bg-coral/90 text-white text-xs font-semibold px-3 py-1">
        Move-out · example
      </span>

      {/* Divider */}
      <div className="absolute inset-y-0 w-0.5 bg-white shadow" style={{ left: `${pos}%` }} />
      <div
        className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-9 h-9 rounded-full bg-white shadow-lg grid place-items-center text-navy"
        style={{ left: `${pos}%` }}
      >
        <ArrowLeftRight size={15} />
      </div>
    </div>
  );
}

const steps = [
  {
    icon: Camera,
    title: "Agree the move-in condition",
    body: "The tenant photographs every room and item — walls, floors, appliances — with notes. The owner accepts or disputes each one, and the record locks for good.",
  },
  {
    icon: ArrowLeftRight,
    title: "Compare at move-out",
    body: "The same items are photographed again. Both sides see move-in and move-out side by side, so claims are backed by evidence — not memory.",
  },
  {
    icon: FileCheck,
    title: "Settle disputes fairly",
    body: "The owner proposes deductions with reasons; the tenant accepts or disputes each. RentProof shows the balance and generates a PDF summary.",
  },
];

export default function Home() {
  const can3D = useCanShow3D();

  return (
    <main className="min-h-screen bg-bg text-navy">
      {/* Header */}
      <header className="max-w-6xl mx-auto px-6 py-5 flex items-center justify-between">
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

      {/* Hero */}
      <section className="max-w-6xl mx-auto px-6 pt-10 pb-16 grid lg:grid-cols-2 gap-10 items-center">
        <div>
          <p className="text-teal font-semibold tracking-wide uppercase text-sm">
            Deposit evidence, minus the arguments
          </p>
          <h1 className="font-display font-bold text-4xl sm:text-5xl mt-3 leading-tight">
            Prove what the room looked like
            <br />
            <span className="text-teal">on day one.</span>
          </h1>
          <p className="mt-5 text-navy-soft max-w-md">
            RentProof records the agreed move-in condition with photos, compares it at move-out,
            and tracks every deduction dispute — ending in a clear settlement summary.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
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
          <p className="mt-4 flex items-center gap-1.5 text-xs text-navy-soft/70">
            <ShieldCheck size={13} className="text-teal" />
            Never moves money · not legal advice · your data stays private
          </p>
        </div>

        {/* 3D room — lazy; photo fallback for reduced motion / weak devices */}
        <div className="relative h-[380px] sm:h-[440px] rounded-3xl overflow-hidden bg-gradient-to-b from-[#dfe9f5] to-[#f7f9fc]">
          {can3D ? (
            <Suspense
              fallback={
                <img src="/img/hero-room.webp" alt="A real, softly lit room" className="absolute inset-0 w-full h-full object-cover" />
              }
            >
              <Home3D />
            </Suspense>
          ) : (
            <>
              <img
                src="/img/hero-room.webp"
                alt="A real, softly lit room"
                className="absolute inset-0 w-full h-full object-cover"
              />
              <span className="absolute bottom-3 left-3 rounded-full bg-white/80 text-navy-soft text-[11px] font-semibold px-3 py-1">
                Photo — 3D preview unavailable on this device
              </span>
            </>
          )}
        </div>
      </section>

      {/* Comparison slider */}
      <section className="max-w-6xl mx-auto px-6 pb-20">
        <div className="max-w-3xl mx-auto">
          <h2 className="font-display font-bold text-2xl sm:text-3xl text-center">
            Same room. Two honest records.
          </h2>
          <p className="text-center text-navy-soft text-sm mt-2 mb-6">
            Drag the slider — this is an example, not real user data.
          </p>
          <CompareSlider />
        </div>
      </section>

      {/* How it works */}
      <section className="bg-white border-y border-navy/10">
        <div className="max-w-6xl mx-auto px-6 py-16">
          <h2 className="font-display font-bold text-2xl sm:text-3xl text-center">How it works</h2>
          <div className="grid sm:grid-cols-3 gap-6 mt-10">
            {steps.map((s, i) => (
              <div
                key={s.title}
                className="rounded-2xl border border-navy/10 p-6 hover:shadow-md hover:-translate-y-0.5 transition-all"
              >
                <div className="w-11 h-11 rounded-xl bg-teal-soft text-teal grid place-items-center mb-4">
                  <s.icon size={20} />
                </div>
                <p className="text-xs font-bold text-gold">STEP {i + 1}</p>
                <h3 className="font-display font-semibold text-lg mt-1">{s.title}</h3>
                <p className="text-sm text-navy-soft mt-2 leading-relaxed">{s.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="max-w-6xl mx-auto px-6 py-10 text-center">
        <p className="text-xs text-navy-soft/70 max-w-xl mx-auto">
          RentProof is an evidence and record-keeping tool for rental deposits. It never transfers
          money, holds no funds, and is not legal advice. Photos: Pexels (free license) · 3D models:
          Poly Haven (CC0).
        </p>
        <div className="flex justify-center gap-5 mt-4 text-sm font-semibold">
          <Link to="/login" className="text-navy-soft hover:text-teal">Log in</Link>
          <Link to="/signup" className="text-navy-soft hover:text-teal">Sign up</Link>
        </div>
      </footer>
    </main>
  );
}
