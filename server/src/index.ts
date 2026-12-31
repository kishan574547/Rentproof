import express from "express";
import helmet from "helmet";
import cors from "cors";
import rateLimit from "express-rate-limit";
import { env, clientOrigins } from "./config/env";
import { healthRouter } from "./routes/health";
import { apiRouter } from "./routes/api";
import { errorHandler } from "./middleware/errorHandler";

const app = express();

// Trust Render / Vercel reverse proxy for rate limiting & Secure cookies
app.set("trust proxy", 1);

// ── Security middleware ──────────────────────────────────────────
app.use(helmet());

// Cookies must be readable by CORS-aware clients; our frontend is
// same-origin via the Vercel rewrite, but in dev Vite proxies /api.
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || clientOrigins.includes(origin)) return callback(null, true);
      callback(new Error("Origin not allowed"));
    },
    credentials: true, // allow the session cookie cross-origin in dev
  }),
);

// General API rate limit; /api/auth has a stricter one inside apiRouter.
app.use(
  "/api",
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 300,
    standardHeaders: "draft-7",
    legacyHeaders: false,
  }),
);

app.use(express.json({ limit: "1mb" }));

// ── Routes ───────────────────────────────────────────────────────
app.use("/api", healthRouter);
app.use("/api", apiRouter);

app.use("/api", (_req, res) => {
  res.status(404).json({ error: "Not found", code: "NOT_FOUND" });
});

app.use(errorHandler);

// Only listen when actually serving — tests import `app` with
// NODE_ENV=test and never bind a port.
if (process.env.NODE_ENV !== "test") {
  app.listen(env.PORT, () => {
    console.log(`RentProof API listening on http://localhost:${env.PORT} (${env.NODE_ENV})`);
  });
}

export default app;
