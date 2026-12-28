import type { DecodedIdToken } from "firebase-admin/auth";
import { getAuth } from "./firebase";
import { refreshTokens } from "./firebaseAuth";

/**
 * Turns the refresh token stored in the rp_session cookie into a
 * verified Firebase ID token. We cache the result per refresh token
 * so we don't call Google on every single API request.
 */
const cache = new Map<string, { idToken: string; expiresAt: number }>();
const CACHE_SKEW_MS = 60_000; // refresh 1 min before expiry

export async function verifySession(refreshToken: string): Promise<DecodedIdToken> {
  const now = Date.now();
  const hit = cache.get(refreshToken);
  let idToken: string;

  if (hit && hit.expiresAt - CACHE_SKEW_MS > now) {
    idToken = hit.idToken;
  } else {
    const fresh = await refreshTokens(refreshToken);
    idToken = fresh.idToken;
    // ID tokens live ~1h; cache for 50 minutes to be safe.
    cache.set(refreshToken, { idToken, expiresAt: now + 50 * 60_000 });
    // If Google rotated the refresh token we keep using the cookie's
    // original — Firebase accepts the old one until it expires.
  }

  return getAuth().verifyIdToken(idToken);
}

export function dropSessionCache(refreshToken: string): void {
  cache.delete(refreshToken);
}
