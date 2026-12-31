import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../lib/asyncHandler";
import { parseBody, assertNoSensitiveData } from "../lib/validate";
import { ApiError } from "../lib/errors";
import { signUp, signIn, sendPasswordReset, FirebaseAuthError } from "../lib/firebaseAuth";
import { setSessionCookies, clearSessionCookies, parseCookies, SESSION_COOKIE } from "../lib/cookies";
import { dropSessionCache } from "../lib/session";
import { getDb } from "../lib/firebase";
import { getProfile } from "../lib/access";
import { optionalAuth } from "../middleware/auth";
import { env } from "../config/env";
import type { Profile } from "@rentproof/shared";

export const authRouter = Router();

const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email").max(254),
  password: z.string().min(8, "Password must be at least 8 characters").max(72),
});

const signupSchema = credentialsSchema.extend({
  displayName: z.string().trim().min(1, "Tell us your name").max(80),
});

/** Map Firebase Auth error codes to safe, generic client messages. */
function mapAuthError(err: unknown): never {
  if (err instanceof FirebaseAuthError) {
    switch (err.firebaseCode) {
      case "EMAIL_EXISTS":
        throw new ApiError(409, "EMAIL_EXISTS", "An account with this email already exists");
      case "INVALID_LOGIN_CREDENTIALS":
      case "INVALID_PASSWORD":
      case "EMAIL_NOT_FOUND":
      case "USER_DISABLED":
        throw new ApiError(401, "INVALID_CREDENTIALS", "Invalid email or password");
      case "TOO_MANY_ATTEMPTS_TRY_LATER":
        throw new ApiError(429, "RATE_LIMITED", "Too many attempts — try again later");
      case "WEAK_PASSWORD":
        throw new ApiError(400, "WEAK_PASSWORD", "Password is too weak");
      default:
        console.error(`Unexpected Firebase Auth error: ${err.firebaseCode} (http ${err.status})`);
        throw new ApiError(400, "AUTH_FAILED", "Authentication failed");
    }
  }
  throw err;
}

/** Creates the profiles/{uid} doc on first login if missing. */
async function ensureProfile(uid: string, email: string, displayName?: string): Promise<Profile> {
  const db = getDb();
  const ref = db.collection("profiles").doc(uid);
  const snap = await ref.get();
  if (snap.exists) return { id: snap.id, ...snap.data() } as Profile & { id: string };

  const profile: Profile = {
    uid,
    email,
    displayName: displayName ?? email.split("@")[0],
    createdAt: new Date().toISOString(),
  };
  await ref.set(profile);
  return profile;
}

function publicUser(p: Profile) {
  return { uid: p.uid, email: p.email, displayName: p.displayName };
}

authRouter.post(
  "/signup",
  asyncHandler(async (req, res) => {
    const { email, password, displayName } = parseBody(signupSchema, req.body);
    assertNoSensitiveData(displayName);
    let tokens;
    try {
      tokens = await signUp(email, password);
    } catch (err) {
      mapAuthError(err);
    }
    const profile = await ensureProfile(tokens!.localId, email, displayName);
    setSessionCookies(res, tokens!.refreshToken);
    res.status(201).json({ user: publicUser(profile) });
  }),
);

authRouter.post(
  "/login",
  asyncHandler(async (req, res) => {
    const { email, password } = parseBody(credentialsSchema, req.body);
    let tokens;
    try {
      tokens = await signIn(email, password);
    } catch (err) {
      mapAuthError(err);
    }
    const profile = await ensureProfile(tokens!.localId, email);
    setSessionCookies(res, tokens!.refreshToken);
    res.json({ user: publicUser(profile) });
  }),
);

authRouter.post(
  "/password-reset",
  asyncHandler(async (req, res) => {
    const { email } = parseBody(z.object({ email: credentialsSchema.shape.email }), req.body);
    try {
      await sendPasswordReset(email);
    } catch (err) {
      // Never reveal whether the email exists — always look successful
      // for the common "no such user" case; surface real outages.
      if (err instanceof FirebaseAuthError && err.firebaseCode !== "EMAIL_NOT_FOUND") {
        mapAuthError(err);
      }
    }
    res.json({ ok: true, message: "If that email exists, a reset link is on its way." });
  }),
);

authRouter.post("/logout", (req, res) => {
  const refreshToken = parseCookies(req)[SESSION_COOKIE];
  if (refreshToken) dropSessionCache(refreshToken);
  clearSessionCookies(res);
  res.json({ ok: true });
});

authRouter.get(
  "/me",
  optionalAuth,
  asyncHandler(async (req, res) => {
    if (!req.user) {
      return res.status(401).json({ error: "Not logged in", code: "UNAUTHENTICATED" });
    }
    const profile = await getProfile(req.user.uid);
    res.json({
      user: profile
        ? publicUser(profile)
        : { uid: req.user.uid, email: req.user.email ?? null, displayName: null },
    });
  }),
);


