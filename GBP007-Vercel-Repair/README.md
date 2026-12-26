# GBP007 — Vercel repair candidate

The original ZIP uses a Vite development server and a separate api/index.ts handler. There is no Firebase database adapter. server/store.ts reads and rewrites office-store.json under /tmp in serverless mode. Presence of Firebase variables incorrectly changes the storage health indicator. The included data file contained zero appointments and zero complaints. It is excluded here. No live records are migrated.

## Deploy as a clean project tree

1. Use the folder containing package.json as the Vercel project root. Replace the old source tree on a branch, keeping a backup. Do not overlay the new files while retaining api/index.ts or bun.lock. Commit api/index.mjs (generated) and package-lock.json. Do not commit .env files.
2. Use Node 24.x, Vite, npm ci, npm run build, output dist. The complete repository must be deployed, including the api folder. Uploading dist alone will omit the API.
3. Configure server environment variables in Vercel separately for Preview and Production. Use a new private PostgreSQL database for Preview. DATABASE_URL is a pooled PostgreSQL connection string with TLS from your database provider. Grant access to create tables in a dedicated schema on first launch. ADMIN_PASSWORD is a strong random password of at least 16 characters, SESSION_SECRET a separate random secret of at least 32 characters. Use a secret manager. Never prefix these variables with VITE_. Leave VITE_API_BASE_URL empty. Optional ADMIN_TOTP_SECRET is for the existing admin TOTP feature. Redeploy after setting secrets.
4. Open /api/health for process status, then /api/ready for actual database access. A 503 means check Vercel runtime logs for GBP readiness and the request ID. GET /api/schedule and /api/public/settings must return JSON. Check /admin with the office email and configured admin password. The existing environment-admin login uses password and optional TOTP, without requiring a specific email.
5. In Preview create a future open session and book it, then register a test complaint and verify tracking after reload. Check the admin dashboard and status update. Promote only after the live Preview works. Retain the existing domain and QR. Avoid testing with real citizen information.
6. Before replacing an existing database, export and reconcile any real data separately. Revert by restoring the prior deployment and its environment. No automatic deletion or import is performed.

## Scope and limits

A small-office repair preserving the existing record structure. Writes use PostgreSQL row locking, with one JSONB office state row and a separate bytea table for evidence. Every request loads the office state. Normalize and paginate before large-scale usage. Only use a private database, restrict admin access and configure backups. The existing process-local rate limits and logout revocation need a shared store for multi-instance enforcement. No external notification worker or OTP provider is set up in this package. Leave provider settings blank. Existing combined attachment uploads may exceed host request size limits. Test large uploads before launch.

Local development without DATABASE_URL still uses the original local file mode through npm run dev. The bundled Vercel handler always requires PostgreSQL. Run npm run build:api after changing server code. test-office.mjs uses a disposable local database only. Do not point the tests at production.
