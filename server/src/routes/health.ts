import { Router } from "express";

export const healthRouter = Router();

const sendHealth = (_req: unknown, res: { json: (body: unknown) => void }) => {
  res.json({ ok: true, service: "rentproof-api", time: new Date().toISOString() });
};

healthRouter.get("/", sendHealth);
healthRouter.get("/health", sendHealth);
