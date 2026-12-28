# Website launch checklist

This review covers the repository and local production build. Verify the deployed domain and its edge configuration before announcing launch.

| Item | Status | Action |
| --- | --- | --- |
| 1. Privacy Policy | Draft added | Review the policy against actual data handling. Add the operator, contact, retention and applicable rights before public launch. |
| 2. Terms & Conditions | Draft added | Obtain business and legal review and add the applicable commercial and jurisdiction details. Registration links to both documents. |
| 3. Frontend secrets | Source review | Keep secrets on the backend. Never put credentials in VITE_* variables or frontend assets. Scan the deployed bundle and rotate any previously exposed credentials. |
| 4. HTTPS | Deployment required | Terminate TLS at the public reverse proxy, redirect HTTP to HTTPS, enable HSTS after confirming TLS, and restrict direct backend access. The local container listens on HTTP. |
| 5. Cookie consent | Conditional | The default public page has no analytics or advertising trackers. Review storage and third-party integrations before enabling them. Obtain consent where required and provide a way to change the choice. |
| 6. Title and description | Added | Public pages have descriptions and route-specific titles. |
| 7. Social preview | Added | Configure the public origin at build time so the preview image has an absolute HTTPS URL. Verify with the target social platform after deployment. |
| 8. Favicon | Added | The browser icon is served at /favicon.png. |
| 9. Sitemap and robots | Configurable | robots.txt is built automatically. Set TESTFORGE_PUBLIC_SITE_URL to the public HTTPS origin to generate sitemap.xml for /, /privacy and /terms. |
| 10. Image alternatives | Reviewed | The brand image is decorative alongside the visible brand name. Give future informative images meaningful alt text. |
| 11. Image size | Optimized | The displayed brand mark uses a small WebP. Social previews are served separately. |
| 12. Page speed | Local test | The browser launch test records navigation timings. Run a production Lighthouse test on mobile and a throttled network after deployment. |
| 13. Contrast | Improved | Primary colors and action backgrounds were adjusted. Run an accessibility audit and check all interactive states in both themes. |
| 14. Mobile | Local test | The browser test checks navigation, registration and horizontal overflow at 375px. Check additional real devices and zoom before launch. |
| 15. Missing pages | Added | Unknown client routes display a custom 404. Configure the hosting edge to return HTTP 404 for unknown public routes if required for search indexing. |
| 16. Broken links | Local test | Public anchor targets and legal navigation are checked by the browser test. Verify external links on the deployed site. |
| 17. Form validation | Improved | Registration checks input length and email format in the browser and backend. Server-side validation remains authoritative. |
| 18. Spam protection | Basic protection | Login and registration have separate rate limits in production. Configure trusted proxy hops and shared edge limits for multi-instance deployments. Add verification or challenges if abuse warrants it. |
| 19. Analytics | Decision needed | No analytics provider is enabled. Choose a provider and retention policy, assess consent, then integrate and verify events without collecting secrets or project data. |
| 20. Calls to action | Updated | Registration and workspace actions lead to real flows. The nonfunctional newsletter form was removed. Confirm pricing and plan claims with the product owner. |

## Deployment configuration

Set TESTFORGE_PUBLIC_SITE_URL to an HTTPS origin such as https://testforge.example before building the frontend. Docker Compose passes this variable as a build argument. Rebuild when the origin changes. Without it, the build omits the sitemap and uses relative social image URLs for local development.

Set TESTFORGE_TRUSTED_PROXIES on the backend only when it is behind controlled proxies. Use comma-separated explicit IP addresses or CIDRs, such as 127.0.0.1,10.20.0.0/24. The default trusts no forwarded addresses. Restrict network access to the backend, and configure the public edge to overwrite untrusted forwarding headers. Rate limits are process-local and reset on restart.

Run npm run typecheck, npm run lint, npm test and npm run test:e2e before release. Run npm run performance:bundle after building. Test the actual public HTTPS URL, HTTP redirect, social image, sitemap, robots file and response status at the deployed edge. Keep the drafts and analytics decision on the launch owner’s review list.
