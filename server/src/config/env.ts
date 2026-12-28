import dotenv from "dotenv";
dotenv.config();

import { z } from "zod";

/**
 * All server configuration is validated here at startup.
 * If a required variable is missing the server refuses to boot —
 * we never fall back to insecure defaults.
 */
const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(4000),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),

  // Comma-separated allowed origins for CORS, e.g. "https://app.vercel.app,http://localhost:5173"
  CLIENT_ORIGINS: z.string().default("http://localhost:5173"),

  // Firebase Admin — either a full service-account JSON string, or the
  // emulators (which need no credentials at all).
  FIREBASE_SERVICE_ACCOUNT: z.string().optional(),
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
