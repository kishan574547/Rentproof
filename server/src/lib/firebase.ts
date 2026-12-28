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
    if (env.FIREBASE_SERVICE_ACCOUNT) {
      const serviceAccount = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT) as admin.ServiceAccount;
      app = admin.initializeApp({
        credential: admin.credential.cert(serviceAccount),
        projectId: serviceAccount.projectId,
      });
    } else {
      // Emulator mode (or GOOGLE_APPLICATION_CREDENTIALS on Render).
      app = admin.initializeApp({ projectId: "demo-rentproof" });
    }
  }
  return app;
}

export function getAuth() {
  return getFirebaseApp().auth();
}

export function getDb() {
  return getFirebaseApp().firestore();
}
