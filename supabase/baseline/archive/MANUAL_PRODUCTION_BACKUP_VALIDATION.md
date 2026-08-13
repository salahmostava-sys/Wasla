# Manual Production Backup Validation

**Branch:** `database-baseline`  
**Date:** 2026-08-13  
**Linked project:** `Muhimmat` (`plxpehtkabmfkdlgjyin`)  
**Plan context:** Free Plan — no scheduled database backups  
**Phase:** Read-only logical export — **no Production schema/data mutations**

---

## Executive verdict

```
MANUAL PRODUCTION BACKUP VERIFIED.
READY TO RE-RUN PRE-PRODUCTION DEPLOYMENT REVIEW.
NO PRODUCTION CHANGES PERFORMED.
```

---

## 1. Backup created

**YES**

Three logical dumps created via official Supabase CLI (`supabase db dump --linked`) against the linked Production project.

| # | Type | Command flags | Output file |
|---|------|---------------|-------------|
| 1 | Schema | default (schema-only) | `.backups/pre-production-2026-08-13/schema.sql` |
| 2 | Data | `--data-only --use-copy` | `.backups/pre-production-2026-08-13/data.sql` |
| 3 | Roles | `--role-only` | `.backups/pre-production-2026-08-13/roles.sql` |

**Storage location:** `d:\Wasla\.backups\pre-production-2026-08-13\` (outside `supabase/migrations/`)

**Git exclusion:** `.backups/` added to `.gitignore` to prevent accidental commit of production data.

---

## 2. Backup type

**Logical backup** (PostgreSQL `pg_dump` via Supabase CLI Docker wrapper)

- Schema: DDL, extensions, functions, policies, grants (no row data)
- Data: `COPY` statements for table data
- Roles: cluster role definitions/grants snippet (managed-project subset)

---

## 3. Backup filenames

| File | Purpose |
|------|---------|
| `schema.sql` | Full schema logical dump |
| `data.sql` | Full data logical dump |
| `roles.sql` | Role-only dump |

---

## 4. File sizes

| File | Size (bytes) | Size (human) |
|------|-------------:|--------------|
| `schema.sql` | 562,171 | ~549 KB |
| `data.sql` | 61,359,051 | ~58.5 MB |
| `roles.sql` | 358 | 358 B |

All files **non-empty**.

---

## 5. SHA-256 hashes

| File | SHA-256 |
|------|---------|
| `schema.sql` | `e89f0c99630882de3823da9076b9b9870972e99e7d5beff628e1dcf2f6ea857e` |
| `data.sql` | `8bdcc80ad7fd783466131744e4e66c038bf27d23fe8bf03bdadd4617620d1271` |
| `roles.sql` | `4350a72b5ec109888e740c17f3eb4da2fcd95ab73af26499538ed0bf615db543` |

---

## 6. Dump command exit status

| Dump | Exit code | Result |
|------|-----------|--------|
| Schema | 0 | **PASS** |
| Data | 0 | **PASS** |
| Roles | 0 | **PASS** (succeeded on retry; first attempt hit local CLI telemetry EPERM unrelated to dump output) |

No `db push`, migration repair, DDL, DML, deploy, or linked reset was performed.

---

## 7. Local restore test

**Result: PASS** (public application schema verified)

Restored into disposable local database `backup_restore_test_20260813` on container `supabase_db_baseline-runtime-validation`:

1. `docker cp` backup files into container (avoids Windows stdin piping issues with `COPY` blocks)
2. `psql -f /tmp/prod_schema.sql`
3. `psql -f /tmp/prod_data.sql`

### Verification

| Check | Result |
|-------|--------|
| Restore completed (public schema) | **YES** |
| Public base tables | **77** |
| `employees` rows | **98** |
| `profiles` rows | **6** |
| `salary_records` rows | **8** |
| `daily_orders` rows | **6,392** |
| `maintenance_logs` rows | **170** |
| `telegram_notification_logs` rows | **437** |

### Restore caveats (non-blocking)

End-of-file errors occurred for **`storage`** and **`auth`** sequences (managed Supabase schemas not fully present in isolated test DB). **Public application data and schema restored successfully** — sufficient for pre-migration recovery validation.

**Production was not used as restore target.**

---

## 8. Production writes performed

**NO**

Only read-only `pg_dump` export via Supabase CLI. No schema changes, no data mutations, no deploy.

---

## Pre-deployment recovery notes

- This manual logical backup satisfies the **Free Plan** gap (no scheduled backups).
- Keep backup files secure locally; do not commit or share.
- For disaster recovery: restore `schema.sql` + `data.sql` to a fresh Postgres instance (or local disposable DB for verification).
- For RLS/policy rollback after deploy: prefer explicit forward corrective migration; use this backup only for catastrophic recovery.

---

## Next step

Re-run `supabase/baseline/archive/PRE_PRODUCTION_DEPLOYMENT_REVIEW.md` checklist with backup verified **YES**, then await explicit human approval before:

```
supabase db push --linked
```

**Do not deploy until approved.**
