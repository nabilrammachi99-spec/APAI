---
name: connect-pg-simple esbuild fix
description: Why createTableIfMissing:true fails in esbuild bundles and how to work around it.
---

## Rule
Always set `createTableIfMissing: false` when using `connect-pg-simple` in an esbuild-bundled server. Pre-create the session table via raw SQL instead.

**Why:** `connect-pg-simple` reads `table.sql` from the package directory at runtime to create its session table. esbuild bundles produce a single `.mjs` file without that SQL asset, so the read fails with `ENOENT: no such file or directory, open '.../dist/table.sql'`, causing every request that first touches the session store to throw a 500.

**How to apply:** Before starting the server for the first time (and in any DB migration script), run:
```sql
CREATE TABLE IF NOT EXISTS user_sessions (
  sid     VARCHAR   NOT NULL COLLATE "default",
  sess    JSON      NOT NULL,
  expire  TIMESTAMP(6) NOT NULL,
  CONSTRAINT user_sessions_pkey PRIMARY KEY (sid) NOT DEFERRABLE INITIALLY IMMEDIATE
) WITH (OIDS=FALSE);
CREATE INDEX IF NOT EXISTS idx_user_sessions_expire ON user_sessions (expire);
```
Then configure the store with `createTableIfMissing: false, tableName: "user_sessions"`.
