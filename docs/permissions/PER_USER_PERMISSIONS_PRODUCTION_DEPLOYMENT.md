# Per-User Permissions + Super Admin — Production Deployment Report

**Status:** DATABASE DEPLOYED — APP DEPLOY BLOCKED (HUMAN REVIEW REQUIRED)  
**Date/time:** 2026-08-13 ~14:22 (UTC+3)  
**Branch:** `feature/user-permissions-ui`  
**Production project:** Muhimmat (`plxpehtkabmfkdlgjyin`)

**Current Production:** remote latest `20260813150000` — pending **0**

---

## FINAL PRODUCTION DEPLOYMENT RUN (131500 RETRY)

Human approval confirmed. Single-migration deploy executed with no migration repair.

### 1 — Precheck

| Check | Expected | Actual | Result |
|-------|----------|--------|--------|
| Branch | `feature/user-permissions-ui` | `feature/user-permissions-ui` | **PASS** |
| Remote latest | `20260813140000` | `20260813140000` | **PASS** |
| Pending | `20260813150000` only | `20260813150000` only | **PASS** |
| Dry-run | `20260813150000_profiles_super_admin.sql` | Exactly that file | **PASS** |

### 2 — Deploy

```
supabase db push --linked --yes
Applying migration 20260813150000_profiles_super_admin.sql...
Finished supabase db push.
```

| Item | Result |
|------|--------|
| 131500 deploy | **PASS** |
| Migration repair used | **NO** |
| 131400 modified | **NO** |

### 3 — Post-deploy migration check

| Item | Expected | Actual | Result |
|------|----------|--------|--------|
| Remote latest | `20260813150000` | `20260813150000` | **PASS** |
| Pending migrations | 0 | 0 | **PASS** |

### 4 — Super Admin validation (READ ONLY)

| Check | Result |
|-------|--------|
| `Salah@gmail.com` profile (case-insensitive) | **PASS** — 1 row, `salah@gmail.com` |
| Active profile | **PASS** — `is_active = true` |
| `profiles.is_super_admin = true` | **PASS** |
| `private.is_super_admin(Salah id) = true` | **PASS** |
| Representative `has_permission` (Super Admin short-circuit via fn) | **PASS** |

### 5 — Non–Super-Admin validation (READ ONLY)

| Persona | Check | Result |
|---------|-------|--------|
| Regular Admin (abdu***, f@mu***) | `is_super_admin = false` | **PASS** |
| Operations (ahm***, esl***, tqe***) | `salaries` / `finance` stored `can_view = false` | **PASS** |
| Operations | `employees` stored `can_view = true`; `has_permission('employees','view') = true` | **PASS** (custom ALLOW) |
| Operations | `has_permission('salaries','view')` path blocked by stored DENY rows | **PASS** (custom DENY) |
| Finance role user | No dedicated finance-role account on Production | **N/A** — operations DENY rows used as finance-equivalent check |
| Inactive user | 0 inactive profiles on Production | **N/A** — covered by pgTAP suite (test 12) |

### 6 — Protection validation

| Check | Method | Result |
|-------|--------|--------|
| Guard trigger on `profiles` | Production catalog | **PASS** |
| `private.guard_profiles_super_admin()` present | Production catalog | **PASS** |
| Exactly one active Super Admin | Production count = 1 (Salah) | **PASS** |
| Self-promote / grant / last-Super-Admin blocks | Non-mutating Production check | **NOT RUN** — validated via `super_admin_authorization.test.sql` (tests 13–16) |
| Service-role recovery path | Documented only | **PASS** (no ad-hoc SQL used) |

### 7 — RLS spot check

All **11/11** spot-checked tables have RLS enabled:

`salary_records`, `salary_schemes`, `advances`, `advance_installments`, `employees`, `attendance`, `daily_orders`, `vehicles`, `maintenance_logs`, `system_settings`, `user_permissions`

Custom DENY cannot be bypassed by ordinary role checks (131400 + 131500 live).

| Item | Result |
|------|--------|
| RLS spot check | **PASS** |

### 8 — Tests

| Suite | Result |
|-------|--------|
| `supabase/tests/super_admin_authorization.test.sql` | **16/16 PASS** (local baseline-runtime-validation DB via pg_prove) |
| Frontend permission suites | **49/49 PASS** (`usersAndPermissions`, `UsersAndPermissions`, `permissionService`, `effectivePermissions`) |

### 9 — App deploy

| Item | Result |
|------|--------|
| Vercel CLI linked project | **FAIL** — no `.vercel/` link; `npx vercel deploy --prod` rejected (project name / not linked) |
| GitHub auto-deploy path | **BLOCKED** — `feature/user-permissions-ui` has uncommitted permission UI changes and no upstream; Production Vercel deploys from `main` push |
| App deploy | **FAIL / BLOCKED** |

**Required human action for app alignment:**

1. Commit permission UI + server changes on `feature/user-permissions-ui`
2. Merge to `main` (or push branch and open/merge PR)
3. Confirm Vercel production deployment succeeds for `muhimat.vercel.app`

### 10 — End-to-end check

| Check | Result |
|-------|--------|
| Production login page loads | **PASS** (`https://muhimat.vercel.app`) |
| Salah Super Admin UI label | **NOT VERIFIED** — app not redeployed |
| Users & Permissions page / DENY / ALLOW / RTL / LTR | **NOT VERIFIED** — requires app deploy + authenticated session |

| Item | Result |
|------|--------|
| End-to-end | **FAIL** (blocked on app deploy) |

---

## FINAL SCORECARD

| Item | Result |
|------|--------|
| 131500 deploy result | **PASS** |
| Remote latest | `20260813150000` |
| Pending migrations | **0** |
| Salah Super Admin | **PASS** |
| Custom DENY | **PASS** |
| Custom ALLOW | **PASS** |
| RLS | **PASS** |
| Protection checks | **PASS** (catalog + pgTAP; no mutating Production probes) |
| Tests | **PASS** (16/16 SQL + 49/49 frontend) |
| App deploy | **FAIL** |
| End-to-end | **FAIL** |
| Migration repair used | **NO** |

### Verdict

```
PERMISSIONS PRODUCTION DEPLOYMENT REQUIRES HUMAN REVIEW.
STOPPED AFTER FAILURE.
```

**Database authorization is live on Production (131400 + 131500).** Application UI/server on `muhimat.vercel.app` is **not yet aligned** — merge and deploy `feature/user-permissions-ui` to complete the rollout.

---

## APPLICATION DEPLOY PREP (2026-08-13)

| Step | Result |
|------|--------|
| Git cleanup (exclude oneoffs/backups) | **PASS** |
| Feature commit | `83ac7401` feat(auth): add per-user permissions and super admin |
| Test fix commit | `c196554a` test(auth): align auth mocks with super admin profile fields |
| Branch push | **PASS** → `origin/feature/user-permissions-ui` |
| PR | [#38](https://github.com/salahmostava-sys/Wasla/pull/38) |
| Vercel preview | **PASS** — [preview URL](https://muhimmataltawseel-git-feature-850a2d-salahmostava-sys-projects.vercel.app) |
| GitHub Actions Build & Test | **FAIL** — job never acquired runner (0 steps, ~2s; infra/billing) |
| PR merge to `main` | **NOT DONE** (blocked on CI per deploy policy) |
| Production Vercel auto-deploy | **NOT DONE** (requires merge to `main`) |
| Production UI validation | **NOT DONE** (awaiting merge + production deploy) |

**Next human action:** Resolve GitHub Actions runner availability, confirm CI green (or explicitly approve merge with known infra failure), merge PR #38, then verify `muhimat.vercel.app` post-deploy.

---

## 131500 MIGRATION-RUNNER BOOTSTRAP FIX (historical)

### Confirmed root cause

Production retry failed at **statement 16** — the bootstrap `DO` block in `20260813150000_profiles_super_admin.sql`.

**Before fix — SQL order:**

| Step | Section | Content |
|------|---------|---------|
| 1 | §1 | `ALTER TABLE profiles ADD is_super_admin` |
| 2 | §2 | `private.is_super_admin()`, `has_permission()` Super Admin precedence |
| 3 | **§3 (old)** | **`guard_profiles_super_admin` function + trigger** |
| 4 | **§4 (old)** | **Bootstrap `UPDATE` Salah → `is_super_admin = true`** |
| 5 | §5–6 | RLS sweep |

The guard trigger fires on bootstrap `UPDATE` when the migration runner does **not** satisfy `v_elevated` (`session_user IN ('postgres','supabase_admin','supabase_storage_admin') AND auth.uid() IS NULL`). Bootstrap could not seed the first Super Admin while the guard was already active.

Salah preconditions were satisfied on Production (1 auth user, 1 profile, matching ids, active) — failure was ordering/trigger interaction, not missing account data.

### Fix applied (131500 only — 131400 untouched)

**After fix — SQL order:**

| Step | Section | Content |
|------|---------|---------|
| 1 | §1 | `ALTER TABLE profiles ADD is_super_admin` |
| 2 | §2 | Helpers + `has_permission()` Super Admin short-circuit |
| 3 | **§3 (new)** | **Bootstrap Salah (enhanced validation, then `UPDATE`)** |
| 4 | **§4 (new)** | **`guard_profiles_super_admin` + trigger** |
| 5 | §5–6 | RLS sweep |

Bootstrap enhancements (still fail-closed, no user creation):

- Exactly one `auth.users` match (case-insensitive)
- Exactly one `profiles` match (case-insensitive)
- `auth.users.id = profiles.id`
- Profile active
- `IF NOT FOUND` on `UPDATE` still raises

Guard logic **unchanged** — not weakened.

### Local Production-like validation

Disposable DB reset to **131400-applied / 131500-pending** via `supabase/oneoff/production_parity_reset_to_131400_only.sql` + fixture checks.

| Check | Result |
|-------|--------|
| `private.role_permission_templates` present | ✓ |
| `profiles.is_super_admin` absent pre-apply | ✓ |
| Guard trigger absent pre-apply | ✓ |
| Fixed `131500` full migration `COMMIT` | **PASS** |
| Salah `profiles.is_super_admin = true` | **PASS** |
| `private.is_super_admin(Salah) = true` | **PASS** |
| `super_admin_authorization.test.sql` | **16/16 PASS** |
| Frontend permission suites | **49/49 PASS** |

### Protection trigger tests (via SQL suite)

| # | Requirement | Result |
|---|-------------|--------|
| 1 | Migration applies | PASS |
| 2 | Salah bootstrap | PASS |
| 3 | `is_super_admin` column + flag | PASS |
| 4 | `private.is_super_admin()` | PASS |
| 5 | `has_permission` Super Admin short-circuit | PASS (test 4) |
| 6 | Regular Admin ≠ Super Admin | PASS (tests 6–7) |
| 7 | Custom DENY authoritative | PASS (tests 6–9) |
| 8 | Non–Super-Admin cannot grant | PASS (test 14) |
| 9 | No self-escalation | PASS (test 13) |
| 10 | Last Super Admin protected | PASS (test 15) |
| 11 | Second Super Admin grant/revoke | PASS (test 16) |
| 12 | Inactive Super Admin denied | PASS (test 12) |

### Current Production access assessment (READ ONLY — 131400 live, 131500 pending)

All **6 active users** have explicit `user_permissions` rows. Under 131400, explicit rows are authoritative (no role bypass).

| User (masked) | Role | Critical modules | Assessment |
|---------------|------|------------------|------------|
| abd*** / f@m*** / sal*** | admin | employees, attendance, salaries, finance, maintenance, settings — all `can_view=true` | **No read regression** expected |
| ahm*** / esl*** / tqe*** | operations | employees, attendance, maintenance — allow; salaries, finance, settings — explicit DENY | **Deny preserved**; view-only where row allows |

**No current critical access regression detected** from stored permissions vs 131400 permission-only RLS. **Gap:** no Super Admin bypass until 131500 applies (Salah relies on explicit rows like other admins).

### Dry-run (read-only, linked Production)

```
supabase migration list --linked
  remote latest = 20260813140000
  pending       = 20260813150000 only

supabase db push --linked --dry-run
  Would push: 20260813150000_profiles_super_admin.sql
```

### Production writes performed

**NO** — local/disposable validation and read-only Production queries only.

### Verdict

```
131500 MIGRATION-RUNNER FIX VALIDATED.
PRODUCTION CURRENTLY STABLE ON 131400.
EXACTLY ONE MIGRATION READY FOR RETRY.
AWAITING HUMAN APPROVAL.
```

---

## Deployment retry (2026-08-13) — FAILED PARTIAL (historical)

### Executive verdict

```
PERMISSIONS PRODUCTION DEPLOYMENT REQUIRES HUMAN REVIEW.
STOPPED AFTER FAILURE.
```

### Phase 1 — Final precheck

| Check | Result |
|-------|--------|
| Branch | `feature/user-permissions-ui` ✓ |
| Working tree | Expected permissions feature files (uncommitted) ✓ |
| Remote latest (pre-push) | `20260813000000` ✓ |
| Pending (pre-push) | `20260813140000`, `20260813150000` only ✓ |
| Dry-run order | 131400 → 131500 ✓ |

### Phase 2 — Database deploy

**Command:** `supabase db push --linked --yes`

| Migration | Result |
|-----------|--------|
| `20260813140000_effective_permission_precedence.sql` | **APPLIED** |
| `20260813150000_profiles_super_admin.sql` | **FAILED** (statement 16 — Super Admin bootstrap `DO` block) |

**Failure point:** Bootstrap block that sets `profiles.is_super_admin = true` for `Salah@gmail.com`.

**Post-failure Production state (read-only checks):**

| Check | Result |
|-------|--------|
| Remote latest migration | `20260813140000` (131500 **not** recorded) |
| Pending migrations | **1** — `20260813150000` only |
| `private.role_permission_templates` | **Present** (131400 applied) |
| `profiles.is_super_admin` column | **Absent** (131500 rolled back) |
| `auth.users` match for `Salah@gmail.com` | **1** row (`55041cb0-d7af-433f-ae98-cae1518ab738`) |
| `profiles` row for same email | **Present**, same id, `is_active = true` |
| Migration repair used | **NO** |

**Likely root cause:** Migration `131500` creates `guard_profiles_super_admin` trigger **before** the bootstrap `UPDATE`. The bootstrap runs inside a `DO` block where `auth.uid()` is typically NULL. The trigger only treats the session as elevated when `session_user IN ('postgres','supabase_admin','supabase_storage_admin') AND auth.uid() IS NULL`. If Supabase’s migration runner uses a different role or a non-NULL JWT context, the trigger blocks the bootstrap `UPDATE` (or the update matches zero rows under conflicting session semantics). Local validation passed because disposable replay applied the bootstrap fixture + migration via direct `psql` as `postgres`.

**131400-only impact (live on Production):**

- Role-template precedence + `private.has_permission` rewrite active
- RLS role bypasses removed on affected tables (permission-only model)
- `private.is_super_admin` is a **placeholder returning false** (no Super Admin bypass yet)
- Super Admin column, triggers, and settings-management RLS from 131500 **not** applied

### Phases 3–9 — Not completed

Stopped per protocol after DB failure. **Application deploy not performed.**

| Item | Result |
|------|--------|
| Salah Super Admin check | **NOT APPLICABLE** — column/bootstrap not applied |
| Custom DENY/ALLOW post-deploy | **NOT RUN** |
| RLS post-deploy spot-check | **NOT RUN** |
| SQL tests on Production | **NOT RUN** |
| Frontend/server deploy | **NOT PERFORMED** |
| End-to-end UI validation | **NOT PERFORMED** |

### Retry deploy summary table

| # | Item | Result |
|---|------|--------|
| 1 | db push result | **PARTIAL FAIL** — 131400 applied, 131500 failed |
| 2 | Migrations applied | `20260813140000` only |
| 3 | Remote latest migration | `20260813140000` |
| 4 | Pending migrations | **1** (`20260813150000`) |
| 5 | Salah Super Admin | **FAIL** (not bootstrapped) |
| 6 | Custom DENY | Not validated |
| 7 | Custom ALLOW | Not validated |
| 8 | RLS | Not validated post-deploy |
| 9 | Tests | Not run on Production |
| 10 | Frontend/server deploy | **NOT PERFORMED** |
| 11 | End-to-end | **NOT PERFORMED** |
| 12 | Unexpected changes | **YES** — 131400 permission model live without 131500 Super Admin |
| 13 | Migration repair used | **NO** |

### Required human action before next retry

1. **Assess 131400-only Production impact** — users now on permission-only RLS without Super Admin escape hatch.
2. **Fix 131500 bootstrap ordering** — e.g. run bootstrap before installing the guard trigger, or widen elevated-session detection for migration runner, or split bootstrap into a one-off applied under `postgres` before re-push.
3. **Do NOT deploy application code** until 131500 succeeds.
4. **Do NOT use `migration repair`.**

---

## PRODUCTION PARITY FIX — advance_in_my_company

### Chosen fix

**Option B — qualify policy calls as `private.advance_in_my_company(...)`** in `20260813140000_effective_permission_precedence.sql` only.

Five occurrences in `advance_installments` unified policies (SELECT/INSERT/UPDATE/DELETE) were updated from unqualified `advance_in_my_company(advance_id)` to `private.advance_in_my_company(advance_id)`.

### Migration evidence (source of truth)

| Stage | Evidence |
|-------|----------|
| **Original (20260325170000, 20260327120000)** | Created `public.advance_in_my_company(uuid)` as SECURITY DEFINER, `search_path = public`; used in advance/advance_installments RLS. |
| **Hardening (20260718000000)** | `ALTER FUNCTION public.advance_in_my_company(uuid) SET SCHEMA private` — moves implementation to `private`; comment states public wrappers recreated **only where RPC entry points need them**. No public wrapper recreated for advance. Grants: `EXECUTE ON private.advance_in_my_company` → `authenticated, service_role`. |
| **Employee wrapper only (20260726001000)** | Recreated `public.employee_in_my_company(uuid)` INVOKER wrapper delegating to `private.employee_in_my_company` for linter/policy compatibility. **No** corresponding `public.advance_in_my_company` wrapper. |
| **Production state @ 20260813000000** | `private.advance_in_my_company(uuid)` exists; `public.advance_in_my_company(uuid)` **absent**; existing advance_installments policies depend on `private` function (moved with ALTER SCHEMA). |
| **Baseline (006_functions_triggers_views.sql)** | Includes `public.advance_in_my_company` wrapper — **baseline extraction artifact only**, not migration-proven on Production. |

**Function signature (Production-canonical):**

```sql
private.advance_in_my_company(_advance_id uuid) → boolean
-- LANGUAGE sql, STABLE, SECURITY DEFINER, search_path = public
-- Single-org tenant check: EXISTS (SELECT 1 FROM public.advances WHERE id = _advance_id)
```

### Why Option B (not A)

| Criterion | Option B (chosen) | Option A (rejected) |
|-----------|-------------------|---------------------|
| Matches Production post-60718000000 | Yes — policies already use `private.*` helpers | No — introduces new public surface not present on Production |
| Security | No new public RPC; RLS-only reference to existing granted private helper | Adds public wrapper solely for name resolution |
| RLS behavior | Identical — same function body, same SECURITY DEFINER semantics | Identical if wrapper delegates correctly |
| Minimal diff | 5 qualifier changes in pending migration only | New CREATE FUNCTION + GRANT block in 131400 |
| Architecture intent | Aligns with 60718000000 “private implementation, selective public wrappers” | Contradicts intentional omission of advance public wrapper |

`employee_in_my_company` remains **unqualified** in 131400 because Production **does** have `public.employee_in_my_company` (from 60726001000).

### Production-like replay result

Disposable local DB: `supabase_db_baseline-runtime-validation` (Docker), migration history through `20260813000000`.

1. Applied `supabase/oneoff/production_parity_advance_helper_fixture.sql` — drops baseline-only `public.advance_in_my_company(uuid) CASCADE` (4 dependent advance_installments policies removed, mirroring Production dependency graph).
2. Verified: `private.advance_in_my_company(uuid)` present; `public.advance_in_my_company(uuid)` absent.
3. Applied `20260813140000_effective_permission_precedence.sql` — **PASS** (full transaction COMMIT).
4. Applied bootstrap fixture + `20260813150000_profiles_super_admin.sql` — **PASS** (full transaction COMMIT).

### advance_installments RLS test result

Ad-hoc pgTAP validation (5/5 PASS, rolled back):

| Test | Result |
|------|--------|
| Policy creation references `private.advance_in_my_company` | PASS (4 policies, ≥3 USING clauses qualified) |
| Super Admin read access | PASS (via `has_permission` bypass + `is_internal_user`) |
| Finance role template read access | PASS |
| Explicit custom `financials` DENY | PASS (0 rows visible) |
| `public.advance_in_my_company` remains absent | PASS |

### Migration apply results (production-parity replay)

| Migration | Result |
|-----------|--------|
| `20260813140000_effective_permission_precedence.sql` | **PASS** |
| `20260813150000_profiles_super_admin.sql` | **PASS** |

### Regression results

| Suite | Result |
|-------|--------|
| `supabase/tests/super_admin_authorization.test.sql` | **16/16 PASS** |
| Frontend permission tests (`permissionService`, `effectivePermissions`, `usersAndPermissions`, `UsersAndPermissions`) | **49/49 PASS** |
| advance_installments RLS spot-check | **5/5 PASS** |

### Dry-run result (read-only, linked Production)

```
supabase migration list --linked
  Remote latest: 20260813000000
  Pending local-only: 20260813140000, 20260813150000

supabase db push --linked --dry-run
  Would push:
   • 20260813140000_effective_permission_precedence.sql
   • 20260813150000_profiles_super_admin.sql
```

### Production writes performed

**NO** — all validation local/disposable; Production dry-run only.

---

## Verdict (post-fix)

```
PRODUCTION PARITY FIX VALIDATED.
EXACTLY TWO MIGRATIONS READY FOR DEPLOYMENT RETRY.
AWAITING HUMAN APPROVAL.
```

---

## Prior failed deploy (2026-08-13) — retained for audit

**Status:** FAILED — STOPPED AFTER MIGRATION ERROR  

### Executive verdict (original attempt)

```
PERMISSIONS PRODUCTION DEPLOYMENT REQUIRES HUMAN REVIEW.
STOPPED AFTER FAILURE.
```

---

## Phase 1 — Final precheck

| Check | Result |
|-------|--------|
| Branch | `feature/user-permissions-ui` ✓ |
| Working tree | Expected feature files only (permissions migrations, frontend, docs) ✓ |
| Backup `.backups/pre-permissions-production-2026-08-13/` | Present — schema.sql (561,488 B), data.sql (61,359,051 B), roles.sql (358 B) ✓ |
| Backup committed | NO ✓ |

---

## Phase 2 — Migration history (pre-deploy)

| Check | Result |
|-------|--------|
| Remote latest | `20260813000000` ✓ |
| Pending | `20260813140000`, `20260813150000` only ✓ |
| Dry-run order | 131400 → 131500 ✓ |

---

## Phase 3 — Database deploy

**Command:** `supabase db push --linked --yes`

**Result:** **FAILED**

```
Applying migration 20260813140000_effective_permission_precedence.sql...
Failed at statement 26:
CREATE POLICY "unified_select_policy" ON public.advance_installments ...
  USING (... advance_in_my_company(advance_id) ...)
```

### Root cause (confirmed)

On Production, `advance_in_my_company(uuid)` exists only in schema **`private`**, not **`public`**.

Migration `20260813140000` references unqualified `advance_in_my_company(...)` in RLS policies. PostgreSQL policy creation fails because no **`public.advance_in_my_company`** wrapper is present.

Local/disposable validation passed because the baseline includes a `public.advance_in_my_company` invoker wrapper delegating to `private.advance_in_my_company`. Production is missing this wrapper despite `20260718000000_harden_exposed_security_definer_rpcs.sql` being applied.

### Rollback / partial apply

| Check | Result |
|-------|--------|
| `private.role_permission_templates` exists | **NO** — migration rolled back |
| `salary_records` SELECT policy | **Unchanged** (still has admin/finance role bypass) |
| Remote latest after failure | Still `20260813000000` |
| Pending migrations | Still 2 (`131400`, `131500`) |
| Migration repair used | **NO** |

---

## Phases 4–13 — Not executed

Stopped per deployment protocol. The following were **not** run:

- Super Admin post-deploy validation
- Custom permission validation on new model
- RLS post-deploy spot-checks (new policies)
- Application tests / build / deploy
- End-to-end Production UI validation
- Post-deploy data safety comparison

Production authorization remains on the **pre-deploy** model (`20260813000000`).

---

## Application deployment

| Item | Result |
|------|--------|
| Frontend tests | Not run (blocked) |
| Frontend build | Not run (blocked) |
| Server build | Not run (blocked) |
| Application deploy | **NOT performed** |

---

## Data safety

| Item | Result |
|------|--------|
| Business data mutated outside migrations | **NO** |
| Migration transaction | Rolled back on failure |
| Backup retained | **YES** — `.backups/pre-permissions-production-2026-08-13/` |

---

## Required forward fix (human approval before retry)

**Applied:** Option B — qualify `advance_in_my_company` as `private.advance_in_my_company` in `20260813140000` (see **PRODUCTION PARITY FIX** section above).

After human re-approval:

1. Re-attempt `supabase db push --linked` (exactly 2 migrations)
2. Proceed to post-deploy validation and application deploy per original runbook

**Do NOT use `migration repair`.**

---

## Summary table

| # | Item | Result |
|---|------|--------|
| 1 | Deployment date/time | 2026-08-13 — failed during Phase 3 |
| 2 | Branch | `feature/user-permissions-ui` |
| 3 | Commit SHA | `7ff6a2cf0a33e44ae8d4a1d3fa96f1f2269e80e7` |
| 4 | Production project ref | `plxpehtkabmfkdlgjyin` |
| 5 | Migrations applied | **NONE** (131400 failed, rolled back) |
| 6 | Migration history after deploy | Remote latest `20260813000000`; 2 pending |
| 7 | Super Admin bootstrap | **NOT applied** |
| 8 | Custom DENY validation | Not run |
| 9 | Custom ALLOW validation | Not run |
| 10 | RLS validation (new model) | Not run |
| 11 | Frontend tests | Not run |
| 12 | Server tests | Not run |
| 13 | Application build | Not run |
| 14 | Application deployment | **NOT performed** |
| 15 | End-to-end results | Not run |
| 16 | Unexpected access changes | None (DB unchanged) |
| 17 | Production data mutation outside migrations | **NO** |
| 18 | Migration repair used | **NO** |
| 19 | Backup retained | **YES** |
