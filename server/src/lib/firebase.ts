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

export function getFirebaseApp(): admin.app.App {
  if (!app) {
    const usingEmulators = Boolean(env.FIRESTORE_EMULATOR_HOST || env.FIREBASE_AUTH_EMULATOR_HOST);
    if (env.FIREBASE_SERVICE_ACCOUNT && !usingEmulators) {
      const serviceAccount = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT) as admin.ServiceAccount;
      app = admin.initializeApp({
        credential: admin.credential.cert(serviceAccount),
        projectId: serviceAccount.projectId,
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
