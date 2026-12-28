import { env } from "../config/env";

/**
 * Talks to Firebase Auth's public REST API (Identity Toolkit) from the
 * backend. The web API key stays server-side — the browser never sees
 * Firebase at all. When FIREBASE_AUTH_EMULATOR_HOST is set we hit the
 * local emulator instead of Google.
 */

function authBase(): string {
  return env.FIREBASE_AUTH_EMULATOR_HOST
    ? `http://${env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1`
    : "https://identitytoolkit.googleapis.com/v1";
}

function tokenBase(): string {
  return env.FIREBASE_AUTH_EMULATOR_HOST
    ? `http://${env.FIREBASE_AUTH_EMULATOR_HOST}/securetoken.googleapis.com/v1`
    : "https://securetoken.googleapis.com/v1";
}

interface TokenPair {
  idToken: string;
  refreshToken: string;
  localId: string;
}

async function postJson(url: string, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json()) as Record<string, unknown>;
  if (!res.ok) {
    const msg = typeof data.error === "object" && data.error !== null
      ? String((data.error as Record<string, unknown>).message ?? "auth_error")
      : "auth_error";
    throw new FirebaseAuthError(res.status, msg);
  }
  return data;
}

export class FirebaseAuthError extends Error {
  constructor(public status: number, public firebaseCode: string) {
    super(firebaseCode);
  }
}

function toTokenPair(data: Record<string, unknown>): TokenPair {
  return {
    idToken: String(data.idToken),
    refreshToken: String(data.refreshToken),
    localId: String(data.localId ?? data.user_id ?? ""),
  };
}

export async function signUp(email: string, password: string): Promise<TokenPair> {
  const data = await postJson(`${authBase()}/accounts:signUp?key=${env.FIREBASE_WEB_API_KEY}`, {
    email,
    password,
    returnSecureToken: true,
  });
  return toTokenPair(data);
}

export async function signIn(email: string, password: string): Promise<TokenPair> {
  const data = await postJson(`${authBase()}/accounts:signInWithPassword?key=${env.FIREBASE_WEB_API_KEY}`, {
    email,
    password,
    returnSecureToken: true,
  });
  return toTokenPair(data);
}

export async function sendPasswordReset(email: string): Promise<void> {
  await postJson(`${authBase()}/accounts:sendOOBCode?key=${env.FIREBASE_WEB_API_KEY}`, {
    requestType: "PASSWORD_RESET",
    email,
  });
}

export interface RefreshedTokens {
  idToken: string;
  refreshToken: string;
}

/** Trades a refresh token for a fresh ID token (and possibly a new refresh token). */
export async function refreshTokens(refreshToken: string): Promise<RefreshedTokens> {
  const data = await postJson(`${tokenBase()}/token?key=${env.FIREBASE_WEB_API_KEY}`, {
    grant_type: "refresh_token",
    refresh_token: refreshToken,
  });
  return {
    idToken: String(data.id_token),
    refreshToken: String(data.refresh_token ?? refreshToken),
  };
}

/** Exchange a Google OAuth code for Firebase tokens. */
export async function signInWithGoogle(oauthCode: string): Promise<TokenPair> {
  const data = await postJson(`${authBase()}/accounts:signInWithIdp?key=${env.FIREBASE_WEB_API_KEY}`, {
    requestUri: `${env.PUBLIC_URL}/auth/google/callback`,
    postBody: `id_token=${oauthCode}`,
    returnSecureToken: true,
    returnIdpCredential: true,
  });
}
