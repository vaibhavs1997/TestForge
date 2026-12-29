# Phase 6 and 7 release verification

## Phase 6

The application now shares the stored theme preference across landing, public
and workspace routes. The workspace theme selector supports light, dark and
system preferences. Project onboarding prioritizes API import, requirements,
execution and reports. Test data and knowledge remain available as optional steps.
The example OpenAPI download is a contract template. Configure an authorized
server before executing it.

Review keyboard navigation, contrast and small-screen layouts on real devices
before release. The automated browser gate covers selected journeys.

## Phase 7 account recovery

Account recovery is available for MongoDB-backed enterprise login. Configure
TESTFORGE_PUBLIC_URL as the public HTTPS origin, SMTP_HOST, MAIL_FROM and the
existing SMTP connection settings. Reset links expire after 15 minutes and
are single-use. The token is carried in the URL fragment and removed from
browser history on opening the page. Password changes revoke account sessions
issued before the change. Recovery requests are rate limited in production.

Test SMTP delivery and reset against a disposable MongoDB deployment before
launch. Configure edge rate limits for multiple instances. Existing signed
service tokens and API keys retain their separate authorization lifecycle.

## Deployment checks

Use the production configuration validation, explicit CORS origin and secret
store key. Terminate HTTPS at the edge and redirect HTTP there. Run preflight,
backup/restore and staging smoke tests. Review the website launch checklist for
legal, analytics and deployment decisions. MFA, verified signup and a
user-facing device/session inventory require a separate identity design and
remain open until implemented and verified.
