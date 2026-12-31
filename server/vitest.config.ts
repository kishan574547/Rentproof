import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // These point the Admin SDK + REST auth client at the local
    // Firebase Emulator Suite. `npm run emulators` must be running,
    // or use `firebase emulators:exec` (as CI does).
    env: {
      NODE_ENV: "test",
      FRONTEND_URL: "https://rentproof.vercel.app",
      FIREBASE_WEB_API_KEY: "demo-api-key",
      FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099",
      FIRESTORE_EMULATOR_HOST: "127.0.0.1:8080",
      CLIENT_ORIGINS: "http://localhost:5173",
    },
    testTimeout: 30000,
    hookTimeout: 60000,
    // Tests share one emulator project — run files sequentially.
    pool: "forks",
    poolOptions: { forks: { singleFork: true } },
  },
});
