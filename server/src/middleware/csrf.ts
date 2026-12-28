import type { Request, Response, NextFunction } from "express";
import { parseCookies, SESSION_COOKIE, CSRF_COOKIE } from "../lib/cookies";

/**
 * CSRF protection (double-submit cookie pattern):
 *  - The server sets a readable `rp_csrf` cookie at login.
 *  - The client must echo its value in the `X-CSRF-Token` header on
 *    every mutating request (POST/PUT/PATCH/DELETE).
 *  - We only enforce this when a session cookie exists, so public
 *    endpoints like login/sign-up aren't affected.
 * A cross-site attacker can send the cookie (SameSite=Lax blocks most
 * of that anyway) but cannot read it to set the matching header.
 */
export function csrfGuard(req: Request, res: Response, next: NextFunction) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();

  const cookies = parseCookies(req);
  if (!cookies[SESSION_COOKIE]) return next(); // no session → nothing to protect

  const sent = req.headers["x-csrf-token"];
  if (typeof sent !== "string" || sent !== cookies[CSRF_COOKIE]) {
    return res.status(403).json({ error: "CSRF token missing or invalid", code: "CSRF_FAILED" });
  }
  next();
}
