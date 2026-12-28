import { Router } from "express";
import { requireAuth } from "../middleware/auth";

export const apiRouter = Router();

// Everything below requires a valid Firebase ID token.
apiRouter.use(requireAuth);

// Temporary probe route — proves auth works end-to-end.
// Real tenancy/item/deduction routes are added in later phases.
apiRouter.get("/me", (req, res) => {
  res.json({ uid: req.user!.uid, email: req.user!.email ?? null });
});
