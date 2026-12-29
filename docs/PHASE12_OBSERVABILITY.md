# Phase 12 operational observability

Phase 12 is proposed as an operational diagnostics phase following the
Phase 11 deployment verification tools.

## 12.1 Incident diagnostics

Global administrators can request

```text
GET /api/admin/diagnostics?windowMinutes=5
```

Supported windows are 1, 5 and 15 minutes, with 5 as the default. The response
uses the standard API envelope and is marked `Cache-Control: no-store`.
Authenticated callers need global access and an admin or owner role where
a role is present, matching the existing global access policy. With
authentication disabled, the endpoint is restricted to loopback requests.

The backend keeps 15 fixed one-minute buckets per process. Each snapshot
includes the current minute and the preceding selected number of buckets.
The current bucket can be partial, so the actual interval is shorter than
the nominal window. `windowStartMs` and `capturedAtMs` identify the interval.

The summary includes completed and aborted requests, 4xx and 5xx counts,
slow requests of at least one second and approximate p50/p95 latency upper
bounds. A null latency bound indicates no completed requests or a quantile
above the largest 30-second bucket. Requests rejected before the HTTP
instrumentation middleware are outside the sample.

Signals identify a server-error or abort rate of at least 5% across at least
20 requests, or a slow-request rate of at least 5% across at least 20 completed
requests. These are advisory signals. They do not send notifications or
change service behavior. Data is process-local, resets on restart and
contains no request paths, identities, headers or bodies.

## Remaining increments

- **12.2** Add bounded dependency health summaries with failure transitions.
- **12.3** Add durable job and scheduler incident signals.
- **12.4** Define configurable service objectives and notification delivery.
- **12.5** Add an administrator view and validate operational workflows.
