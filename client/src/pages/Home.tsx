import { Component, Suspense, lazy, useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Camera, ArrowLeftRight, FileCheck, ShieldCheck, Home as HomeIcon, CheckCircle, ChevronDown, ChevronUp } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import ScrollReveal from "../components/ui/ScrollReveal";
import Card from "../components/ui/Card";
import Button from "../components/ui/Button";

const Home3D = lazy(() => import("../components/Home3D"));

class Scene3DErrorBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { hasError: boolean }> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    return this.state.hasError ? this.props.fallback : this.props.children;
  }
}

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
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") setPos((p) => Math.max(0, p - 4));
        if (e.key === "ArrowRight") setPos((p) => Math.min(100, p + 4));
      }}
      tabIndex={0}
      role="slider"
      aria-label="Example comparison slider — drag to compare"
      aria-valuenow={Math.round(pos)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      {/* ONE photo, both sides — the move-out side adds labelled example damage marks */}
      <img src="/img/compare-in.webp" alt="Example room — same photo shown on both sides of the comparison" className="absolute inset-0 w-full h-full object-cover" />
      {/* Move-in ("before") — clipped to the left of the divider, clean */}
      <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}>
        <img src="/img/compare-in.webp" alt="" aria-hidden="true" className="w-full h-full object-cover" />
      </div>

      {/* Labelled example damage marks — only visible on the move-out side */}
      <div className="absolute inset-0 pointer-events-none" style={{ clipPath: `inset(0 0 0 ${pos}%)` }}>
        {/* Wall scuff */}
        <div className="absolute top-[22%] right-[30%] flex flex-col items-center gap-1">
          <div className="w-14 h-2 rounded-full bg-coral/50 rotate-[-8deg]" />
          <span className="rounded-full bg-navy/85 text-white text-[10px] font-bold px-2 py-0.5 whitespace-nowrap">
            Scuff mark · example
          </span>
        </div>
        {/* Floor stain */}
        <div className="absolute bottom-[18%] right-[22%] flex flex-col items-center gap-1">
          <div className="w-10 h-10 rounded-[45%] bg-coral/40 blur-[2px]" />
          <span className="rounded-full bg-navy/85 text-white text-[10px] font-bold px-2 py-0.5 whitespace-nowrap">
            Stain · example
          </span>
        </div>
        {/* Carpet dent */}
        <div className="absolute bottom-[30%] left-[38%] flex flex-col items-center gap-1">
          <div className="w-8 h-5 rounded-[50%] border-2 border-coral/60 bg-coral/15" />
          <span className="rounded-full bg-navy/85 text-white text-[10px] font-bold px-2 py-0.5 whitespace-nowrap">
            Dent · example
          </span>
        </div>
      </div>

      <span className="absolute top-3 left-3 rounded-full bg-white/85 text-navy text-xs font-semibold px-3 py-1">
        Move-in · example
      </span>
      <span className="absolute top-3 right-3 rounded-full bg-coral text-white text-xs font-semibold px-3 py-1">
        Move-out · example
      </span>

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
  { icon: Camera, title: "Document move-in", body: "The tenant photographs every room and item — walls, floors, appliances — with notes. The owner accepts or disputes each one, and the record locks permanently." },
  { icon: CheckCircle, title: "Owner approval", body: "The owner reviews all move-in photos and either accepts or disputes items. Once approved, the move-in record is locked and cannot be changed." },
  { icon: ArrowLeftRight, title: "Compare at move-out", body: "The same items are photographed again. Both sides see move-in and move-out side by side, with AI assistance to spot differences." },
  { icon: FileCheck, title: "Settle fairly", body: "The owner proposes deductions with reasons; the tenant accepts or disputes each. RentProof tracks every dispute and generates a clear settlement PDF." },
];

const benefits = [
  { title: "For tenants", items: ["Evidence-backed move-in record", "No he-said-she-said at move-out", "Clear PDF for landlord discussions"] },
  { title: "For owners", titleColor: "text-teal", items: ["Agreed condition documented", "Photo evidence for every deduction", "Lower dispute risk"] },
];

const faqs = [
  { q: "Does RentProof move money?", a: "No. RentProof is an evidence and record-keeping tool only. It never holds funds or makes payments." },
  { q: "Is this legal advice?", a: "No. RentProof helps you document evidence, but it's not a substitute for legal advice or your tenancy agreement." },
  { q: "How secure is my data?", a: "Photos are stored as private assets and served only after permission checks. Firestore rules deny all direct client access." },
  { q: "What if we disagree?", a: "RentProof tracks every dispute in writing. Unresolved disputes stay clearly marked in the settlement PDF." },
];

function FAQItem({ q, a }: { q: string; a: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Card className="p-4 cursor-pointer" onClick={() => setOpen(!open)}>
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-semibold text-navy text-sm">{q}</h3>
        {open ? <ChevronUp size={18} className="text-navy-soft flex-shrink-0" /> : <ChevronDown size={18} className="text-navy-soft flex-shrink-0" />}
      </div>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <p className="text-sm text-navy-soft mt-3 leading-relaxed">{a}</p>
          </motion.div>
        )}
      </AnimatePresence>
    </Card>
  );
}

export default function Home() {
  const can3D = useCanShow3D();
  const [sceneReady, setSceneReady] = useState(false);

  return (
    <div className="min-h-screen text-navy">
      {/* Sticky glass navigation */}
      <motion.header
        initial={{ y: -100 }}
        animate={{ y: 0 }}
        className="sticky top-0 z-50 backdrop-blur-md bg-white/70 border-b border-navy/10"
      >
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-lg bg-navy text-gold grid place-items-center font-display font-bold">
              R
            </span>
            <span className="font-display font-bold text-lg">RentProof</span>
          </Link>
          <nav className="flex items-center gap-4 text-sm font-semibold">
            <Link to="/login" className="text-navy-soft hover:text-navy transition-colors">
              Log in
            </Link>
            <Link to="/signup" className="rounded-xl bg-teal text-white px-4 py-2 hover:bg-teal/90 transition-colors">
              Sign up
            </Link>
          </nav>
        </div>
      </motion.header>

      {/* Hero */}
      <section className="max-w-6xl mx-auto px-6 pt-10 pb-16 grid lg:grid-cols-2 gap-10 items-center">
        <ScrollReveal>
          <div>
            <p className="text-teal font-semibold tracking-wide uppercase text-sm">Deposit evidence, minus the arguments</p>
            <motion.h1
              className="font-display font-bold text-4xl sm:text-5xl mt-3 leading-tight"
              initial="hidden"
              animate="show"
              variants={{ hidden: {}, show: { transition: { staggerChildren: 0.12 } } }}
            >
              <motion.span className="block" variants={{ hidden: { opacity: 0, y: 24 }, show: { opacity: 1, y: 0, transition: { duration: 0.4 } } }}>
                Prove what the room looked like
              </motion.span>
              <motion.span className="block text-teal" variants={{ hidden: { opacity: 0, y: 24 }, show: { opacity: 1, y: 0, transition: { duration: 0.4 } } }}>
                on day one.
              </motion.span>
            </motion.h1>
            <p className="mt-5 text-navy-soft max-w-md leading-relaxed">
              RentProof records the agreed move-in condition with photos, compares it at move-out, and tracks every deduction dispute — ending in a clear settlement summary.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link to="/signup">
                <Button size="lg">Start a tenancy</Button>
              </Link>
              <Link to="/login">
                <Button variant="secondary" size="lg">I have an invite</Button>
              </Link>
            </div>
            <p className="mt-4 flex items-center gap-1.5 text-xs text-navy-soft/70">
              <ShieldCheck size={13} className="text-teal" />
              Never moves money · not legal advice · your data stays private
            </p>
          </div>
        </ScrollReveal>

        {/* 3D room with resilient photo fallback */}
        <ScrollReveal delay={0.1}>
          <div className="relative h-[380px] sm:h-[440px] rounded-3xl overflow-hidden bg-gradient-to-b from-[#dfe9f5] to-[#f7f9fc]">
            {(!can3D || !sceneReady) && (
              <img
                src="/img/hero-room.webp"
                alt="A real, softly lit room"
                className="absolute inset-0 w-full h-full object-cover"
              />
            )}
            {can3D ? (
              <Scene3DErrorBoundary
                fallback={
                  <img
                    src="/img/hero-room.webp"
                    alt="A real, softly lit room"
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                }
              >
                <Suspense fallback={null}>
                  <div className={`absolute inset-0 transition-opacity duration-500 ${sceneReady ? "opacity-100" : "opacity-0"}`}>
                    <Home3D onReady={() => setSceneReady(true)} />
                  </div>
                </Suspense>
              </Scene3DErrorBoundary>
            ) : (
              <span className="absolute bottom-3 left-3 rounded-full bg-white/80 text-navy-soft text-[11px] font-semibold px-3 py-1">
                Photo — 3D preview unavailable on this device
              </span>
            )}
          </div>
        </ScrollReveal>
      </section>

      {/* Comparison slider */}
      <section className="max-w-6xl mx-auto px-6 pb-20">
        <ScrollReveal>
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.6 }}
            className="max-w-3xl mx-auto"
          >
            <h2 className="font-display font-bold text-2xl sm:text-3xl text-center">Same room. Two honest records.</h2>
            <p className="text-center text-navy-soft text-sm mt-2 mb-6">Drag the slider — this is an example, not real user data.</p>
            <CompareSlider />
          </motion.div>
        </ScrollReveal>
      </section>

      {/* Connected timeline */}
      <section id="how-it-works" className="bg-white border-y border-navy/10">
        <div className="max-w-6xl mx-auto px-6 py-16">
          <ScrollReveal>
            <h2 className="font-display font-bold text-2xl sm:text-3xl text-center mb-10">How it works</h2>
          </ScrollReveal>
          <div className="relative">
            {/* Connecting line behind the step nodes (desktop) */}
            <motion.div
              initial={{ scaleX: 0 }}
              whileInView={{ scaleX: 1 }}
              viewport={{ once: true }}
              transition={{ duration: 0.8, ease: "easeOut" }}
              className="hidden sm:block absolute top-7 left-[12%] right-[12%] h-0.5 origin-left bg-gradient-to-r from-teal/30 via-teal/70 to-teal/30"
            />
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {steps.map((s, i) => (
                <ScrollReveal key={s.title} delay={i * 0.1}>
                  <Card className="p-6 pt-5 hover:shadow-lg transition-shadow relative h-full flex flex-col">
                    <div className="flex items-center gap-3 mb-4">
                      <div className="relative shrink-0">
                        <div className="w-11 h-11 rounded-xl bg-teal-soft text-teal grid place-items-center">
                          <s.icon size={20} />
                        </div>
                        <span className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-navy text-gold text-[10px] font-bold grid place-items-center">
                          {i + 1}
                        </span>
                      </div>
                    </div>
                    <h3 className="font-display font-semibold text-lg">{s.title}</h3>
                    <p className="text-sm text-navy-soft mt-2 leading-relaxed flex-1">{s.body}</p>
                  </Card>
                </ScrollReveal>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Benefits */}
      <section className="max-w-6xl mx-auto px-6 py-16">
        <ScrollReveal>
          <motion.h2
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.6 }}
            className="font-display font-bold text-2xl sm:text-3xl text-center mb-10"
          >
            Why RentProof?
          </motion.h2>
        </ScrollReveal>
        <div className="grid sm:grid-cols-2 gap-8">
          {benefits.map((b, i) => (
            <ScrollReveal key={b.title} delay={i * 0.1}>
              <motion.div
                initial={{ opacity: 0, y: 30 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.6, delay: i * 0.1 }}
              >
                <Card className="p-6">
                  <h3 className={`font-display font-semibold text-xl ${b.titleColor || "text-navy"}`}>{b.title}</h3>
                  <ul className="mt-4 space-y-2">
                    {b.items.map((item) => (
                      <li key={item} className="flex items-start gap-2 text-sm text-navy-soft">
                        <CheckCircle size={16} className="text-teal flex-shrink-0 mt-0.5" />
                        {item}
                      </li>
                    ))}
                  </ul>
                </Card>
              </motion.div>
            </ScrollReveal>
          ))}
        </div>
      </section>

      {/* FAQ */}
      <section className="bg-white border-y border-navy/10">
        <div className="max-w-3xl mx-auto px-6 py-16">
          <ScrollReveal>
            <motion.h2
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.6 }}
              className="font-display font-bold text-2xl sm:text-3xl text-center mb-8"
            >
              Questions?
            </motion.h2>
          </ScrollReveal>
          <div className="space-y-3">
            {faqs.map((faq, i) => (
              <ScrollReveal key={faq.q} delay={i * 0.05}>
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.4, delay: i * 0.05 }}
                >
                  <FAQItem q={faq.q} a={faq.a} />
                </motion.div>
              </ScrollReveal>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="max-w-6xl mx-auto px-6 py-16 text-center">
        <ScrollReveal>
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            whileInView={{ opacity: 1, scale: 1 }}
            viewport={{ once: true }}
            transition={{ duration: 0.6 }}
          >
            <Card className="p-8 sm:p-12 bg-gradient-to-br from-navy to-navy-soft text-white">
              <HomeIcon size={32} className="mx-auto mb-4 text-gold" />
              <h2 className="font-display font-bold text-2xl sm:text-3xl mb-3">Ready to protect your deposit?</h2>
              <p className="text-navy-soft/80 max-w-md mx-auto mb-6">
                Start a tenancy in under 2 minutes. Free to use, no credit card required.
              </p>
              <Link to="/signup">
                <Button variant="secondary" size="lg">Get started</Button>
              </Link>
            </Card>
          </motion.div>
        </ScrollReveal>
      </section>

      {/* Navy footer */}
      <footer className="bg-navy text-white mt-8">
        <div className="max-w-6xl mx-auto px-6 py-12">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-6">
            <div className="flex items-center gap-2">
              <span className="w-8 h-8 rounded-lg bg-white/10 text-gold grid place-items-center font-display font-bold">
                R
              </span>
              <span className="font-display font-bold text-lg">RentProof</span>
            </div>
            <div className="flex gap-6 text-sm font-semibold">
              <Link to="/login" className="text-white/70 hover:text-teal transition-colors">Log in</Link>
              <Link to="/signup" className="text-white/70 hover:text-teal transition-colors">Sign up</Link>
              <a href="#how-it-works" className="text-white/70 hover:text-teal transition-colors">How it works</a>
            </div>
          </div>
          <p className="text-xs text-white/50 mt-8 max-w-xl leading-relaxed">
            RentProof is an evidence and record-keeping tool for rental deposits. It never transfers money, holds no funds, and is not legal advice. Photos: Pexels (free license) · 3D models: Poly Haven (CC0).
          </p>
        </div>
      </footer>
    </div>
  );
}
