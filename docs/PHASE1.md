# TestForge Phase 1 verification

The verified target is a single backend with persistent storage. The Windows ARM64
checkout ran Node 24.19.0. Docker used Node 22 Alpine and nginx. The tests used
isolated fixture data and disposable secrets.

## Changes and evidence

| Area | Result |
| --- | --- |
| Installation | A normal npm ci succeeded without skipping installation scripts. Node's built-in SQLite replaced the native compiler dependency. CI, PRs, releases and images use Node 22. |
| SQLite | New and legacy project tables, ownership after reopening, duplicate keys, malformed files and offline recovery passed. The default driver remains JSON. |
| Environment | Local setup preserves existing configuration. A fresh setup binds the development backend to 127.0.0.1 without login. The Compose development frontend publishes on loopback by default. Do not expose this development configuration publicly. |
| Test data | Project-scoped dataset creation, editing, copying, deletion, row editing and reload passed. Copies include columns and row values. Relationships, mappings and active reservations stay with the original. An interrupted copy may remain visible for review. |
| Sources and generators | The existing field-rule editor supports source selection and dynamic values. Supported generator names include string, email, UUID, integer, number, boolean, date and datetime. Other names use a generated string. |
| Concurrency | Six parallel writes, edits and exclusive reservations passed. An additional reservation returned HTTP 409. Distributed coordination and multiple replicas are rejected for all drivers. |
| AI | The provider dialog distinguishes adapter capabilities from connectivity. Simulated and unavailable streams follow generation policy. Adapters without native streaming return one buffered result followed by completion. |
| Recovery | Offline restore checks identity, schema, size, count, file hashes and the staged copy. Tests recovered SQLite and JSON together and rejected damaged backups. Keep the deployment encryption key separately and encrypt backup storage. |
| Containers | The staging smoke test built both images, proved readiness, loaded the browser shell, exercised the API proxy, rejected anonymous project access and retrieved an authenticated project after restart. The test stack was removed. |
| Dependencies | npm audit --omit=dev reported zero findings for the workspace and both standalone application lockfiles. |

## Repeat the checks

Run these commands in the workspace root on a clean checkout. Use a dedicated local test environment.

```sh
npm ci
npm run setup:local
npm run preflight
npm run typecheck
npm run lint
npm run test:coverage --workspace backend
npm run test:coverage --workspace frontend
npm run build
npm run smoke:compiled --workspace backend
npx playwright install chromium
npm run test:e2e
npm audit --omit=dev
npm run smoke:docker
```

| Suite | Passed | Line coverage |
| --- | ---: | ---: |
| Backend | 382 | 67.73% |
| Frontend | 151 | 83.37% of the configured reusable core |
| Playwright | 13 | Browser and HTTP workflows |

Both configured coverage gates passed. Playwright rebuilt both applications.
The browser tests exercised project creation, provider labels, dataset persistence,
suite execution and report generation. Some scenarios use API setup. Contract
import, scheduling and policy checks are covered through HTTP fixtures.

## Limits

These checks do not establish production load capacity, complete browser coverage,
or live connectivity to AI models, MongoDB, PostgreSQL, Jira or SMTP. Email was
rendered locally. No external message was sent. SQLite may emit Node's experimental
feature warning. Vite reports large chunks. Raw backups still need encrypted storage.
The production deployment and Phase 2 migration have not been performed.
