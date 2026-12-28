import { motion } from "framer-motion";
import { forwardRef } from "react";

interface InputProps {
  label?: string;
  error?: string;
  className?: string;
  id?: string;
  type?: string;
  placeholder?: string;
  value?: string;
  onChange?: (e: React.ChangeEvent<HTMLInputElement>) => void;
  disabled?: boolean;
}

export default forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, error, className = "", id, type = "text", placeholder, value, onChange, disabled },
  ref
) {
  const inputId = id || `input-${Math.random().toString(36).slice(2)}`;

  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={inputId} className="block text-sm font-semibold text-navy">
          {label}
        </label>
      )}
      <motion.div whileFocus={{ scale: 1.01 }} transition={{ duration: 0.15 }}>
        <input
          ref={ref}
          id={inputId}
          type={type}
          placeholder={placeholder}
          value={value}
          onChange={onChange}
          disabled={disabled}
          className={`w-full rounded-xl border border-navy/20 px-4 py-2.5 text-sm transition-all outline-none focus:border-teal focus:ring-2 focus:ring-teal/20 ${error ? "border-coral focus:border-coral focus:ring-coral/20" : ""} ${className}`}
        />
      </motion.div>
      {error && <p className="text-xs text-coral">{error}</p>}
    </div>
  );
});
