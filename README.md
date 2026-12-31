# RentProof

Deposit-condition evidence and dispute tracker for tenants and property owners.
RentProof records an agreed move-in condition with photos and short videos,
permanently locks that record once both sides accept every item, compares it at
move-out (with optional AI suggestions and manual comparison), tracks human
decisions and proposed deductions in whole paise, and exports a full settlement
PDF.

**RentProof never transfers money and is not legal advice.**

---

## Stack (Free Tier Only)

| Layer | Tech | Hosting |
| --- | --- | --- |
| Frontend | React 19, Vite 6, TypeScript, Tailwind CSS v4, React Router, Framer Motion, React Three Fiber, Lucide | Vercel (free) |
| Backend | Node.js, Express, TypeScript, Zod, PDFKit, Multer, Helmet, `express-rate-limit`, Firebase Admin | Render (free) |
| Auth & DB | Firebase Authentication (Identity Toolkit REST via backend) + Cloud Firestore | Firebase (free) |
| Media | Cloudinary (`type: "private"` assets, short-lived signed backend proxy delivery) | Cloudinary (free) |
| AI (optional) | Google Gemini (`gemini-2.0-flash` / `gemini-1.5-flash`) or OpenRouter vision models | Free API tiers |
| Tests | Vitest + Supertest against Firebase Auth & Firestore Emulators | GitHub Actions |

---

## Architecture & Security

```
Browser (React — zero API keys, zero VITE_ secrets, zero Firebase client SDK)
   │  same-origin /api only (Vite proxy in dev, Vercel rewrite in prod)
   ▼
Express API
   ├── HttpOnly Secure session cookie (rp_session) + double-submit CSRF (rp_csrf / X-CSRF-Token)
   ├── Helmet, CORS allowlist, global + auth + upload + AI + chat rate limiters
   ├── Central tenancy membership + role + workflow-step enforcement on every route
   ├── File magic-byte signature verification, size limits, 30s video cap, SHA-256 + server timestamp
   ├── Aadhaar / IFSC / bank-account pattern rejection (never collected or stored)
   ▼
Firebase Admin SDK ── Cloud Firestore (firebase/firestore.rules denies ALL direct client reads/writes)
   ├── Append-only history: responses, comparison_decisions, item_comments, ai_comparisons, audit_log
   ├── Cloudinary private media proxied exclusively via GET /api/photos/:id/image after membership check
   └── Multimodal AI comparison & read-only chat (untrusted notes/images isolated as data, never instructions)
```

Key guarantees:

- **No frontend keys**: All keys live exclusively in `server/.env` locally and Render environment variables in production. Zero secrets in `client/`, `VITE_*`, Git, logs, or API responses.
- **Whole-paise money math**: Every monetary field (`*Paise`) is an integer (`₹1 = 100 paise`). Unresolved disputes and deductions above the deposit are reported separately.
- **Silence is never acceptance**: Unanswered checklist reviews stay `awaiting_owner_review`; unanswered deductions stay `proposed` and are excluded from accepted deductions.
- **Locked means locked**: Once both tenant and owner accept every move-in item, the tenancy transitions to `move_in_locked` and all move-in edit/upload/delete/comment paths reject modifications (`409`). If a tenant edits a previously accepted item while fixing another disputed item, the owner must re-accept the modified item before locking.

---

## End-to-End Workflow & Role Rules

1. **Auth**: `[Sign up]`, `[Log in]`, `[Forgot password]`, `[Log out]` (preserves `/invite#<token>` redirects).
2. **Create tenancy** (owner or tenant): `[New tenancy]` with property name, optional address, deposit, joining (move-in) date, expected end date, and side.
3. **Invite & join**: `<FRONTEND_URL>/invite#<token>` links with 256-bit random tokens stored **only as SHA-256 hashes**, 7-day expiry, single-use transactional join, statuses (`not sent`, `pending`, `joined`, `expired`, `cancelled`), sender buttons (`[Send invite]`, `[Copy link]`, `[Share on WhatsApp]`, `[Cancel invite]`, `[Create new link]`), limited preview (`invited by`, `property`, `role offered`), and recipient buttons (`[Log in to join]`, `[Sign up to join]`, `[Join tenancy]`, `[Decline]`).
4. **Move-in checklist** (tenant): `[Add room]`, `[Add item]`, `[Take photo]`, `[Upload photo/video]`, `[Update photo]`, `[Delete]`, `[Add comment]`, `[Submit move-in]` / `[Resubmit]` with condition and note.
5. **Move-in review** (owner): `[Accept]`, `[Dispute with comment]`, `[Accept all reviewed]`, `[Add comment]`.
6. **Lock**: When all items are accepted, the move-in record locks permanently and notifies **both** owner and tenant. Silence never counts as acceptance.
7. **Move-out** (tenant): `[Start move-out]`, capture/upload photos or videos for the same items using the **move-in photo guide** (including a live camera ghost overlay), then choose `[Compare with AI]` or `[Compare manually]`.
8. **Comparison decisions** (both owner & tenant): `[Agree]`, `[Disagree]`, `[Add comment]` on each item's comparison result.
9. **Propose deductions** (owner): `[Propose deduction]` linked to an item (or general), amount, and reason.
10. **Respond to deductions** (tenant): `[Accept]` or `[Dispute]` (with reason).
11. **Settlement & PDF** (both): `[View settlement]` and `[Download PDF]` containing deposit, item-by-item **AI suggestions** and **human decisions**, accepted & disputed deductions, deductions above deposit, and net balance.

Every tenancy card and overview displays a **workflow timeline** highlighting **whose turn it is**.

---

## Uploads, AI Comparison & Chat Assistant

- **Uploads**: JPG, PNG, WebP up to **10 MB**; MP4, MOV up to **30 seconds** and **50 MB**. Magic-byte verified, local preview, real XHR upload progress bar, and manual `[Retry]` without losing form text. Stored privately in Cloudinary with server upload timestamp and SHA-256 digest.
- **AI Comparison**: Compares move-out media against the locked move-in media of the same item (extracting multiple representative frames from private videos). Requires explicit user consent first, enforces Firestore-persisted daily usage limits, labels every output **"AI suggestion"** (`No visible change`, `Possible change`, or `Unclear` with description, location, confidence, and retake advice), never invents damage, and never accepts, disputes, prices, or assigns fault. If no AI key is set, the app displays **`"AI is not set up yet"`** and manual comparison continues to work seamlessly.
- **Chat Assistant**: Docked in the **left side panel on desktop** and accessible via a **floating button on phones**, with `[Ask]`, `[Stop]`, `[Clear chat]`, and suggested questions. Read-only, permission-checked, explains how RentProof works plus the user's own tenancy status, next step, and balance, refuses legal advice, states when unsure, and treats notes/images strictly as data.

---

## Local Setup

Prerequisites: Node.js 20+, Firebase CLI (`npm i -g firebase-tools`), and Java 11+ (for Firebase Emulators).

```bash
npm install
cp server/.env.example server/.env   # fill in values (never commit server/.env)
npm run emulators                    # terminal 1: Auth :9099, Firestore :8080, UI :4001
npm run dev:server                   # terminal 2: Express API on http://localhost:4100
npm run dev:client                   # terminal 3: Vite app on http://localhost:5173
```

### `server/.env` Variables

| Variable | Description |
| --- | --- |
| `PORT` | Backend port (`4100` locally; set automatically by Render) |
| `NODE_ENV` | `development` / `production` |
| `FRONTEND_URL` | Canonical frontend URL used for `<FRONTEND_URL>/invite#<token>` (set to live `https://<your-app>.vercel.app` on Render; `localhost` is rejected in production) |
| `CLIENT_ORIGINS` | Allowed CORS origin(s), e.g. `https://<your-app>.vercel.app` |
| `FIREBASE_WEB_API_KEY` | Firebase Web API key (kept strictly server-side; any non-empty value works with Auth Emulator) |
| `FIREBASE_PROJECT_ID` | Firebase project ID (`demo-rentproof` for local emulators) |
| `FIREBASE_SERVICE_ACCOUNT` | Single-line service account JSON for production (omit when using emulators) |
| `FIREBASE_AUTH_EMULATOR_HOST` | `127.0.0.1:9099` locally (omit in production) |
| `FIRESTORE_EMULATOR_HOST` | `127.0.0.1:8080` locally (omit in production) |
| `CLOUDINARY_CLOUD_NAME` | Cloudinary cloud name |
| `CLOUDINARY_API_KEY` | Cloudinary API key |
| `CLOUDINARY_API_SECRET` | Cloudinary API secret |
| `AI_PROVIDER` | `gemini` (default) or `openrouter` |
| `GEMINI_API_KEY` | Optional — empty shows `"AI is not set up yet"` |
| `GEMINI_MODEL` | Optional — defaults to `gemini-2.0-flash` when blank |
| `OPENROUTER_API_KEY` | Optional — empty shows `"AI is not set up yet"` |
| `OPENROUTER_MODEL` | Optional — defaults to `google/gemini-2.0-flash-exp:free` when blank |

---

## Build & Tests

```bash
# Build shared, client, and server
npm run build

# One-shot emulator test run (same as GitHub Actions CI)
firebase emulators:exec --only auth,firestore --project demo-rentproof "npm run test -w server"

# Or when emulators are already running:
npm run test -w server
```

The test suite verifies owner, tenant, and outsider permissions across every step, CSRF & sensitive-ID rejection, single-use/revoked/expired invites, file magic-byte checks, edited-item re-review, permanent move-in locking, missing AI keys (`"AI is not set up yet"`), upstream AI failure recovery, multimodal base64 AI payloads, manual comparisons, human `Agree`/`Disagree` decisions, read-only chat guardrails, notifications, append-only activity history, over-deposit & unresolved-dispute balances, and Settlement PDF contents.

---

## Free-Tier Deployment

1. **Firebase**: Enable Email/Password Authentication, create Cloud Firestore, deploy `firebase/firestore.rules` (`firebase deploy --only firestore:rules`), and copy `FIREBASE_WEB_API_KEY` + single-line `FIREBASE_SERVICE_ACCOUNT` JSON for Render.
2. **Cloudinary**: Copy `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` to Render.
3. **Render (Backend)**: Deploy as a free Node Web Service (see `render.yaml`):
   - Build command: `npm ci && npm run build -w shared && npm run build -w server`
   - Start command: `node server/dist/index.js`
   - Add all environment variables from `server/.env.example` in the Render dashboard.
4. **Vercel (Frontend)**: Import repo with Root Directory `client` (Vite preset). In `client/vercel.json`, add a rewrite before the SPA fallback pointing `/api/:path*` to `https://<your-render-service>.onrender.com/api/:path*` so session and CSRF cookies stay same-origin over HTTPS.

---

## Asset Credits

Photos: Pexels (free license). 3D models: Poly Haven (CC0) — see `design-assets/CREDITS.md`.
