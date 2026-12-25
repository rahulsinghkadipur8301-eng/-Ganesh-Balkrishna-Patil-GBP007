# Testing & Verification Checklist — GBP007

## Automated Unit Tests
```bash
npx --yes tsx --test src/utils/gbpHelpers.test.ts server/totp.test.ts
```

## Type Check & Production Build
```bash
npm run lint
npm run build
```

## End-to-End API & Security Checks
1. `GET /api/health` → HTTP 200 JSON.
2. `GET /api/public/settings` → HTTP 200 JSON.
3. `GET /api/schedule` → HTTP 200 JSON (`sessions` array).
4. `GET /api/queue` → HTTP 200 JSON (zero PII).
5. `GET /api/nonexistent` → HTTP 404 JSON (`ROUTE_NOT_FOUND`, never HTML).
6. Unauthenticated `GET /api/admin/overview` and `GET /api/admin/health` → HTTP 401.
7. Admin bootstrap → Google Authenticator setup → verify 6-digit code → logout → login requires 6-digit code → invalid/replayed code rejected (HTTP 401) → valid code succeeds.
8. Create/publish Janata Darbar session → book appointment → concurrent last-seat booking yields `201`/`409` → cancel releases seat once.
9. Register complaint → track with matching mobile succeeds → track with wrong mobile returns 404/no PII → admin internal note hidden from citizen tracking → public update visible.
10. Clean up temporary test records (`rm -rf data/office-store.json data/uploads`) after verification.
