import dotenv from "dotenv";
dotenv.config();

import { z } from "zod";

/**
 * All server configuration is validated here at startup.
 * If a required variable is missing the server refuses to boot —
 * we never fall back to insecure defaults, and we never print values.
 */
const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(4100),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),

  // Comma-separated allowed origins for CORS.
  CLIENT_ORIGINS: z.string().default("http://localhost:5173"),

  // Public URL for OAuth redirect callbacks (must match Firebase OAuth config)
  PUBLIC_URL: z.string().default("http://localhost:5173"),

  // Firebase Web API key — used server-side for the Identity Toolkit
  // REST API (sign-up / login / password reset). With the Auth
  // emulator any non-empty string works.
  FIREBASE_WEB_API_KEY: z.string().min(1, "FIREBASE_WEB_API_KEY is required"),

  // Firebase Admin — either a full service-account JSON string, or the
  // emulators (which need no credentials at all).
  FIREBASE_SERVICE_ACCOUNT: z.string().optional(),
  FIREBASE_PROJECT_ID: z.string().default("demo-rentproof"),
  FIREBASE_AUTH_EMULATOR_HOST: z.string().optional(),
  FIRESTORE_EMULATOR_HOST: z.string().optional(),

  CLOUDINARY_CLOUD_NAME: z.string().optional(),
  CLOUDINARY_API_KEY: z.string().optional(),
  CLOUDINARY_API_SECRET: z.string().optional(),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  // Print field names only — never echo values (they may be secrets).
  const fields = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
  console.error(`Invalid environment variables: ${fields}`);
  process.exit(1);
}

export const env = parsed.data;
export const clientOrigins = env.CLIENT_ORIGINS.split(",")
  .map((o) => o.trim())
  .filter(Boolean);
