# Phase 6 and 7 release verification

## Phase 6

The application shares light, dark and system theme preferences across routes.
Project onboarding prioritizes API import, requirements, execution and reports.
Test data and knowledge are optional. The example OpenAPI download is a
contract template. Configure an authorized server before executing it.

Browser checks cover public and workspace theme persistence, mobile navigation,
registration screens and selected project journeys. Review keyboard access,
contrast and small-screen layouts on real devices before release.

## Phase 7 identity

MongoDB-backed accounts support email verification, password recovery,
TOTP authenticators, single-use recovery codes and session revocation.
Account security is available under Settings → Security. Save recovery codes
when shown. Enabling or disabling MFA signs out existing account sessions.

Verified registration defaults on in production and staging. Set
TESTFORGE_REQUIRE_VERIFIED_EMAIL=true to enable it elsewhere. An explicit false
disables it for new registrations.
Existing accounts without an emailVerified field remain eligible to sign in.
Configure TESTFORGE_PUBLIC_URL as the public HTTPS origin, SMTP_HOST, MAIL_FROM
and the existing SMTP connection settings. Set TESTFORGE_SECRET_STORE_KEY to a
base64-encoded 32-byte key for authenticator encryption. Preserve this key
across restarts and backups. Restrict MongoDB access to the application role
with permission to create indexes on the account security collections.

Verification links expire after one hour and password reset links after
15 minutes. Links use URL fragments, which are removed from browser history
when opened. Session records expire after 12 hours. Logout revokes the current
session when the server is reachable and always clears local state. An
unreachable server may retain a session until expiration.

## Release verification

Run typecheck, lint, tests, production builds and browser tests. Test SMTP
delivery, verification, recovery, MFA enrollment and session revocation against
a disposable MongoDB deployment. Existing sessions without a session ID must
sign in again to manage sessions.

Use explicit CORS and the secret store key. Terminate HTTPS at the edge and
redirect HTTP there. Run preflight, backup/restore and staging smoke tests.
Review the website launch checklist for legal, analytics and deployment
decisions. Configure shared edge rate limits for multiple instances.
Existing signed service tokens and API keys retain their separate lifecycle.
