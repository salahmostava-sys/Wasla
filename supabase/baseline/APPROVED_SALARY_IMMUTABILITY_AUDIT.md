# APPROVED SALARY IMMUTABILITY AUDIT

**Branch:** `database-baseline`  
**Date:** 2026-08-13

## Intended final rule (migration-proven)

### 1. Should approved salary_records be immutable?

**Yes.** Approved rows must not be modified or deleted except through explicit unapproval.

Sources:

- `20260725231000_protect_approved_salary_records.sql` — comment: *"Approved payroll is immutable until an explicit unapproval."*
- `20260726000000_salary_approval_endpoint.sql` — expands trigger to `INSERT OR UPDATE OR DELETE`; approval/unapproval only via RPC with session settings `wasla.salary_approval_actor` / `wasla.salary_unapproval_actor`.

### 2. Is there an explicit unapprove/reopen mechanism?

**Yes.**

- `public.unapprove_salary_record(uuid, text, integer)` → `private.unapprove_salary_record`
- Requires `private.has_permission('salary', 'approve')`
- Sets `wasla.salary_unapproval_actor` before UPDATE clears approval fields

### 3. Which fields may remain editable after approval?

**None** while `is_approved = true`. Any UPDATE on an approved row raises:

`Approved salary records cannot be modified; unapprove the record first`

Unapproval may only change: `is_approved`, `approved_by`, `approved_at`, `sheet_snapshot`, `updated_at`, `updated_by`, `version` — not salary amounts or employee identity.

### 4. Do service-role payroll RPCs need controlled exceptions?

**Yes, read-only skip — not mutation.**

- `calculate_salary_for_month` (20260725231000) skips employees with approved rows for that month.
- Direct UPDATE/DELETE still blocked by trigger for all roles including service_role (`SECURITY INVOKER` trigger).

### 5. Does month locking provide additional protection?

**Partially.** `locked_months` restricts financial input edits; immutability of approved salaries is primarily the `protect_approved_salary_record` trigger.

## Baseline extraction bug

Function body in `006` matched `20260726000000` (INSERT/UPDATE/DELETE guards).  
Trigger was incorrectly extracted as:

```sql
BEFORE INSERT OR DELETE  -- WRONG
```

Final migration requires:

```sql
BEFORE INSERT OR UPDATE OR DELETE
```

Behavioral validation proved:

- Direct `UPDATE is_approved=true` succeeded (no UPDATE trigger)
- Direct `UPDATE base_salary=999` on approved row succeeded

## Repair

| Artifact | Change |
|----------|--------|
| `006_functions_triggers_views.sql` | Trigger → `BEFORE INSERT OR UPDATE OR DELETE` |
| `PAYROLL_INTEGRITY_REMEDIATION_MIGRATION.sql` | Forward-only candidate for existing DBs |

## Classification

**PAYROLL BUG** / **BASELINE EXTRACTION BUG** — not PRODUCT DECISION REQUIRED.
