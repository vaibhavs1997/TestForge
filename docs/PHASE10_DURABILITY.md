# Phase 10 shared runtime durability

## Implemented

- **10.1** Opt-in PostgreSQL test case history, project isolation, version
  validation and offline migration.
- **10.2** Encrypted PostgreSQL secret storage, validated offline import and
  transactional key rotation. The database stores ciphertext and a key
  fingerprint. The key remains in the deployment secret manager.
- **10.3** Indexed, append-only execution evidence with integrity checks and
  cursor pagination. PostgreSQL audit storage provides shared activity history
  and filters events in the database.
- **10.4** Test case history writes use project advisory locks. Existing
  workspace repositories retain their global writer lock until their
  collection replacement behavior can be safely changed.
- **10.5** PostgreSQL smoke coverage includes migration rollback, rotation,
  independent process contention and process loss before commit.

## Offline deployment

1. Stop all API and worker processes. Back up the database and complete
   application volume together. Preserve the current secret-store key in a
   secure backup. Local maintenance locks cannot detect processes on other
   hosts, so verify shutdown on every host.
2. Complete the [PostgreSQL workspace](POSTGRES_WORKSPACES.md) and
   [jobs](POSTGRES_JOBS.md) upgrades as appropriate. The shared stores require
   registry version 2 or 3. Supply the same existing
   `TESTFORGE_SECRET_STORE_KEY` used to encrypt local secrets. For a development
   installation with a generated key, securely encode the existing
   `data/runtime/secret-store.key` as base64. Never generate a replacement
   before importing existing secrets.
3. From the repository root, with the migration role and the bound volume,
   validate and apply each migration. Commands without `--apply` roll back.

```sh
npm run build:backend
npm run test-history:migrate --workspace backend
npm run test-history:migrate --workspace backend -- --apply
npm run secrets:migrate --workspace backend
npm run secrets:migrate --workspace backend -- --apply
npm run execution-history:migrate --workspace backend
npm run execution-history:migrate --workspace backend -- --apply
npm run audit:migrate --workspace backend
npm run audit:migrate --workspace backend -- --apply
```

Use `--empty` for a missing secret or execution history source only on a
verified fresh installation. It rejects an existing source. Execution history
prefers existing PostgreSQL workspace records over legacy files for the same
project. Migration rejects invalid ownership, duplicate runs and invalid
digests. Source files remain untouched.

4. Grant the runtime role the required table privileges. It needs SELECT on
   `testforge.secret_store_state`, SELECT/INSERT/UPDATE/DELETE on
   `testforge.shared_secrets`, SELECT on
   `testforge.execution_history_state`, SELECT/INSERT on
   `testforge.execution_history`, and SELECT/INSERT on
   `testforge.audit_events`. The role also needs the existing workspace and
   job permissions. Key rotation requires the migration role and update rights
   on the secret state and records.
5. Set these flags consistently on API and worker processes after migration.

```text
TESTFORGE_SHARED_TEST_HISTORY=true
TESTFORGE_SHARED_SECRETS=true
TESTFORGE_SHARED_EXECUTION_HISTORY=true
TESTFORGE_POSTGRES_AUDIT=true
```

Start one backend and verify readiness, an existing credential, a new test
revision, execution evidence and project isolation. The shared stores fail
closed on missing migration state or an incorrect secret key.

## Key rotation

Stop all processes and back up the database and key. Supply the current key
through `TESTFORGE_SECRET_STORE_KEY` and the new key through
`TESTFORGE_NEXT_SECRET_STORE_KEY` using your secret manager. Run the following
commands with the migration role.

```sh
npm run secrets:migrate --workspace backend -- --rotate
npm run secrets:migrate --workspace backend -- --rotate --apply
```

Rotation authenticates and re-encrypts every record in one transaction.
After applying, update the deployment's current key to the new value and
remove the next-key variable before restarting. Old-key processes cannot
write to the shared store. Retain the old key securely for the pre-rotation
backup.

## Recovery and deployment limits

The original files stop receiving writes after activation. To roll back,
stop all processes and restore a matching database, volume, key and release,
or reconcile subsequent writes before switching storage modes. Changing flags
alone can expose stale data.

The legacy workspace writer lock and whole-project test history snapshots
remain performance limits. Multi-replica deployment remains disabled.
The PostgreSQL smoke suite exercises independent processes on one host and
transaction loss, but deployment-specific multi-host verification is still
required. Run `npm run smoke:postgres` with Docker available against the
isolated disposable database before considering a topology change. Review
volume binding, distributed rate limiting, scheduler leases and operational
recovery for that deployment. The single-node runtime locks and configuration
guard remain in force.
