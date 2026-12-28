import type { Request, Response, NextFunction } from "express";
import type { DecodedIdToken } from "firebase-admin/auth";
import { getAuth } from "../lib/firebase";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      /** Set by requireAuth after the Firebase ID token is verified. */
      user?: DecodedIdToken;
    }
  }
}

/**
 * Verifies the Firebase ID token on EVERY request.
 * The client sends it as:  Authorization: Bearer <idToken>
 * No token → 401. Bad/expired token → 401. We never trust a uid
 * sent in the body or query string.
 */
export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;

  if (!token) {
    return res.status(401).json({ error: "Missing authorization token", code: "UNAUTHENTICATED" });
  }

  try {
    req.user = await getAuth().verifyIdToken(token);
    next();
  } catch {
    return res.status(401).json({ error: "Invalid or expired token", code: "UNAUTHENTICATED" });
  }
}
