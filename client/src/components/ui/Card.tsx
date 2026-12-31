import { motion } from "framer-motion";
import { forwardRef, type ReactNode } from "react";

interface CardProps {
  children: ReactNode;
  className?: string;
  noHover?: boolean;
  onClick?: () => void;
}

export default forwardRef<HTMLDivElement, CardProps>(function Card(
  { className = "", children, noHover = false, onClick },
  ref
) {
  return (
    <motion.div
      ref={ref}
      whileHover={noHover ? undefined : { y: -3, boxShadow: "0 12px 24px -8px rgba(16, 42, 67, 0.15)" }}
      transition={{ duration: 0.25, ease: "easeOut" }}
      onClick={onClick}
      className={`bg-white rounded-2xl border border-navy/10 shadow-md ${className}`}
    >
      {children}
    </motion.div>
  );
});
