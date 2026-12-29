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

## 12.2 Dependency monitoring

A background sampler checks project storage, MongoDB and optional RAG health.
Disabled dependencies are reported explicitly. The last 32 state transitions
are retained in process memory. Readiness endpoints continue to perform their
own checks and retain their existing response format. Database names,
connection strings and driver errors are excluded from the admin view.

## 12.3 Jobs and scheduler

PostgreSQL registry version 3 exposes aggregate queued, running and failed
job counts, expired running leases, oldest queue age, and active scheduler
leases. Counts are shared database observations. File-backed jobs are reported
as disabled for this view. Worker counts require TESTFORGE_WORKER_HEARTBEATS
on the API and workers for separate roles. Without it, remote worker presence
is unknown. An embedded worker is counted locally. Scheduler evaluation status
and failure counts describe the current API process only.

## 12.4 Objectives and delivery

Configure these optional environment variables on the API process.

| Variable | Default | Meaning |
| --- | --- | --- |
| OBS_MIN_REQUESTS | 20 | Minimum HTTP sample size |
| OBS_ERROR_RATE | 0.05 | Combined server error and abort fraction |
| OBS_SLOW_RATE | 0.05 | Fraction of completed requests taking at least one second |
| OBS_QUEUE_AGE_MS | 300000 | Oldest queued job alert threshold |
| OBS_SAMPLE_INTERVAL_MS | 30000 | Sampling interval |
| OBS_NOTIFICATION_COOLDOWN_MS | 300000 | Repeat interval for active alerts |
| OBS_WEBHOOK_URL | unset | HTTPS operator webhook destination |
| OBS_WEBHOOK_TOKEN | unset | Optional bearer token for the webhook |

HTTP objectives use the five-minute process-local window. Alerts cover
unhealthy dependencies, HTTP error and slow rates, scheduler failures,
unavailable job storage, expired job leases, queue age and absent monitored
workers when queued work exists. The webhook receives JSON containing
`source`, `alert`, `state` and `atMs`. Events are sent on firing and resolution,
with repeats during sustained incidents. Failed delivery is retried on the next
sample using the latest state. Delivery state is process-local and can be
lost on restart. Multiple API replicas can send duplicate notifications.
Configure a deduplicating receiver or external monitoring for durable,
fleet-wide alerting. Use a public HTTPS destination. Outbound network policy
blocks private, loopback and metadata addresses, and redirects are disabled.
Keep tokens in the deployment secret store.

## 12.5 Administrator view

Open **Operations** in the header or visit `/admin/observability`.
The page refreshes every 30 seconds and provides 1, 5 and 15 minute HTTP
windows, dependency transitions, job and scheduler status, objectives and
delivery status. The API is `GET /api/admin/observability?windowMinutes=5`.
It requires global administrator access and is restricted to loopback when
authentication is disabled. Responses use `Cache-Control: no-store`.

For an operational check, verify a healthy sample, interrupt a dependency
in staging, confirm an unhealthy transition and firing notification, restore
the dependency, and confirm recovery. Verify queue and worker signals against
the shared PostgreSQL database and confirm a non-global account receives 403.
Exercise webhook failure and recovery with an approved staging receiver.
Production deployment, real provider delivery and multi-host behavior require
separate environment verification. Keep multi-replica deployment gated on the
existing topology evaluation and deployment preflight.
