import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import { ShieldCheck, Camera, FileCheck, ArrowLeft } from "lucide-react";

const benefits = [
  { icon: Camera, text: "Photograph every room on move-in" },
  { icon: ShieldCheck, text: "Lock the record so nobody can edit it" },
  { icon: FileCheck, text: "Generate a clear settlement PDF at the end" },
];

interface AuthSplitLayoutProps {
  children: React.ReactNode;
  panelTitle: string;
  panelSubtitle: string;
}

export default function AuthSplitLayout({ children, panelTitle, panelSubtitle }: AuthSplitLayoutProps) {
  return (
    <div className="min-h-screen flex">
      {/* Left: navy animated panel (hidden on mobile) */}
      <div className="hidden lg:flex lg:w-[45%] xl:w-1/2 relative overflow-hidden bg-gradient-to-br from-navy via-navy-soft to-navy flex-col justify-between p-12 text-white">
        {/* Animated gradient orbs */}
        <motion.div
          className="absolute -top-20 -left-20 w-96 h-96 rounded-full bg-teal/20 blur-3xl"
          animate={{ x: [0, 30, 0], y: [0, 20, 0] }}
          transition={{ duration: 8, repeat: Infinity, ease: "easeInOut" }}
        />
        <motion.div
          className="absolute bottom-0 right-0 w-80 h-80 rounded-full bg-gold/10 blur-3xl"
          animate={{ x: [0, -20, 0], y: [0, -30, 0] }}
          transition={{ duration: 10, repeat: Infinity, ease: "easeInOut", delay: 1 }}
        />

        {/* Logo */}
        <Link to="/" className="relative z-10 flex items-center gap-3">
          <span className="w-10 h-10 rounded-xl bg-white/10 backdrop-blur grid place-items-center font-display font-bold text-gold">
            R
          </span>
          <span className="font-display font-bold text-xl">RentProof</span>
        </Link>

        {/* Hero content */}
        <div className="relative z-10 space-y-8">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
          >
            <h1 className="font-display font-bold text-4xl xl:text-5xl leading-tight mb-4">
              {panelTitle}
            </h1>
            <p className="text-white/70 text-lg max-w-md">{panelSubtitle}</p>
          </motion.div>

          <div className="space-y-4">
            {benefits.map((b, i) => (
              <motion.div
                key={b.text}
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.4, delay: 0.2 + i * 0.1 }}
                className="flex items-center gap-4"
              >
                <div className="w-10 h-10 rounded-lg bg-white/10 backdrop-blur grid place-items-center flex-shrink-0">
                  <b.icon size={20} className="text-teal" />
                </div>
                <p className="text-white/90 font-medium">{b.text}</p>
              </motion.div>
            ))}
          </div>
        </div>

        {/* Room photo */}
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.6, delay: 0.3 }}
          className="relative z-10 mt-8 rounded-2xl overflow-hidden shadow-2xl"
        >
          <img
            src="/img/hero-room.webp"
            alt="A well-maintained rental room"
            className="w-full h-48 object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-navy/60 to-transparent" />
        </motion.div>
      </div>

      {/* Right: form (mobile: full width with small header) */}
      <div className="flex-1 flex flex-col bg-bg">
        {/* Mobile header */}
        <div className="lg:hidden px-6 py-4 border-b border-navy/10 bg-white/80 backdrop-blur">
          <Link to="/" className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-lg bg-navy text-gold grid place-items-center font-display font-bold text-sm">
              R
            </span>
            <span className="font-display font-bold text-lg text-navy">RentProof</span>
          </Link>
        </div>

        {/* Form container */}
        <div className="flex-1 flex items-center justify-center px-6 py-10">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
            className="w-full max-w-md"
          >
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-navy-soft hover:text-navy mb-4"
            >
              <ArrowLeft size={16} /> Back to home
            </Link>
            <div className="bg-white rounded-2xl border border-navy/10 shadow-sm p-8">
              {children}
            </div>
          </motion.div>
        </div>
      </div>
    </div>
  );
}
