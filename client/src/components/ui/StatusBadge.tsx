import { motion } from "framer-motion";

const statusConfig: Record<string, { bg: string; text: string; label: string }> = {
  pending_invite: { bg: "bg-teal-soft", text: "text-teal", label: "Invite pending" },
  move_in_open: { bg: "bg-blue-soft", text: "text-blue-600", label: "Move-in open" },
  awaiting_owner_review: { bg: "bg-amber-soft", text: "text-amber-600", label: "Awaiting review" },
  move_in_disputed: { bg: "bg-coral-soft", text: "text-coral", label: "Disputed" },
  move_in_locked: { bg: "bg-green-soft", text: "text-green-600", label: "Locked" },
  move_out_open: { bg: "bg-purple-soft", text: "text-purple-600", label: "Move-out open" },
  deductions_open: { bg: "bg-indigo-soft", text: "text-indigo-600", label: "Deductions open" },
};

interface StatusBadgeProps {
  status: string;
}

export default function StatusBadge({ status }: StatusBadgeProps) {
  const config = statusConfig[status] || { bg: "bg-gray-soft", text: "text-gray-600", label: status };

  return (
    <motion.span
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ${config.bg} ${config.text}`}
    >
      {config.label}
    </motion.span>
  );
}
