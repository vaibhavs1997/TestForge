# Phase 10 shared runtime durability

## 10.1 Shared test case history

The first increment adds an opt-in PostgreSQL history store for test case
versions used by generation, coverage, data overrides and the AI workbench.
Project snapshots are read and written inside the existing workspace
transaction. Writers use its advisory lock, preserving version ordering across
processes. Reads and edits are scoped to the authorized project. Stale version
edits are rejected. JSON installations retain their file-backed history.

This increment uses one snapshot per project. Large histories still require
whole-snapshot reads and writes. The workspace writer lock remains global.
Multi-host deployment remains unsupported until the remaining runtime
dependencies are addressed.

## Offline upgrade

1. Upgrade the [PostgreSQL workspaces](POSTGRES_WORKSPACES.md) to registry
   version 2 or 3. Stop all API and worker processes. Back up the database and
   complete application volume together, including the secret-store key.
2. Use the migration role and the same bound volume and database configuration.
   From the repository root run

```sh
npm run test-history:migrate --workspace backend
npm run test-history:migrate --workspace backend -- --apply
```

The first command validates in a transaction and rolls it back. The second
imports project histories and commits the migration marker. The migration
rejects malformed histories, orphan versions and missing or foreign
requirements. The source file remains intact. Repeating apply leaves the
shared history unchanged. For a fresh installation with no source file,
use `--empty` on both commands. Never use it to bypass a missing volume.

3. Grant the runtime role SELECT on `testforge.test_history_migration` and
   SELECT, INSERT, UPDATE and DELETE on `testforge.workspace_records` as
   described in the workspace upgrade. Set
   `TESTFORGE_SHARED_TEST_HISTORY=true` on every API and worker process.
4. Start the services and verify an existing version, a new generated design,
   a data override and project isolation. Startup fails if the marker is
   missing or the workspace version is unsupported.

## Rollback

Stop all processes before changing storage mode. The legacy file stops
receiving writes after activation. Restore a matching database, volume and
application release or reconcile subsequent shared writes before returning to
file storage. Switching the flag alone can expose stale history.

## Remaining work

- Move secret storage and rotation to a shared, independently managed backend.
- Persist runtime activity and history needed across replicas.
- Replace global writer serialization with narrower locks and bounded
  history queries where measurements justify it.
- Validate failure recovery and multi-host operation with real PostgreSQL
  and deployment-specific tests before enabling multiple replicas.
