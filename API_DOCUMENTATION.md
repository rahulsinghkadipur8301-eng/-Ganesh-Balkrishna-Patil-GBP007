# API Documentation — GBP007 Janata Darbar

All responses use `application/json` (except binary photo downloads and CSV exports) and `Cache-Control: no-store`. Unknown `/api/*` paths return JSON `404` (`code: "ROUTE_NOT_FOUND"`).

## Public Endpoints
| Method | Route | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Minimal safe API & storage health status |
| `GET` | `/api/public/settings` | Office contact details, map/Instagram URLs, registration toggle |
| `GET` | `/api/schedule` | Published upcoming Janata Darbar sessions with live seat counts |
| `GET` | `/api/display` | Public live token display (zero citizen PII) |
| `GET` | `/api/queue` | Alias for `/api/display` |
| `GET` | `/api/verify/:token` | Opaque QR verification (non-PII confirmation) |
| `POST` | `/api/appointments` | Transactional appointment booking (idempotency supported) |
| `POST` | `/api/appointments/cancel` | Citizen appointment cancellation (releases capacity once) |
| `POST` | `/api/complaints` | Complaint registration (independent of session schedule) |
| `POST` | `/api/track` | Lookup appointment or complaint by reference + matching mobile number |
| `POST` | `/api/complaints/action` | Citizen add info, confirm resolution, reopen, or rate/feedback |
| `POST` | `/api/citizen/photo` | Download citizen resolution photo (requires ref + phone) |

## Admin Endpoints (Bearer Token Required Except Auth Routes)
| Method | Route | Purpose |
| --- | --- | --- |
| `GET` | `/api/admin/auth-state` | Reports whether first-run setup or env password is active |
| `POST` | `/api/admin/bootstrap` | One-time first super admin creation (locks once claimed) |
| `POST` | `/api/admin/login` | Step 1 login (returns `mfaRequired` + `pendingToken` if 2FA enabled) |
| `POST` | `/api/admin/login/verify-totp` | Step 2 Google Authenticator 6-digit code or recovery code |
| `POST` | `/api/admin/totp/setup` | Generate Base32 secret & `otpauth://` URI for QR enrollment |
| `POST` | `/api/admin/totp/enable` | Confirm 6-digit code, activate 2FA, return 8 recovery codes once |
| `POST` | `/api/admin/totp/disable` | Disable 2FA with valid TOTP or recovery code |
| `GET` | `/api/admin/session` | Validate active session token |
| `GET` | `/api/admin/health` | Protected system diagnostics (never exposes secrets) |
| `POST` | `/api/admin/logout` | Revoke active session token |
| `GET` | `/api/admin/overview` | Full dashboard snapshot for authorized staff |
| `GET` | `/api/admin/attachment/:filename` | Download private evidence/resolution attachment |
| `GET` | `/api/admin/export/:kind` | Formula-safe CSV export (`appointments` or `complaints`) |
