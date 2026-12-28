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
      whileHover={noHover ? undefined : { y: -2, rotateX: 0.5, rotateY: -0.5 }}
      transition={{ duration: 0.2 }}
      onClick={onClick}
      className={`bg-white rounded-2xl border border-navy/10 shadow-sm ${className}`}
    >
      {children}
    </motion.div>
  );
});
