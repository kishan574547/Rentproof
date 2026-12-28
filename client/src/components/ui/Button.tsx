import { motion } from "framer-motion";
import { forwardRef, type ReactNode } from "react";

const variants = {
  primary: "bg-navy text-white hover:bg-navy-soft",
  secondary: "border border-navy/20 text-navy hover:border-teal hover:text-teal",
  danger: "bg-coral text-white hover:bg-coral/90",
  ghost: "text-navy-soft hover:text-navy",
};

const sizes = {
  sm: "px-3 py-1.5 text-sm",
  md: "px-5 py-2.5 text-sm",
  lg: "px-6 py-3 text-base",
};

interface ButtonProps {
  children: ReactNode;
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
  loading?: boolean;
  disabled?: boolean;
  className?: string;
  onClick?: () => void;
  type?: "button" | "submit" | "reset";
}

export default forwardRef<HTMLButtonElement, ButtonProps>(
  function Button({ variant = "primary", size = "md", loading, disabled, children, className = "", onClick, type = "button" }, ref) {
    return (
      <motion.button
        ref={ref}
        whileTap={{ scale: 0.97 }}
        whileHover={{ scale: 1.02 }}
        transition={{ duration: 0.15 }}
        disabled={disabled || loading}
        type={type}
        onClick={onClick}
        className={`rounded-xl font-semibold transition-colors ${variants[variant]} ${sizes[size]} ${loading ? "opacity-70 cursor-not-allowed" : ""} ${className}`}
      >
        {loading ? (
          <span className="flex items-center justify-center gap-2">
            <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
            </svg>
            {children}
          </span>
        ) : (
          children
        )}
      </motion.button>
    );
  }
);
