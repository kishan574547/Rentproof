import type { Request, Response, NextFunction } from "express";
import { ApiError } from "../lib/errors";
import { isZodError } from "../lib/validate";
import { FirebaseAuthError } from "../lib/firebaseAuth";

/**
 * Central error handler. Maps known error types to clean JSON
 * responses — never leaks stack traces, env values, or internals.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ApiError) {
    return res.status(err.status).json({ error: err.message, code: err.code });
  }
  if (isZodError(err)) {
    return res.status(400).json({ error: "Invalid request data", code: "VALIDATION_ERROR" });
  }
  if (err instanceof FirebaseAuthError) {
    return res.status(400).json({ error: "Authentication failed", code: err.firebaseCode });
  }
  console.error("Unhandled error:", err instanceof Error ? err.message : err);
  return res.status(500).json({ error: "Internal server error", code: "INTERNAL" });
}
