# RentProof

Deposit-condition evidence for renters. A tenant and an owner agree on what a
property looked like at move-in (rooms, items, photos, notes), lock that record,
then compare it at move-out when deductions are proposed. RentProof tracks the
money math — deposit, accepted deductions, disputed amounts, balance — and
exports a settlement PDF.

**RentProof never transfers money and is not legal advice.**

## Stack

| Layer    | Tech                                                        | Hosting      |
| -------- | ----------------------------------------------------------- | ------------ |
| Frontend | React 19, Vite, TypeScript, Tailwind v4, React Router, Motion, React Three Fiber, lucide-react | Vercel (free) |
| Backend  | Node.js, Express, TypeScript, Zod, PDFKit, Firebase Admin   | Render (free) |
| Data     | Firebase Authentication + Cloud Firestore                   | Firebase (free) |
| Photos   | Cloudinary (private assets, signed delivery)                | Cloudinary (free) |
| Tests    | Vitest + Supertest against the Firebase Emulator            | GitHub Actions |

## Architecture

```
Browser (React, no keys, no Firebase SDK)
   │  same-origin /api only (Vite proxy in dev, Vercel rewrite in prod)
   ▼
Express API ── verifies Firebase ID token (refresh-token → ID-token exchange)
   │            checks tenancy membership + owner/tenant side on every route
   │            double-submit CSRF check on every mutation
   ▼
Firebase Admin SDK ── Firestore (rules deny ALL direct client access)
   │
   └── Cloudinary: photos uploaded as PRIVATE assets; bytes are only ever
       served through GET /api/photos/:id/image after a membership check.
       The browser never sees a permanent Cloudinary URL.
```

Key rules baked into the code:

- **Money is whole paise** (`*Paise` integers) everywhere — never floats.
- **History is append-only**: `responses` and `photos` are never overwritten;
  the latest response per item wins.
- **Locked means locked**: once both sides accept every move-in item the
  tenancy flips to `move_in_locked` and every edit path rejects further
  changes (`CHECKLIST_LOCKED`).
- **Silence is not acceptance**: an owner who never responds leaves the
  tenancy in `awaiting_owner_review` forever.
- **Deductions above the deposit** are reported separately, never clamped.
- **No secrets in the frontend**: no Firebase SDK, no `VITE_` vars, no API
  keys. Auth is entirely backend-mediated via HttpOnly `rp_session` cookies.

## Repository layout

```
client/    React app (port 5173)
server/    Express API (port 4100)
shared/    @rentproof/shared — Firestore types + constants used by both
firebase/  firestore.rules + indexes
server/tests/  Vitest + Supertest suite (runs against emulators)
design-assets/  CC0 model credits (see CREDITS.md)
```

## Local setup

Prerequisites: Node.js 20+, a Firebase CLI (`npm i -g firebase-tools`),
Java 11+ (required by the emulators).

```bash
npm install
cp server/.env.example server/.env   # fill in values (see below)
npm run emulators                    # terminal 1: Auth :9099, Firestore :8080, UI :4001
npm run dev:server                   # terminal 2: API on :4100
npm run dev:client                   # terminal 3: app on http://localhost:5173
```

### `server/.env` values

| Variable | Local value |
| --- | --- |
| `FIREBASE_WEB_API_KEY` | any non-empty string works with the Auth emulator |
| `FIREBASE_AUTH_EMULATOR_HOST` | `127.0.0.1:9099` |
| `FIRESTORE_EMULATOR_HOST` | `127.0.0.1:8080` |
| `FIREBASE_PROJECT_ID` | `demo-rentproof` (must match `firebase emulators` project) |
| `CLOUDINARY_*` | optional locally — uploads return `503 STORAGE_NOT_CONFIGURED` without them |

For real Cloudinary uploads locally, add your Cloudinary credentials too.

## Tests

```bash
# One-shot: boots emulators, runs the suite, shuts down (what CI does)
firebase emulators:exec --only auth,firestore --project demo-rentproof "npm run test -w server"

# Or with emulators already running:
npm run test -w server
```

The suite proves the "done means" guarantees: outsiders get 403 on every
tenancy route, used/expired invites fail, locked records cannot be edited,
dispute → resubmit → accept → lock works end to end, and settlement math
(including over-deposit deductions) is correct.

## Deployment

All steps use free tiers. Do them in order.

### 1. Firebase

1. console.firebase.google.com → **Add project** (e.g. `rentproof-prod`).
   Analytics optional.
2. **Authentication → Sign-in method**: enable **Email/Password** and
   **Google**.
3. **Firestore Database → Create database** (production mode is fine —
   `firebase/firestore.rules` denies all client access anyway).
4. Deploy the rules:
   ```bash
   firebase use <your-project-id>
   firebase deploy --only firestore:rules
   ```
5. **Project settings → General**: copy the **Web API key**
   (this goes in the *backend* env only).
6. **Project settings → Service accounts → Generate new private key**:
   download the JSON. Minify it to one line — it becomes
   `FIREBASE_SERVICE_ACCOUNT`.

### 2. Cloudinary

1. cloudinary.com → sign up free → Dashboard.
2. Copy **Cloud name**, **API Key**, **API Secret** into the backend env.
   Photos are uploaded with `type: "private"`; delivery uses signed URLs
   generated per request, so nothing is publicly addressable.

### 3. Backend on Render

1. render.com → **New → Web Service** → connect this repo.
2. Settings:
   - **Root directory**: `.` (monorepo)
   - **Build command**: `npm ci && npm run build -w shared && npm run build -w server`
   - **Start command**: `node server/dist/index.js`
3. **Environment** — add every variable from `server/.env.example` with
   production values (`NODE_ENV=production`, real Firebase + Cloudinary
   values). Do **not** set the emulator hosts.
4. Deploy. Note the `*.onrender.com` URL — that's your API.

### 4. Frontend on Vercel

1. vercel.com → **Add New → Project** → import this repo.
2. Framework preset: **Vite**. Root directory: `client`.
3. Add a `vercel.json` in `client/` (or project settings) rewriting `/api/*`
   to your Render URL so the frontend stays same-origin:

   ```json
   {
     "rewrites": [{ "source": "/api/:path*", "destination": "https://YOUR-APP.onrender.com/api/:path*" }]
   }
   ```

   > Cookies are `SameSite=Lax` + `Secure` in production. If you serve the
   > frontend and API on different sites, set `CLIENT_ORIGINS` on Render to
   > your Vercel domain and confirm cookie `Domain`/CORS behave — the
   > rewrite above avoids this entirely by keeping everything same-origin.

4. Deploy. Your live link is the `*.vercel.app` URL.

### 5. Verify

- Sign up two accounts, create a tenancy as owner, copy the invite link,
  accept it as the tenant in another browser.
- Walk the whole flow: checklist → submit → owner review → lock →
  move-out photos → deductions → settlement PDF.

## Security notes

- Firestore rules (`firebase/firestore.rules`) deny all direct client access.
- Every `/api` route requires a valid Firebase ID token (exchanged from the
  HttpOnly session cookie) **and** a CSRF header matching the `rp_csrf`
  cookie on mutations.
- Photos are private Cloudinary assets; the only way to see bytes is
  `GET /api/photos/:id/image`, which checks membership first.
- Rate limiting (global + stricter auth limits), Helmet, Zod validation on
  every input, upload type/size checks, SHA-256 recorded per photo.
- No Aadhaar, bank details, or ID documents are collected anywhere.
- Secrets scan: `git log -p` and the build output contain no keys; only
  `.env.example` files (empty values) are committed.

## Asset credits

Photos: Pexels (free license). 3D models: Poly Haven (CC0) — see
`design-assets/CREDITS.md` for the full list with authors and sources.
