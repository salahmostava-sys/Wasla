# SECURITY REMEDIATION AUDIT

Chronological trace of every RLS policy event for `public.vehicle_mileage` and `public.locked_months` from `supabase/migrations/`.

No `ALTER POLICY` or `FORCE ROW LEVEL SECURITY` statements exist for either table.

---

## public.vehicle_mileage

### Chronological history

| Migration | Event | Policy | Command |
|-----------|-------|--------|---------|
| 20260308074600 | ENABLE RLS | — | — |
| 20260308074600 | CREATE | Authenticated can view vehicle_mileage | SELECT |
| 20260308074600 | CREATE | Admin/operations can manage vehicle_mileage | ALL |
| 20260309003853 | DROP+CREATE | Active users can view vehicle_mileage | SELECT |
| 20260309003853 | DROP+CREATE | Admin/operations can manage vehicle_mileage | ALL |
| 20260320000002 | DROP+CREATE | Active users can view vehicle_mileage | SELECT |
| 20260320000002 | DROP+CREATE | Admin/operations can manage vehicle_mileage | ALL |
| 20260320100000 | DROP | Active users can view vehicle_mileage | SELECT |
| 20260320100000 | CREATE | Ops/admin can view vehicle_mileage | SELECT |
| 20260606000007 | DROP | Active users can view, Authenticated can create, Ops/admin can manage | — |
| 20260606000007 | CREATE | unified_select/insert/update/delete_policy | SELECT/INSERT/UPDATE/DELETE |
| 20260628130500 | DROP+CREATE | unified_* (hardened, removed auth.role bypass) | SELECT/INSERT/UPDATE/DELETE |

**Not dropped (gap):** `Admin/operations can manage vehicle_mileage`, `Ops/admin can view vehicle_mileage`.

### Final active policies (pre-remediation)

| Policy | Cmd | Roles | USING / WITH CHECK | Source |
|--------|-----|-------|-------------------|--------|
| Admin/operations can manage vehicle_mileage | ALL | public | `is_active_user AND (admin OR operations)` | 20260309003853 |
| Ops/admin can view vehicle_mileage | SELECT | public | `is_active_user AND (admin OR operations)` | 20260320100000 |
| unified_select_policy | SELECT | public | `is_active_user AND (admin OR operations)` | 20260628130500 |
| unified_insert_policy | INSERT | public | WITH CHECK: same | 20260628130500 |
| unified_update_policy | UPDATE | public | USING/WC: same | 20260628130500 |
| unified_delete_policy | DELETE | public | same | 20260628130500 |

### Effective combined expression (pre-remediation)

**SELECT:**  
`(is_active_user AND (admin OR operations))` OR `(is_active_user AND (admin OR operations))` OR `(is_active_user AND (admin OR operations))`  
→ simplifies to **`is_active_user AND (admin OR operations)`**

**INSERT/UPDATE/DELETE:**  
`(is_active_user AND (admin OR operations))` [ALL policy] OR `(is_active_user AND (admin OR operations))` [unified_*]  
→ same as above.

### Why risky

1. **Parallel permissive policies** — six policies where four suffice; any future broad policy OR-ed in silently widens access.
2. **Incomplete supersession** — `20260606000007` intended unified-only but omitted DROP for legacy names.
3. **Earlier unified SELECT** (`20260606000007`) included `OR is_active_user()` and `auth.role() = authenticated` bypass; fixed in `20260628130500` but legacy policies remained, increasing regression risk.

---

## public.locked_months

### Chronological history

| Migration | Event | Policy | Command |
|-----------|-------|--------|---------|
| 20260323150000 | ENABLE RLS | — | — |
| 20260323150000 | CREATE | locked_months_select | SELECT |
| 20260323150000 | CREATE | locked_months_manage | ALL |
| 20260324002310 | CREATE | Active users can view locked_months | SELECT |
| 20260324002310 | CREATE | Admin/finance can manage locked_months | ALL |
| 20260606000006 | DROP+CREATE | combined_select_policy | SELECT |
| 20260606000006 | DROP+CREATE | combined_all_policy | ALL |
| 20260606000007 | DROP combined_* | — | — |
| 20260606000007 | CREATE | unified_select/insert/update/delete_policy | SELECT/INSERT/UPDATE/DELETE |
| 20260628130500 | DROP+CREATE | unified_* (hardened expressions) | SELECT/INSERT/UPDATE/DELETE |

### Final active policies (pre-remediation)

| Policy | Cmd | USING / WITH CHECK | Source |
|--------|-----|-------------------|--------|
| unified_select_policy | SELECT | `(admin path) OR (admin/finance path) OR is_active_user(uid)` | 20260628130500 |
| unified_insert_policy | INSERT | `(admin) OR (admin OR finance)` with is_active_user | 20260628130500 |
| unified_update_policy | UPDATE | same | 20260628130500 |
| unified_delete_policy | DELETE | same | 20260628130500 |

### Effective combined expression (pre-remediation)

**SELECT:**  
`((is_active_user AND admin) OR (is_active_user AND (admin OR finance)) OR is_active_user)`  
→ simplifies to **`is_active_user(uid)`** — any active account.

**INSERT/UPDATE/DELETE:**  
`(is_active_user AND admin) OR (is_active_user AND (admin OR finance))`  
→ simplifies to **`is_active_user AND (admin OR finance)`**.

### Why risky

SELECT allows **any active user** to read payroll lock state while mutations require admin/finance. The trailing `OR is_active_user()` in `20260628130500` negates the privileged clauses. Month-lock metadata is financially sensitive (payroll cut-off control).

---

## Intended access (migration-evidence)

### vehicle_mileage

| Cmd | Intended | Evidence |
|-----|----------|----------|
| SELECT | `is_active_user AND (admin OR operations)` | `20260320100000` PII restriction; `20260628130500` final unified |
| INSERT | same | `20260628130500` |
| UPDATE | same | `20260628130500` |
| DELETE | same | `20260628130500` |

**Ambiguity:** None for remediation — drop legacy parallels only.

### locked_months

| Cmd | Intended | Evidence |
|-----|----------|----------|
| SELECT | `is_active_user AND (admin OR finance)` | Write side `20260324002310`, `20260628130500`; human review; privileged OR branches in `20260606000007` |
| INSERT | `is_active_user AND (admin OR finance)` | `20260628130500` (unchanged) |
| UPDATE | same | `20260628130500` |
| DELETE | same | `20260628130500` |

**Historical note:** SELECT was any active user through `20260606000006`. Remediation aligns SELECT with write privilege per human review and financial-control parity.
