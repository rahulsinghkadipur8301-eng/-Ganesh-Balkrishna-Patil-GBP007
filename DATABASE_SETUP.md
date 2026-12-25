# Database Setup & Storage Architecture — GBP007

## Current Storage Modes
Check live status anytime at `/admin` → **System Health** or `GET /api/health`.
- **`local-disk` (Persistent Node Server / Local Dev):** Stores transactional JSON atomically in `data/office-store.json` and private uploads in `data/uploads/` (mode `0600`).
- **`ephemeral-tmp` (Vercel Serverless without external DB):** Falls back to `/tmp/gbp007-data` so the serverless function never crashes on read-only `/var/task`, **but records are temporary across cold starts**. Do not rely on `/tmp` for permanent citizen records.

## Existing Firebase Rules & Indexes
The project includes hardened configuration files for Cloud Firestore & Storage:
- `firestore.rules` — denies all public reads/writes to citizen PII; restricts admin access to authenticated roles.
- `storage.rules` — keeps evidence and resolution uploads private.
- `firestore.indexes.json` — indexes for sessions, appointments, and complaints.

## Recommended Production Option
1. **Option A (Simplest Permanent Disk):** Run `npm run build && npm start` on Cloud Run (with persistent volume), Railway, or Render, and set `VITE_API_BASE_URL` on Vercel to that backend URL.
2. **Option B (Vercel + Cloud Firestore):** Set `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, and `FIREBASE_STORAGE_BUCKET` in Vercel and migrate `server/store.ts` mutations to Firestore transactions using `firebase-admin`.

## Backup & Rollback
- Back up `data/office-store.json` and `data/uploads/` daily if using disk storage.
- Never commit `data/` or real `.env` secrets to Git.
