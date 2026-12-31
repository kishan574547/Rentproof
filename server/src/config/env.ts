import dotenv from "dotenv";
if (process.env.NODE_ENV !== "test") {
  dotenv.config();
}

import { z } from "zod";

/** Trim whitespace and strip accidental matching quotes pasted into hosting dashboards. */
function cleanString(val: unknown): string | undefined {
  if (typeof val !== "string") return undefined;
  let s = val.trim();
  if (
    (s.startsWith('"') && s.endsWith('"') && s.length >= 2) ||
    (s.startsWith("'") && s.endsWith("'") && s.length >= 2)
  ) {
    s = s.slice(1, -1).trim();
  }
  return s === "" ? undefined : s;
}

const optionalCleanString = () => z.preprocess((val) => cleanString(val), z.string().optional());

/** Normalize a URL string, prepending https:// (or http:// for localhost) if scheme was omitted. */
function normalizeUrlValue(raw: string): string {
  const s = raw.trim().replace(/\/+$/, "");
  if (/^https?:\/\//i.test(s)) return s;
  if (/^(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?(\/|$)/i.test(s)) {
    return `http://${s}`;
  }
  return `https://${s}`;
}

const optionalUrl = () =>
  z.preprocess((val) => {
    const cleaned = cleanString(val);
    return cleaned ? normalizeUrlValue(cleaned) : undefined;
  }, z.string().url("Must be a valid URL").optional());

function isLocalUrl(u: string): boolean {
  return /localhost|127\.0\.0\.1|0\.0\.0\.0/i.test(u);
}

/**
 * All server configuration is validated here at startup.
 * If a required variable is missing the server refuses to boot —
 * we never fall back to insecure defaults, and we never print values.
 */
const envSchema = z
  .object({
    PORT: z.coerce.number().int().positive().default(4100),
    NODE_ENV: z.preprocess((val) => {
      const cleaned = cleanString(val)?.toLowerCase();
      if (cleaned) return cleaned;
      return process.env.RENDER ? "production" : "development";
    }, z.enum(["development", "test", "production"])),

    // Canonical public frontend URL used to build <FRONTEND_URL>/invite#<token>.
    // Never allowed to be localhost in production.
    FRONTEND_URL: optionalUrl(),

    // Comma-separated allowed origins for CORS (also accepts singular CLIENT_ORIGIN).
    CLIENT_ORIGINS: z.preprocess(
      (val) => cleanString(val) ?? cleanString(process.env.CLIENT_ORIGIN) ?? "http://localhost:5173",
      z.string(),
    ),
    CLIENT_ORIGIN: optionalCleanString(),

    // Firebase Web API key — used server-side for Identity Toolkit REST auth.
    FIREBASE_WEB_API_KEY: z.preprocess(
      (val) => cleanString(val) ?? "",
      z.string().min(1, "FIREBASE_WEB_API_KEY is required"),
    ),

    // Firebase Admin — service-account JSON string in production, or emulators locally.
    FIREBASE_SERVICE_ACCOUNT: optionalCleanString(),
    FIREBASE_PROJECT_ID: z.preprocess((val) => cleanString(val) ?? "demo-rentproof", z.string()),
    FIREBASE_AUTH_EMULATOR_HOST: optionalCleanString(),
    FIRESTORE_EMULATOR_HOST: optionalCleanString(),

    CLOUDINARY_CLOUD_NAME: optionalCleanString(),
    CLOUDINARY_API_KEY: optionalCleanString(),
    CLOUDINARY_API_SECRET: optionalCleanString(),

    // AI Comparison & Chat provider — optional; missing or unrecognized value shows "AI is not set up yet"
    AI_PROVIDER: z.preprocess((val) => {
      const cleaned = cleanString(val)?.toLowerCase();
      return cleaned === "gemini" || cleaned === "openrouter" ? cleaned : undefined;
    }, z.enum(["gemini", "openrouter"]).optional()),
    GEMINI_API_KEY: optionalCleanString(),
    GEMINI_MODEL: optionalCleanString(),
    OPENROUTER_API_KEY: optionalCleanString(),
    OPENROUTER_MODEL: optionalCleanString(),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === "production") {
      const fallbackOrigin = [data.CLIENT_ORIGINS, data.CLIENT_ORIGIN ?? ""]
        .join(",")
        .split(",")
        .map((o) => cleanString(o))
        .filter((o): o is string => Boolean(o))
        .map(normalizeUrlValue)
        .find((o) => !isLocalUrl(o));

      const resolvedFrontend = data.FRONTEND_URL ?? fallbackOrigin;
      if (!resolvedFrontend) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["FRONTEND_URL"],
          message: "FRONTEND_URL is required in production",
        });
      } else if (isLocalUrl(resolvedFrontend)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["FRONTEND_URL"],
          message: "FRONTEND_URL must never use localhost in production",
        });
      }
    }
  });

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  // Print field names only — never echo values (they may be secrets).
  const fields = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
  console.error(`Invalid environment variables: ${fields}`);
  process.exit(1);
}

export const env = parsed.data;

const parsedClientOrigins = [env.CLIENT_ORIGINS, env.CLIENT_ORIGIN ?? ""]
  .join(",")
  .split(",")
  .map((o) => cleanString(o))
  .filter((o): o is string => Boolean(o))
  .map((o) => normalizeUrlValue(o).replace(/\/+$/, ""));

const nonLocalOrigin = parsedClientOrigins.find((o) => !isLocalUrl(o));

export const frontendUrl = (
  env.FRONTEND_URL ??
  (env.NODE_ENV === "production" ? nonLocalOrigin : undefined) ??
  "http://localhost:5173"
).replace(/\/+$/, "");

export const clientOrigins = Array.from(new Set([frontendUrl, ...parsedClientOrigins]));
