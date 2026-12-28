import type { Request, Response, NextFunction } from "express";
import { parseCookies, SESSION_COOKIE, CSRF_COOKIE } from "../lib/cookies";
import { verifySession } from "../lib/session";
import type { DecodedIdToken } from "firebase-admin/auth";
import { unauthorized } from "../lib/errors";

/**
 * Session auth: the browser holds an HttpOnly cookie with a Firebase
 * refresh token. We trade it for a verified ID token (cached).
 */
export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const refreshToken = parseCookies(req)[SESSION_COOKIE];
  if (!refreshToken) {
    return res.status(401).json({ error: "Authentication required", code: "UNAUTHENTICATED" });
  }
  try {
    req.user = await verifySession(refreshToken);
    next();
  } catch {
    return res.status(401).json({ error: "Session expired — please log in again", code: "UNAUTHENTICATED" });
  }
}

/** Like requireAuth but never rejects — used by GET /auth/me. */
export async function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  const refreshToken = parseCookies(req)[SESSION_COOKIE];
  if (refreshToken) {
    try {
      req.user = await verifySession(refreshToken);
    } catch {
      // leave req.user unset
    }
  }
  next();
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: DecodedIdToken;
    }
  }
}

export { unauthorized };
