# Pre-Production Deployment Review

**Branch:** `database-baseline`  
**Date:** 2026-08-13  
**Migration under review:** `20260813000000_production_security_hardening.sql`  
**Phase:** Read-only / dry-run only — **no Production writes performed**

---

## Executive verdict

```
PRE-PRODUCTION DEPLOYMENT REVIEW PASSED.
EXACTLY ONE MIGRATION READY FOR PRODUCTION.
AWAITING HUMAN APPROVAL TO DEPLOY.
NO PRODUCTION CHANGES PERFORMED.
```

**Re-review date:** 2026-08-13 (post manual logical backup)  
**Prior block resolved:** Manual logical backup verified — see `MANUAL_PRODUCTION_BACKUP_VALIDATION.md` and §3 below.

---

## 1. Git state

| Check | Result |
|-------|--------|
| Branch | `database-baseline` |
| Latest commit | `4ddd1568 feat(db): finalize validated database baseline` |
| Migration file exists | **YES** — `supabase/migrations/20260813000000_production_security_hardening.sql` |

**Untracked (not deployed):** baseline validation docs, candidate SQL, `.tmp/` harness artifacts, new timestamped migration file.

---

## 2. Linked Supabase project

| Field | Value |
|-------|-------|
| Project ref | `plxpehtkabmfkdlgjyin` |
| Project name | `Muhimmat` |
| Region | `ap-south-1` |
| Remote DB host | `db.plxpehtkabmfkdlgjyin.supabase.co` |
| Postgres version | `17.6.1.141` |
| Status | `ACTIVE_HEALTHY` |
| Repo `supabase/config.toml` `project_id` | `plxpehtkabmfkdlgjyin` (matches linked ref) |

**THIS IS THE INTENDED PRODUCTION PROJECT:** **YES**

Evidence: repository `config.toml`, linked CLI project, and CI baseline workflow reference the same ref (`docs/archive/system-audit/2026-07-25/13_DEVOPS_AUDIT_AR.md`).

No credentials, connection strings, or API keys are recorded in this report.

---

## 3. Backup / recovery readiness

**BACKUP / RECOVERY READINESS = VERIFIED**

Manual logical backup completed and validated per `MANUAL_PRODUCTION_BACKUP_VALIDATION.md`.

| Check | Result |
|-------|--------|
| `schema.sql` exists | **YES** (562,171 bytes) |
| `data.sql` exists | **YES** (61,359,051 bytes) |
| `roles.sql` exists | **YES** (358 bytes) |
| All dumps exited 0 | **YES** |
| Files non-empty | **YES** |
| Local restore verification | **PASS** (public schema; 77 tables; key row counts verified) |
| Backup location | `.backups/pre-production-2026-08-13/` (gitignored) |
| Scheduled Supabase backups (Free Plan) | **NO** — manual logical backup satisfies pre-deploy requirement |

**Backup type:** Logical (`supabase db dump --linked`) — schema + data + roles  
**Production restore triggered:** **NO**  
**PITR enabled:** **NO** (Free Plan; disaster recovery via manual logical backup files)

Backup file hashes documented in `MANUAL_PRODUCTION_BACKUP_VALIDATION.md` (not repeated here to avoid duplication).

---

## 4. Migration history

**Command:** `supabase migration list --linked`

| Check | Result |
|-------|--------|
| Local versions | **285** (includes pending) |
| Remote versions applied | **284** |
| Production latest migration | **`20260812003000`** |
| Production includes through `20260812003000` | **YES** |
| Production contains `20260813000000` | **NO** |
| Local-only before `20260813000000` | **NONE** |
| Remote-only migrations | **NONE** |
| Local/remote aligned through `20260812003000` | **YES** |
| Pending production migration count | **1** |

---

## 5. Dry run

**Command:** `supabase db push --linked --dry-run`

```
DRY RUN: migrations will *not* be pushed to the database.
Would push these migrations:
 • 20260813000000_production_security_hardening.sql
seeds: []
```

| Check | Result |
|-------|--------|
| Actual `db push` executed | **NO** |
| Pending migrations in dry-run | **1** |
| Pending filename | `20260813000000_production_security_hardening.sql` only |
| Unexpected additional migrations | **NONE** |

---

## 6. Migration content hash

| File | SHA-256 (executable `BEGIN;`…`COMMIT;`) | SHA-256 (full file) |
|------|------------------------------------------|---------------------|
| Validated candidate | `f7bd45856769348ae7ee0fa76098a8e93626c7b727f668e3f7939cf27d3da5a1` | `e6e96000e90e8bf7b06c627202d05a71c0078816b7bdd486be168ba94359aa4f` |
| Timestamped migration | `f7bd45856769348ae7ee0fa76098a8e93626c7b727f668e3f7939cf27d3da5a1` | `d8de0c338a4661a46d3f1bab7070abb50584b8a1de521aef55e28a2e076f7304` |

**CONTENT UNCHANGED SINCE LOCAL VALIDATION:** **YES**

(Full-file hash differs only due to migration header comment; executable SQL is identical.)

---

## 7. Production drift check (read-only)

**Commands:** `supabase db query --linked` against Production catalog (SELECT only)  
**Compared to:** `PRODUCTION_PARITY_AUDIT.md` pre-migration expectations (2026-08-13)

### `telegram_notification_logs` privileges (current Production)

| Grantee | Privileges |
|---------|------------|
| `anon` | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
| `authenticated` | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
| `service_role` | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |

Matches prior audit (**Category C** — client grants still present; migration will revoke).

### RLS SELECT preconditions (unchanged since parity audit)

| Table | Current Production state (summary) | Matches prior audit |
|-------|-----------------------------------|---------------------|
| `locked_months` | OR-tail → any active user | **YES** |
| `maintenance_logs` | Legacy policies + unified OR-tail → any active user | **YES** |
| `vehicle_mileage_daily` | OR-tail → any active user | **YES** |
| `salary_scheme_tiers` | OR-tail → any active user | **YES** |
| `pricing_rules` | OR-tail → any active user | **YES** |
| `salary_tiers` | admin/finance OR any active user | **YES** |
| `scheme_month_snapshots` | OR-tail → any active user | **YES** |
| `employee_roles` | admin/hr OR any active user | **YES** |
| `maintenance_invoices` | bare `is_active_user` | **YES** |
| `maintenance_invoice_items` | bare `is_active_user` | **YES** |

**Production drift detected:** **NO** — state consistent with parity audit; migration preconditions unchanged.

---

## 8. Deployment impact

Migration contains **only**:

- `REVOKE` / `GRANT` on `telegram_notification_logs`
- `DROP POLICY IF EXISTS` + `CREATE POLICY` (SELECT) on 10 tables

| Risk category | Present |
|---------------|---------|
| Table DROP | **NO** |
| Column DROP | **NO** |
| DELETE / TRUNCATE data | **NO** |
| Data rewrite | **NO** |
| Function body replacement | **NO** |
| Payroll calculation changes | **NO** |
| Schema redesign | **NO** |

**Transaction:** single `BEGIN`/`COMMIT` block — brief metadata locks on policy catalog during `DROP POLICY`/`CREATE POLICY`; no table rewrites.

**Lock risk:** Low–medium. Policy DDL is fast; brief exclusive locks on affected tables during policy swap. No long-running table scans.

**Access impact (expected):** Some roles lose SELECT on compensation/maintenance tables; telegram client direct table access removed. Server `service_role` telegram workflows preserved (SELECT/INSERT/UPDATE only).

---

## 9. Rollback strategy (documentation only — not executed)

**Do not use `migration repair` as rollback.**

### Normal rollback (RLS / privilege issue)

1. **Diagnose** — identify affected table/policy/grant via `pg_policies` and `information_schema.role_table_grants`.
2. **Forward corrective migration** — author explicit SQL restoring intended access (new timestamped file), validated locally, deployed via normal `db push`.
3. **Verify** — behavioral smoke for affected roles/workflows.

### Disaster recovery

- Manual logical backup at `.backups/pre-production-2026-08-13/` (`schema.sql` + `data.sql` + `roles.sql`) is the primary recovery path for catastrophic failure.
- PITR is not enabled on Free Plan.
- For routine RLS rollback after deploy, use forward corrective migration — not backup restore.

### Telegram-specific

If server telegram logging breaks: verify `service_role` retains SELECT/INSERT/UPDATE; check application uses admin/service client, not anon/authenticated direct table access.

---

## 10. Historical reset issue (separate from deploy)

| Item | Status |
|------|--------|
| Cold-start replay fails at | `20260226083236_a06ac86d-f40a-4105-8231-3099763861e3.sql` |
| Cause | Pre-existing syntax error (`DROP TRIGGER … ON public.handle_new_user()`) |
| Historical file modified | **NO** |
| Blocks forward deploy to Production at `20260812003000` | **NO** |
| Baseline/adoption technical debt | **YES** — fix separately, not during this security deploy |
| Windows `UnicodeEncodeError` in `replay_baseline.py` | Test tooling only (cp1252 piping); does not affect Production deploy |

---

## 11. Review checklist summary

| # | Item | Result |
|---|------|--------|
| 1 | Intended linked project confirmed | **YES** |
| 2 | Backup verified | **YES** — **VERIFIED** (manual logical backup) |
| 3 | PITR status | **Disabled** (Free Plan; manual logical backup in place) |
| 4 | Local/remote migration history aligned | **YES** |
| 5 | Production current latest migration | **`20260812003000`** |
| 6 | Pending migrations count | **1** |
| 7 | Pending migration filename | `20260813000000_production_security_hardening.sql` |
| 8 | `db push --dry-run` result | **Exactly 1 migration; no seeds** |
| 9 | Migration hash verified | **YES** |
| 10 | Production drift detected | **NO** |
| 11 | Destructive SQL present | **NO** (policy/grant DDL only) |
| 12 | Seed included | **NO** |
| 13 | Migration repair required | **NO** |
| 14 | Historical reset issue documented | **YES** (§10) |
| 15 | Production writes performed | **NO** |

---

## 12. Re-review recheck (2026-08-13, post-backup)

Read-only recheck of items that could have changed since initial review:

| Check | Result |
|-------|--------|
| Backup readiness | **VERIFIED** |
| Migration history aligned | **YES** (through `20260812003000`; pending `20260813000000` only) |
| Pending migrations | **1** |
| Dry-run | **Exactly** `20260813000000_production_security_hardening.sql` |
| Executable hash | **Unchanged** — `f7bd45856769348ae7ee0fa76098a8e93626c7b727f668e3f7939cf27d3da5a1` |
| Production drift | **NO** (spot-check matches prior review) |
| Production writes | **NO** |
| Actual `db push` | **NOT RUN** |

**Deploy gate:** Awaiting explicit human approval before `supabase db push --linked`.
