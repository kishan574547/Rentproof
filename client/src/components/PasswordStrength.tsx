interface PasswordStrengthProps {
  password: string;
}

export default function PasswordStrength({ password }: PasswordStrengthProps) {
  if (!password) return null;

  let score = 0;
  if (password.length >= 8) score++;
  if (password.length >= 12) score++;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score++;
  if (/\d/.test(password)) score++;
  if (/[^a-zA-Z0-9]/.test(password)) score++;

  const levels = [
    { label: "Weak", color: "bg-coral", text: "text-coral" },
    { label: "Fair", color: "bg-gold", text: "text-gold" },
    { label: "Good", color: "bg-teal", text: "text-teal" },
    { label: "Strong", color: "bg-teal", text: "text-teal" },
    { label: "Excellent", color: "bg-teal", text: "text-teal" },
  ];

  const level = levels[Math.min(score, 4)];
  const width = Math.min((score / 4) * 100, 100);

  return (
    <div className="mt-2 space-y-1">
      <div className="flex gap-1">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className={`h-1 flex-1 rounded-full transition-all ${
              i < Math.ceil(width / 25) ? level.color : "bg-navy/10"
            }`}
          />
        ))}
      </div>
      <p className={`text-xs font-semibold ${level.text}`}>{level.label}</p>
    </div>
  );
}
