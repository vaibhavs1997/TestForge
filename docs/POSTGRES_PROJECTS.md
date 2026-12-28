# Phase 2.1 — PostgreSQL project registry

This opt-in driver stores project names, IDs, keys, status, ownership, tenant IDs
and timestamps in PostgreSQL. Before the optional [workspace upgrade](POSTGRES_WORKSPACES.md), all remaining module files, encrypted secrets,
scheduler leases and durable jobs still require the original volume and a single
backend. The default is JSON. Existing SQLite project registries require a separate
migration and must stay on SQLite for now.

## Verify in isolation

Run `npm run smoke:postgres` from the repository root with Docker running. This
uses a new PostgreSQL 16 container and a temporary application directory. It leaves
the real registry and configured database untouched.

## Offline cutover from JSON

1. Rehearse on a copy. Stop the backend and workers. Back up the whole application
   volume and preserve its secret-store key separately. Ensure every project folder
   has a record in `backend/data/projects/projects.json` with the correct owner and
   tenant. The importer refuses unregistered API and environment directories, unknown
   fields, invalid IDs and duplicate IDs or keys. It never invents ownership.
2. Provision a dedicated empty PostgreSQL database. Set `TESTFORGE_PROJECT_DATABASE_URL`
   in the server environment to a direct PostgreSQL URL with host and database name.
   Percent-encode credentials and omit URL options. The importer creates the
   `testforge` schema and requires DDL rights. The normal server needs schema usage,
   registry metadata read access, project table read and write access, and read and
   insert on retired IDs. Use a trusted CA. Verified TLS is mandatory in staging
   and production. Set `TESTFORGE_PROJECT_DATABASE_TLS=true` to require it locally.
   The RAG database connection is independent.
3. Keep the original JSON driver selected while running the following commands
   from the repository root. The first validates the local source only. The second
   applies a single database transaction and creates the volume binding.

```sh
npm run projects:migrate --workspace backend
npm run projects:migrate --workspace backend -- --apply
```

For an entirely new volume without a registry, add `--empty` after the npm argument
separator. Never use that option to skip an existing registry. In the compiled backend
image the equivalent entry point is `node dist/commands/migrateProjects.js` from
the application working directory with the volume mounted and the server stopped.

4. Set `PERSISTENCE_DRIVER=postgres` in the server environment. Keep
   `TESTFORGE_ALLOW_SINGLE_NODE_JSON=true` for staging and production. The supplied
   Compose files explicitly select JSON, so override the backend environment in
   Compose too if deploying there. Use the same volume. Run `npm run preflight`
   for a local checkout, then start the application. Confirm the projects driver
   and connectivity at `/ready`. Check project counts, ownership and access
   before allowing writes.

## Failure handling and recovery

The importer checks the original file digest and matches
`data/projects/postgres-volume-id` against the database. Leave both files intact.
An identical retry preserves subsequent database edits. A changed source, a
different database or a mismatched volume stops the cutover. Startup refuses
file-based fallback on a bound volume. New projects are never synchronized back
to the legacy file.

If the migration stops at commit, inspect both the database and volume before
retrying. A marker may exist even if the transaction failed. If the database
committed, retry on the same volume. Otherwise restore the pre-cutover volume and
retry against an empty database. Before any new writes, rollback consists of
restoring the original volume and JSON configuration. After writes begin, recover
the database and volume together from matching backups. Reverting to stale JSON
would lose project changes.

Deletion commits the registry removal and ID retirement together. Workspace
file cleanup happens afterwards. Review any cleanup error manually. Retired IDs
cannot be reused, even when old signed project scopes still exist.
