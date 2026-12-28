import type { Request, Response } from "express";
import crypto from "crypto";
import { env } from "../config/env";

export const SESSION_COOKIE = "rp_session";
export const CSRF_COOKIE = "rp_csrf";
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

const baseOpts = {
  path: "/",
  sameSite: "lax" as const,
  // Secure cookies require HTTPS — only enforce in production.
  secure: env.NODE_ENV === "production",
};

/** Minimal cookie parser — avoids an extra dependency. */
export function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  if (!header) return {};
  const out: Record<string, string> = {};
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

export function newCsrfToken(): string {
  return crypto.randomBytes(24).toString("hex");
}

/**
 * Sets the two cookies that represent a logged-in session:
 *  - rp_session: HttpOnly, holds the Firebase REFRESH token. JS can
 *    never read it, so XSS cannot steal the session.
 *  - rp_csrf: readable by JS. The client echoes it back in the
 *    X-CSRF-Token header; the server requires cookie === header on
 *    every mutating request (double-submit pattern).
 */
export function setSessionCookies(res: Response, refreshToken: string): string {
  const csrf = newCsrfToken();
  res.cookie(SESSION_COOKIE, refreshToken, { ...baseOpts, httpOnly: true, maxAge: THIRTY_DAYS_MS });
  res.cookie(CSRF_COOKIE, csrf, { ...baseOpts, httpOnly: false, maxAge: THIRTY_DAYS_MS });
  return csrf;
}

export function clearSessionCookies(res: Response): void {
  res.clearCookie(SESSION_COOKIE, baseOpts);
  res.clearCookie(CSRF_COOKIE, baseOpts);
}
