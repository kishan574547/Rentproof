import admin from "firebase-admin";
import { env } from "../config/env";

/**
 * Firebase Admin is initialized once here. The Admin SDK bypasses
 * Firestore security rules — which is exactly why EVERY route must
 * verify the caller's token and check tenancy membership itself.
 *
 * Locally we can run against the Firebase Emulator Suite with no
 * credentials; in production Render gets FIREBASE_SERVICE_ACCOUNT.
 */
let app: admin.app.App;

function parseServiceAccount(rawInput: string): admin.ServiceAccount & { project_id?: string } {
  let text = rawInput.trim();
  // Support base64-encoded service account JSON as well as raw JSON
  if (!text.startsWith("{")) {
    try {
      const decoded = Buffer.from(text, "base64").toString("utf8").trim();
      if (decoded.startsWith("{")) text = decoded;
    } catch {
      // fall through to JSON.parse
    }
  }
  let parsed: unknown = JSON.parse(text);
  // Handle double-quoted JSON strings pasted from .env files
  if (typeof parsed === "string") {
    parsed = JSON.parse(parsed);
  }
  const obj = parsed as Record<string, unknown>;
  if (typeof obj.private_key === "string") {
    obj.private_key = obj.private_key.replace(/\\n/g, "\n");
  }
  if (typeof obj.privateKey === "string") {
    obj.privateKey = obj.privateKey.replace(/\\n/g, "\n");
  }
  return obj as admin.ServiceAccount & { project_id?: string };
}

export function getFirebaseApp(): admin.app.App {
  if (!app) {
    const usingEmulators = Boolean(env.FIRESTORE_EMULATOR_HOST || env.FIREBASE_AUTH_EMULATOR_HOST);
    if (env.FIREBASE_SERVICE_ACCOUNT && !usingEmulators) {
      const serviceAccount = parseServiceAccount(env.FIREBASE_SERVICE_ACCOUNT);
      const projectId = serviceAccount.project_id ?? serviceAccount.projectId ?? env.FIREBASE_PROJECT_ID;
      app = admin.initializeApp({
        credential: admin.credential.cert(serviceAccount),
        projectId,
      });
    } else {
      // Emulator mode (or GOOGLE_APPLICATION_CREDENTIALS on Render).
      app = admin.initializeApp({ projectId: env.FIREBASE_PROJECT_ID });
    }
  }
  return app;
}

export function getAuth() {
  return getFirebaseApp().auth();
}

let dbConfigured = false;

export function getDb() {
  const db = getFirebaseApp().firestore();
  // Firestore rejects documents containing `undefined` values; optional
  // fields are simply omitted by routes, but this keeps stray undefineds
  // from turning into 500s.
  if (!dbConfigured) {
    db.settings({ ignoreUndefinedProperties: true });
    dbConfigured = true;
  }
  return db;
}
