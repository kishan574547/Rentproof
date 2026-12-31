import dotenv from "dotenv";
if (process.env.NODE_ENV !== "test") {
  dotenv.config();
}

import { z } from "zod";

/** Treat empty strings in .env (e.g. GEMINI_API_KEY=) as undefined. */
const emptyToUndefined = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess((val) => (typeof val === "string" && val.trim() === "" ? undefined : val), schema);

/**
 * All server configuration is validated here at startup.
 * If a required variable is missing the server refuses to boot —
 * we never fall back to insecure defaults, and we never print values.
 */
const envSchema = z
  .object({
    PORT: z.coerce.number().int().positive().default(4100),
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),

    // Canonical public frontend URL used to build <FRONTEND_URL>/invite#<token>.
    // Never allowed to be localhost in production.
    FRONTEND_URL: emptyToUndefined(z.string().url("FRONTEND_URL must be a valid URL").optional()),

    // Comma-separated allowed origins for CORS.
    CLIENT_ORIGINS: z.string().default("http://localhost:5173"),

    // Firebase Web API key — used server-side for Identity Toolkit REST auth.
    FIREBASE_WEB_API_KEY: z.string().min(1, "FIREBASE_WEB_API_KEY is required"),

    // Firebase Admin — service-account JSON string in production, or emulators locally.
    FIREBASE_SERVICE_ACCOUNT: emptyToUndefined(z.string().optional()),
    FIREBASE_PROJECT_ID: z.string().default("demo-rentproof"),
    FIREBASE_AUTH_EMULATOR_HOST: emptyToUndefined(z.string().optional()),
    FIRESTORE_EMULATOR_HOST: emptyToUndefined(z.string().optional()),

    CLOUDINARY_CLOUD_NAME: emptyToUndefined(z.string().optional()),
    CLOUDINARY_API_KEY: emptyToUndefined(z.string().optional()),
    CLOUDINARY_API_SECRET: emptyToUndefined(z.string().optional()),

    // AI Comparison & Chat provider — optional; missing key shows "AI is not set up yet"
    AI_PROVIDER: emptyToUndefined(z.enum(["gemini", "openrouter"]).optional()),
    GEMINI_API_KEY: emptyToUndefined(z.string().optional()),
    GEMINI_MODEL: emptyToUndefined(z.string().optional()),
    OPENROUTER_API_KEY: emptyToUndefined(z.string().optional()),
    OPENROUTER_MODEL: emptyToUndefined(z.string().optional()),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === "production") {
      if (!data.FRONTEND_URL) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["FRONTEND_URL"],
          message: "FRONTEND_URL is required in production",
        });
      } else if (/localhost|127\.0\.0\.1|0\.0\.0\.0/i.test(data.FRONTEND_URL)) {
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

export const frontendUrl = (env.FRONTEND_URL ?? "http://localhost:5173").replace(/\/+$/, "");

export const clientOrigins = Array.from(
  new Set([
    frontendUrl,
    ...env.CLIENT_ORIGINS.split(",")
      .map((o) => o.trim().replace(/\/+$/, ""))
      .filter(Boolean),
  ]),
);
