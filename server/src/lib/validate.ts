import { z, ZodError, type ZodType } from "zod";
import { ApiError } from "./errors";

/**
 * Validates req.body against a Zod schema. On failure throws a 400
 * with a VALIDATION_ERROR code (field details are safe to show).
 */
export function parseBody<T>(schema: ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new ApiError(400, "VALIDATION_ERROR", "Invalid request data");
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
