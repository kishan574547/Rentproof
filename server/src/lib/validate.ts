import { z, ZodError, type ZodType } from "zod";
import { ApiError } from "./errors";

// Patterns for sensitive Indian ID / banking details we never collect or store:
// - Aadhaar: 12 digits starting 2-9 (grouped by 4 or contiguous)
// - IFSC code: 4 uppercase letters + '0' + 6 alphanumeric characters
// - Labelled bank account / Aadhaar / IFSC entries
const AADHAAR_RE = /\b[2-9]\d{3}[\s-]?\d{4}[\s-]?\d{4}\b/;
const IFSC_RE = /\b[A-Z]{4}0[A-Z0-9]{6}\b/;
const SENSITIVE_LABEL_RE = /\b(aadhaar|aadhar|ifsc|bank\s*account|acct\s*no|a\/c\s*no)\b/i;

export function containsSensitivePersonalData(value: string): boolean {
  if (!value) return false;
  return AADHAAR_RE.test(value) || IFSC_RE.test(value) || SENSITIVE_LABEL_RE.test(value);
}

export function assertNoSensitiveData(value?: string | null): void {
  if (value && containsSensitivePersonalData(value)) {
    throw new ApiError(
      400,
      "SENSITIVE_DATA_NOT_ALLOWED",
      "Do not enter Aadhaar numbers, IFSC codes, or bank account details.",
    );
  }
}

/**
 * Validates req.body against a Zod schema. On failure throws a 400
 * with a VALIDATION_ERROR code (field details are safe to show).
 */
export function parseBody<T>(schema: ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) {
    const firstMsg = result.error.issues[0]?.message;
    throw new ApiError(400, "VALIDATION_ERROR", firstMsg || "Invalid request data");
  }
  return result.data;
}

/**
 * A real calendar date in YYYY-MM-DD form. Rejects things like
 * 2026-02-30 by round-tripping through Date.
 */
export const isoDateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD format")
  .refine((s) => {
    const d = new Date(`${s}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
  }, "Not a real calendar date");

/** Whole paise: integer, never negative, capped at ₹10,00,000. */
export const paiseField = z
  .number()
  .int("Amount must be a whole number of paise")
  .min(0, "Amount cannot be negative")
  .max(100_000_000, "Amount is too large");

export function isZodError(err: unknown): err is ZodError {
  return err instanceof ZodError;
}
