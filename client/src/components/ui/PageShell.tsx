import { motion } from "framer-motion";
import { ReactNode } from "react";

interface PageShellProps {
  children: ReactNode;
  maxWidth?: string;
}

export default function PageShell({ children, maxWidth = "max-w-6xl" }: PageShellProps) {
  return (
    <motion.main
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.25 }}
      className={`mx-auto px-6 py-8 ${maxWidth}`}
    >
      {children}
    </motion.main>
  );
}
