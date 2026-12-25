# GBP007 · Janata Darbar
Standalone source kit built on the v5 public pages. No real registrations, passwords or schedules are bundled. Serve at the root of a dedicated origin. Opening index.html directly or hosting public alone will not provide a working office.

## Run locally
Install Node.js 24 and Python 3 with Pillow. From the extracted folder in Bash or zsh use

    export ADMIN_PASSWORD="$(openssl rand -hex 24)"
    printf '%s\n' "$ADMIN_PASSWORD"
    export HOST=127.0.0.1 PORT=3000 ORIGIN=http://127.0.0.1:3000
    npm start

Save that password privately. Reuse it on restart or set a new one to rotate access. Use the exact ORIGIN with no trailing slash. Visit http://127.0.0.1:3000/admin and publish a future session in IST. Visit http://127.0.0.1:3000/ separately. The dashboard uses English. The public experience supports Marathi, Hindi and English. One office password, one-hour sessions, no separate staff accounts. The reference plus phone unlocks the status and booking cancellation. Never put personal or confidential details in visible updates.

Alternatively after setting the password above, use

    docker build -t gbp-office .
    docker run --rm -p 127.0.0.1:3000:3000 -v gbp-office-data:/data -e ADMIN_PASSWORD -e ORIGIN=http://127.0.0.1:3000 gbp-office

## Hosting and operations
Single continuously running Node process, HTTPS reverse proxy and durable private disk required. Set ORIGIN to the exact public https origin. Mount /data in Docker. Do not deploy this SQLite build on ephemeral or replicated servers. To use managed serverless hosting, migrate to persistent managed storage with transactional booking first. Set TRUST_PROXY=1 only behind a trusted proxy that overwrites X-Real-IP and blocks direct access. Without it a shared proxy may share the rate limit. Use TLS, request size limits, protected backups, identity-based admin access and MFA before public intake. Review consent, retention, deletion and recovery procedures with the office. There is no automated deletion. Limit access to the database and backups, which include phone numbers and photos. Keep .env and data outside public. Confirm office details and contact information before publishing. No live deploy included.

## Messages
In-app tracking works without external services. To send optional mobile alerts, connect an authorized HTTPS webhook using NOTIFY_URL and NOTIFY_TOKEN on the server. The receiver must accept JSON POST with Authorization Bearer and Idempotency-Key and route messages through the office's own approved SMS/WhatsApp provider. JSON includes id, ref, status, tries, phone (Indian 10 digits), lang, token, at (UTC), venue. Use the reference as private information. Only opted-in events are queued when configured. Webhook HTTP 2xx means accepted, not handset delivery. Six attempts with backoff. Failed items stay in queue for operator review. No retrospective sends when switching on. Check delivery with your provider. No real SMS, WhatsApp or OTP credentials included.

## Verification
Local browser test with disposable data exercised admin authentication, session creation, public mobile booking, rejection when full, tracking, cancellation, complaint with image, administrator viewing the image, resolution and citizen status refresh. Check the deployed URL, reverse proxy, backups, offline behavior and notification integration separately. Do not enter real data during acceptance testing.
