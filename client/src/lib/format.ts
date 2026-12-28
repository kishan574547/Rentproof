/** Format whole paise as ₹ with Indian digit grouping. */
export function formatINR(paise: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(paise / 100);
}

/** Parse a rupee string/number input into whole paise (rounded). */
export function rupeesToPaise(value: string | number): number {
  const n = typeof value === "number" ? value : parseFloat(value);
  if (Number.isNaN(n)) return NaN;
  return Math.round(n * 100);
}
