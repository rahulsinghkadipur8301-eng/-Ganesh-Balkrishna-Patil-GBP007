# Admin Console & Google Authenticator Setup — GBP007

## How to Access the Admin Panel
1. **From the Website Menu:** Open the **☰** menu drawer, scroll to **Citizen Services**, and click **Admin Entry** (directly below **Live Token Display**).
2. **Direct URL:** Navigate straight to `/admin` (for example, `https://your-domain/admin` or `https://ganesh-patil-gbp007.vercel.app/admin`).

## First-Time Administrator Setup
1. Open `/admin`.
2. If no admin exists and `ADMIN_PASSWORD` is unset, complete the **First-Run Super Admin Setup** form (name, email, and a password of at least 12 characters).
3. You are automatically directed to the **Google Authenticator** tab to secure your account.

## Enabling Google Authenticator (2FA)
1. Install **Google Authenticator** on your Android or iPhone.
2. In `/admin` → **Google Authenticator**, click **Start Google Authenticator Setup**.
3. Open Google Authenticator → tap **+** → **Scan a QR code** (or enter the Base32 manual setup key).
4. Enter the 6-digit code shown in the app and click **Activate Google Authenticator**.
5. Save the **8 one-time recovery codes** offline — each works once if you lose your phone.

## Signing In Afterwards
1. Open `/admin` (or click **Admin Entry** in the menu).
2. Enter your email and password.
3. Enter the current 6-digit code from **Google Authenticator** (or a recovery code).

## Environment-Managed Super Admin
If `ADMIN_PASSWORD` is set in server environment variables, it grants `super_admin` access. To also enforce Google Authenticator on that account, set `ADMIN_TOTP_SECRET` to a valid Base32 secret added to your Google Authenticator app.

## Roles & Daily Workflows
- **Super Admin:** Team management, settings, Google Authenticator, system health, sessions, complaints, appointments, exports, audit logs.
- **Office Admin:** Publish/edit Janata Darbar sessions, manage departments, notifications, reports/CSV exports.
- **Staff:** Check in citizens, call next token, update complaint statuses, upload resolution evidence, add internal/public notes.
- **Viewer:** Read-only overview and audit logs.
