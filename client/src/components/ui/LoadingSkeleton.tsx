import { motion } from "framer-motion";

export default function LoadingSkeleton({ className = "", height = "h-4" }: { className?: string; height?: string }) {
  return (
    <motion.div
      initial={{ opacity: 0.5 }}
      animate={{ opacity: 1 }}
      transition={{ repeat: Infinity, duration: 1.5, repeatType: "reverse" }}
      className={`bg-navy/10 rounded ${height} ${className}`}
    />
  );
}
