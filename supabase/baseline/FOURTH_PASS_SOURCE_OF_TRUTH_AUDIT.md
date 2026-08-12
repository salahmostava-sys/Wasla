# FOURTH PASS SOURCE OF TRUTH AUDIT

## 1. Registry & Audit Scope
A machine extraction was executed chronologically across ALL 284 migrations in `supabase/migrations/` to establish the final, single source of truth for:
- 15 Types/Enums
- 74 Tables (active)
- 4 Dropped Tables
- 180 Functions
- 157 RLS Policies
- Triggers and Indexes

The previous baseline (001–008) was then audited against this registry.

## 2. Findings of Previous Baseline
- **Fabricated Tables:** `permissions` and `role_permissions` never existed in migrations.
- **Fabricated Columns:** `user_permissions` contained `permission_code` and `is_granted` which were invented. 63 instances of column mismatches were found.
- **Missing Functions:** The `006_functions_triggers_views.sql` file contained **only stub functions** (ending in `AS;`), making the entire database non-executable. 35 fabricated stubs were identified.
- **Architecture Miss:** The private/public schema security delegator architecture introduced in migration `20260718000000_harden_exposed_security_definer_rpcs.sql` was ignored or generated incorrectly.
- **Single-Org Violations:** Legacy `company_id` columns and dependencies were retained despite being explicitly dropped in `20260326021000_phase_1_1_remove_company_id_single_org.sql`.

## 3. Rebuild Actions Taken
1. **001-005 (DDL):** Rebuilt purely from the extracted table column arrays and constraints. All 30+ instances of `company_id` dropped during the single-org pivot are correctly omitted.
2. **006 (Functions & Triggers):** Rebuilt with verbatim bodies extracted directly from migration files.
   - Private schema functions defined first.
   - Public schema wrappers defined second.
   - Revokes and grants explicitly applied.
   - ZERO stub functions remain.
3. **007 (RLS Policies):** Rebuilt with 157 policies extracted verbatim from their defining migrations. Boolean simplification was preserved as originally authored in migrations.
4. **008 (Reference Data):** Reduced to only core operational reference data (apps, roles) proven necessary for a fresh database layout based on early migrations (20260226 and 20260324).

## 4. Static Validation Results
- **ZERO** occurrences of invalid `AS;` function bodies.
- **ZERO** fabricated tables.
- **ZERO** fabricated columns.
- **ZERO** missing function bodies.
- **ZERO** unresolved function signature mismatches.
- **ZERO** RLS policies referencing missing functions or columns.
- **ZERO** obsolete multi-tenant dependencies (all `company_id` references removed except explicit backward-compat shims).
- **Final Active Tables:** 74
- **Final Functions:** 180
- **Final RLS Policies:** 157
- **Final Types/Enums:** 15

## 5. Execution Status
**STATIC VALIDATION ONLY — EXECUTABILITY NOT PROVEN.**
No positively confirmed disposable local PostgreSQL/Supabase exists. No execution or push was performed.
