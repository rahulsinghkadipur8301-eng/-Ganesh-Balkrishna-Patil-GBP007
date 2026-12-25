# Vercel Deployment & Environment Setup — GBP007

## Root Cause of the Original 404 Errors
Previously, `vercel.json` only built the static Vite frontend (`dist/`) and had no serverless function handler for `/api/*`. The Express backend lived solely inside `server.ts` using `app.listen(3000)`, so `/api/complaints`, `/api/track`, `/api/schedule`, and `/api/public/settings` returned HTTP 404 on Vercel.

## Fixed Architecture
- `server/app.ts` exports the shared Express API app (`createApiApp()`) with zero `app.listen()` calls.
- `api/index.ts` is the **Vercel Serverless Node Function** handling every `/api/*` request.
- `vercel.json` rewrites `/api/(.*)` directly to `/api/index.ts` **before** the SPA `index.html` fallback and enforces `Cache-Control: no-store` on API responses.
- `server.ts` runs the exact same API app locally alongside Vite middleware (with HMR WebSocket disabled for preview compatibility).
- `public/sw.js` (`gbp-public-v7`) explicitly bypasses `/api/*`, `/admin/*`, `/verify/*`, and `/darbar/display`.

## Vercel Project Settings
- **Framework Preset:** Vite
- **Root Directory:** `.` (project root — must include `api/` and `server/` directories)
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **Node.js Runtime:** 22.x (supported by `@vercel/node`)

## Environment Variables (Vercel → Settings → Environment Variables)
| Variable | Visibility | Environment | Purpose |
| --- | --- | --- | --- |
| `VITE_API_BASE_URL` | Public | Production / Preview | Leave **empty** when using same-origin `/api/index.ts`. Set only if pointing to a separate Node server. |
| `ALLOWED_ORIGINS` | Private | Production | Comma-separated frontend origins if cross-origin (default includes `https://ganesh-patil-gbp007.vercel.app`). |
| `SESSION_SECRET` | Private | Production / Preview | Random 32+ char secret so admin Bearer tokens survive serverless cold starts. |
| `ADMIN_PASSWORD` | Private | Production | Optional env-managed super admin password (min 12 chars). Leave blank to use `/admin` first-run setup. |
| `ADMIN_TOTP_SECRET` | Private | Production | Optional Base32 key for Google Authenticator 2FA on the env-managed super admin account. |
| `FIREBASE_PROJECT_ID` | Private | Production / Preview | Firebase project ID for persistent Firestore storage. |
| `FIREBASE_CLIENT_EMAIL` | Private | Production / Preview | Firebase service account email. |
| `FIREBASE_PRIVATE_KEY` | Private | Production / Preview | Firebase service account private key (with `\n` preserved). |
| `FIREBASE_STORAGE_BUCKET` | Private | Production / Preview | Firebase Storage bucket for private complaint evidence/PDFs. |
| `NOTIFY_URL` / `NOTIFY_TOKEN` | Private | Production | Optional HTTPS webhook for SMS/WhatsApp notification dispatch. |
| `OTP_WEBHOOK_URL` | Private | Production | Optional SMS OTP webhook endpoint. |
| `TRUST_PROXY` | Private | Production | Set to `1` on Vercel/Cloud Run for accurate rate-limit IP extraction. |

## Important Persistence Notice
Vercel serverless functions have an **ephemeral** filesystem (`/tmp/gbp007-data`). Always connect a persistent database (see `DATABASE_SETUP.md`) or host the Node backend on a persistent disk server (Cloud Run / Railway / Render) for permanent production storage.
