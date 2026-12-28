import express from "express";
import helmet from "helmet";
import cors from "cors";
import rateLimit from "express-rate-limit";
import { env, clientOrigins } from "./config/env";
import { healthRouter } from "./routes/health";
import { apiRouter } from "./routes/api";

const app = express();

// ── Security middleware ──────────────────────────────────────────
app.use(helmet());

// CORS allow list — only our own frontend origins, never "*".
app.use(
  cors({
    origin: (origin, callback) => {
      // Allow no-origin requests (curl, server-to-server, emulators).
      if (!origin || clientOrigins.includes(origin)) return callback(null, true);
      callback(new Error("Origin not allowed"));
    },
    credentials: false,
  }),
);

// Rate limit: generous for normal use, stops abuse.
// Upload endpoints will get a stricter limiter in phase 3.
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
app.use(healthRouter);
app.use("/api", apiRouter);

// 404 for unknown API routes
app.use("/api", (_req, res) => {
  res.status(404).json({ error: "Not found", code: "NOT_FOUND" });
});

// Central error handler — never leak stack traces or secrets.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(err.message);
  res.status(500).json({ error: "Internal server error", code: "INTERNAL" });
});

app.listen(env.PORT, () => {
  console.log(`RentProof API listening on http://localhost:${env.PORT} (${env.NODE_ENV})`);
});

export default app;
