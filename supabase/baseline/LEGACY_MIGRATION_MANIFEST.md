# Legacy Migration Manifest

**Read-only index — no duplicate SQL archive.**

Historical migration **files remain in** `supabase/migrations/`. This manifest records
metadata for audit and baseline bootstrap seeding only.

---

## Summary

| Field | Value |
|-------|-------|
| **Total migrations** | 355 |
| **BASELINE HISTORY COVERAGE CUTOFF** | `20260812003000` |
| **Cutoff file** | `20260812003000_maintenance_invoice_item_history.sql` |
| **Covered historical count** | 284 |
| **Forward after cutoff** | 71 |
| **Earliest version** | `20260106000000` |
| **Immutable through (Production)** | `20261213180000` |
| **Generated** | 2026-12-14T13:56:46.392Z |

---

## Terminology

**BASELINE HISTORY COVERAGE CUTOFF:** `20260812003000`

`supabase/baseline/001–008` is the validated canonical fresh-database state derived from
historical migrations through this cutoff, including documented execution, fidelity, and
security repairs. It is **not** a literal byte-for-byte Production snapshot at this timestamp.

---

## Forward migrations (after cutoff)

- `20260813000000` — `20260813000000_production_security_hardening.sql`
- `20260813140000` — `20260813140000_effective_permission_precedence.sql`
- `20260813150000` — `20260813150000_profiles_super_admin.sql`
- `20260816120000` — `20260816120000_reconcile_production_drift_batch_a.sql`
- `20260816121000` — `20260816121000_target_bonus_once_per_employee_month.sql`
- `20260816130000` — `20260816130000_delete_maintenance_invoice.sql`
- `20260816170000` — `20260816170000_telegram_rider_photo_checkin.sql`
- `20260816190000` — `20260816190000_cascade_delete_violation_reviews.sql`
- `20260817120000` — `20260817120000_telegram_multi_bot_foundation.sql`
- `20260819010000` — `20260819010000_telegram_data_campaigns.sql`
- `20260819020000` — `20260819020000_telegram_rider_requests_t3_types.sql`
- `20260819030000` — `20260819030000_payroll_slips_storage.sql`
- `20260821142623` — `20260821142623_telegram_t4_control_center.sql`
- `20260828132424` — `20260828132424_p0_b6_salary_payment_integrity.sql`
- `20260828213540` — `20260828213540_p0_b7_employer_banking_access.sql`
- `20260828225307` — `20260828225307_p0_payroll_authority_permissions.sql`
- `20260828233000` — `20260828233000_p0_qiwa_contract_value.sql`
- `20260829151100` — `20260829151100_p0_qiwa_wage_components.sql`
- `20260831055516` — `20260831055516_harden_production_table_privileges.sql`
- `20260831235117` — `20260831235117_remove_obsolete_user_telegram_integrations.sql`
- `20260903113612` — `20260903113612_fix_service_role_app_targets_acl.sql`
- `20260904162907` — `20260904162907_fix_service_role_apps_acl.sql`
- `20260907095515` — `20260907095515_grant_authenticated_leave_balances_select.sql`
- `20260912090000` — `20260912090000_grant_anon_public_system_settings_columns.sql`
- `20260913055054` — `20260913055054_batch_alerts_page_data.sql`
- `20260913055600` — `20260913055600_enable_employee_targets_realtime.sql`
- `20260914140000` — `20260914140000_leave_flight_ticket_and_policy_cycle.sql`
- `20260919235019` — `20260919235019_restore_salary_daily_shifts_service_role_read.sql`
- `20261003205350` — `20261003205350_protect_data_api_gateway.sql`
- `20261004114426` — `20261004114426_account_session_and_order_month_guards.sql`
- `20261005211219` — `20261005211219_restore_business_activity_audit.sql`
- `20261010095904` — `20261010095904_advance_atomic_workflows.sql`
- `20261011000000` — `20261011000000_finance_carry_over_atomic.sql`
- `20261018160000` — `20261018160000_restrict_delegate_role_management.sql`
- `20261019120000` — `20261019120000_restrict_delegate_user_permissions.sql`
- `20261019120100` — `20261019120100_attendance_employee_projection.sql`
- `20261019120200` — `20261019120200_reject_svg_image_uploads.sql`
- `20261021131717` — `20261021131717_review_followup_delegate_downgrade_svg_allowlist.sql`
- `20261023010000` — `20261023010000_schedule_monthly_leave_accrual.sql`
- `20261027120000` — `20261027120000_permission_matrix_rls_gates.sql`
- `20261028090000` — `20261028090000_leaves_role_templates.sql`
- `20261028090100` — `20261028090100_admin_only_permission_management.sql`
- `20261104120000` — `20261104120000_remove_role_template_permission_fallback.sql`
- `20261104130000` — `20261104130000_leave_request_transition_guard.sql`
- `20261104140000` — `20261104140000_user_roles_delete_admin_guard.sql`
- `20261104160000` — `20261104160000_leave_ledger_cascade_and_finance_checks.sql`
- `20261105090000` — `20261105090000_leave_attendance_helpers_internal.sql`
- `20261105120000` — `20261105120000_rls_initplan_permission_checks.sql`
- `20261105150000` — `20261105150000_employee_delete_operational_guard.sql`
- `20261106100000` — `20261106100000_month_filter_indexes.sql`
- `20261106100100` — `20261106100100_monthly_active_employee_ids_rpc.sql`
- `20261106100200` — `20261106100200_treasury_account_totals_rpc.sql`
- `20261106100300` — `20261106100300_replace_daily_shifts_month_rpc.sql`
- `20261107090000` — `20261107090000_remove_finance_page.sql`
- `20261208100000` — `20261208100000_letters.sql`
- `20261209090000` — `20261209090000_leave_travel_and_return.sql`
- `20261209100000` — `20261209100000_letters_absence_templates.sql`
- `20261209120000` — `20261209120000_letters_delete.sql`
- `20261209221617` — `20261209221617_salary_scheme_contract_rules.sql`
- `20261210014013` — `20261210014013_letter_payment_voucher.sql`
- `20261210030000` — `20261210030000_salary_contract_pay_function.sql`
- `20261210214500` — `20261210214500_employee_platform_assignment_permissions.sql`
- `20261211011500` — `20261211011500_employee_apps_rls_initplan.sql`
- `20261211143000` — `20261211143000_extend_business_activity_log.sql`
- `20261211160000` — `20261211160000_hours_based_shifts_schema.sql`
- `20261211160100` — `20261211160100_hours_contract_pay_function.sql`
- `20261211201500` — `20261211201500_letters_workflow_and_templates.sql`
- `20261211201600` — `20261211201600_fix_letter_stamp_rpc_guard.sql`
- `20261211201700` — `20261211201700_letters_new_template_keys.sql`
- `20261213090000` — `20261213090000_employee_edit_authorizes_shift_platform_assignments.sql`
- `20261213180000` — `20261213180000_full_audit_remediation.sql`

---

## Validation references

- `supabase/baseline/MIGRATION_INVENTORY.md`
- `supabase/baseline/LOCAL_RUNTIME_VALIDATION.md`
- `supabase/baseline/BEHAVIORAL_VALIDATION.md`
- `supabase/baseline/TIMESTAMPED_FORWARD_MIGRATION_VALIDATION.md`

---

## Covered historical migrations (284)

See `legacy-migrations.json` for the full list with SHA-256 hashes.

| Version | Filename | SHA-256 (prefix) |
| --- | --- | --- |
| `20260106000000` | `20260106000000_update_salary_engine_for_shifts.sql` | `a3d9f1a13afe6552…` |
| `20260226083236` | `20260226083236_a06ac86d-f40a-4105-8231-3099763861e3.sql` | `11533d2f039f84bd…` |
| `20260305073335` | `20260305073335_6a77e95f-f6cd-4721-bd47-d67009b898d8.sql` | `bd148f95bb8886e1…` |
| `20260308070643` | `20260308070643_7e8e693c-d0d3-4d54-bb98-f628d77acadb.sql` | `c803f70427057af3…` |
| `20260308071338` | `20260308071338_da5633c6-2d3d-45dc-b7c1-1d1bc9be8bd6.sql` | `a7be8b6f0c8f24ae…` |
| `20260308074600` | `20260308074600_505a58f7-de3a-4e55-9d20-96bced1928fb.sql` | `48e486d341389b91…` |
| `20260308074955` | `20260308074955_1cb7258b-936c-4f15-a48f-8bbda5531813.sql` | `4a2a9fbf9d940d38…` |
| `20260308075948` | `20260308075948_985c6682-cdd2-4600-b9e6-5cd61215cebd.sql` | `409edadfb26fdf44…` |
| `20260308084923` | `20260308084923_1221af4a-eb12-4835-96fb-9562bcc2249c.sql` | `8335850c5166dee1…` |
| `20260308111611` | `20260308111611_3a71d7dd-4a79-494c-aa33-73b5f4dbd9fd.sql` | `253ec5fe841854fb…` |
| … | … | … |
| `20260812003000` | `20260812003000_maintenance_invoice_item_history.sql` | `f340d4b614bd22c8…` |

*Full manifest: `legacy-migrations.json`*
