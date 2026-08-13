# STATIC EXECUTION AUDIT — Fifth Pass

## Simulation Scope
Files executed in order: `001` → `002` → `003` → `004` → `005` → `006` → `007` → `008`

Registry tracked: schemas, types, tables, columns (via CREATE), functions, views, triggers, policies.

## DDL Ordering (001–005)

| Check | Pre-repair | Post-repair |
|-------|----------:|------------:|
| Invalid statement ordering | 9 | **0** |
| Missing relations (FK forward refs) | 9 | **0** |
| Missing columns (FK targets) | 0 | **0** |
| Missing types | 0 | **0** |
| Duplicate incompatible objects | 0 | **0** |

## Function Dependency Review (006 — preserved, spot-checked)

| Helper | Classification | Notes |
|--------|----------------|-------|
| `private.is_active_user` | ACTIVE | Defined before public wrapper |
| `public.is_active_user` | ACTIVE | Delegates to private |
| `private.has_role` | ACTIVE | Used by RLS + public wrapper |
| `public.has_role` | ACTIVE | Signature matches RLS calls |
| `private.has_permission` | ACTIVE | Core permission engine |
| `public.has_permission` | ACTIVE | RLS-facing wrapper |
| `private.get_my_role` | ACTIVE | |
| `public.get_my_role` | ACTIVE | |
| `employee_in_my_company` | ACTIVE | Single-org shim (exists check) |
| `advance_in_my_company` | ACTIVE | |
| `jwt_company_id` | COMPATIBILITY REQUIRED | Legacy; may remain for function bodies |
| `_const_role_*` | ACTIVE | Immutable role constants |

No function body regeneration performed. No proven signature mismatches against final RLS expressions in rebuilt `007`.

## RLS Layer (007)

| Check | Result |
|-------|--------|
| Policies referencing missing functions | **0** (spot-checked has_permission, has_role, is_active_user) |
| Superseded parallel policies removed | **94** stale names eliminated vs old 007 |
| Final policy count (public) | **260** |

## 008 Reference Data

| Check | Result |
|-------|--------|
| Inserts reference existing tables | OK (apps, roles) |
| Role seed matches final CHECK | OK (includes finance + accountant) |

## Executability

**STATIC VALIDATION ONLY — EXECUTABILITY NOT PROVEN.**

No disposable local PostgreSQL/Supabase instance was confirmed. Docker/local Supabase was not executed.

## Remaining Known Non-Blocking Issues (documented, not DDL)
- `maintenance_logs.type/status` CHECK literals match migration file encoding (`20260328221000`) — source-of-truth faithful, may need runtime UTF-8 verification.
- `vehicle_mileage` parallel RLS in production migrations — see `EFFECTIVE_RLS_AUDIT.md`.
