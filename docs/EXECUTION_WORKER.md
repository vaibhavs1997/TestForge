# Phase 2.4 separate execution worker

The default `embedded` role runs scheduling and execution in the API process.
For an optional split, configure PostgreSQL registry version 3 and use the same
application release, working directory, persistent volume, secret-store key and
database configuration for both processes.

Start the API first with `TESTFORGE_EXECUTION_ROLE=api`. After readiness succeeds,
start `npm run start:worker --workspace backend` with
`TESTFORGE_EXECUTION_ROLE=worker`. Both require `PERSISTENCE_DRIVER=postgres`.
The worker also requires the normal validated server environment including PORT
and NODE_ENV. It does not listen for HTTP requests. Set
`TESTFORGE_WORKER_CONCURRENCY` to an integer from 1 to 16, default 1.

The API retains scheduling and authorization. The worker claims durable jobs,
renews leases and executes suites. SIGTERM and SIGINT drain active work before
closing database connections. Stop both processes before maintenance or migration.
Volume locks permit one API and one dedicated worker. Maintenance requires both
locks. An embedded API also holds the worker lock.

This split requires a shared filesystem on the same host. Local secrets, audit
records, activity streams and runtime history remain process or volume dependent.
Live activity events emitted by the worker are not forwarded to API subscribers.
Use execution and report endpoints to inspect persisted results. Multiple hosts
and multiple worker processes on the same volume are currently unsupported.
The existing distributed coordination mode remains disabled.

For local verification with Docker run `npm run build` followed by
`node e2e/run-e2e.mjs --postgres --split`. The test provisions an isolated
PostgreSQL database and temporary application volume.
