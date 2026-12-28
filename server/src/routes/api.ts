import { Router } from "express";
import rateLimit from "express-rate-limit";
import { csrfGuard } from "../middleware/csrf";
import { authRouter } from "./auth";
import { tenanciesRouter } from "./tenancies";
import { invitationsRouter } from "./invitations";
import { checklistRouter } from "./checklist";
import { photosRouter } from "./photos";
import { reviewRouter } from "./review";
import { settlementRouter } from "./settlement";

export const apiRouter = Router();

// CSRF check runs for every /api call — it self-skips safe methods
// and requests that carry no session cookie (login, sign-up).
apiRouter.use(csrfGuard);

// Auth endpoints get a stricter limiter — they are brute-force targets.
apiRouter.use(
  "/auth",
  rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: "draft-7", legacyHeaders: false }),
  authRouter,
);

// Everything below requires a valid session cookie.
apiRouter.use("/tenancies", tenanciesRouter);
apiRouter.use("/invitations", invitationsRouter);
apiRouter.use("/", checklistRouter);
apiRouter.use("/", photosRouter);
apiRouter.use("/", reviewRouter);
apiRouter.use("/", settlementRouter);

export { authRouter };
