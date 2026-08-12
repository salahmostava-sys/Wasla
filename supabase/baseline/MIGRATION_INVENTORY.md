# Wasla Database Migration Inventory

Total Migrations Analyzed: 284
Analysis Timestamp: 2026-08-12

## Summary Statistics
- Total Migrations: 284
- Total Database Tables Discovered: 82
- Total Functions / RPCs Discovered: 132
- Total RLS Policies Discovered: 650
- Total Data Operations / Backfills Discovered: 83

## Migration Catalog

| Timestamp | Filename | Tables Created / Modified | Functions Created / Modified | RLS Operations | DML Operations | Destructive Operations |
| --- | --- | --- | --- | --- | --- | --- |
| `20260106000000` | `20260106000000_update_salary_engine_for_shifts.sql` | - | public.calculate_salary_for_employee_month | - | UPDATE (salary) | None |
| `20260226083236` | `20260226083236_a06ac86d-f40a-4105-8231-3099763861e3.sql` | Created: public.profiles, public.user_roles, public.user_permissions, public.trade_registers, public.apps, public.salary_schemes, public.salary_scheme_tiers, public.employees, public.employee_scheme, public.employee_apps, public.vehicles, public.vehicle_assignments, public.maintenance_logs, public.attendance, public.daily_orders, public.advances, public.advance_installments, public.external_deductions, public.salary_records, public.pl_records, public.alerts, public.audit_log | _const_role_admin, _const_role_hr, _const_role_finance... | - | INSERT (public.profiles, public.apps)<br/>UPDATE (ON, ON, ON, ON, ON, ON, ON, own, own, TO, all, all, TO) | None |
| `20260305073335` | `20260305073335_6a77e95f-f6cd-4721-bd47-d67009b898d8.sql` | Mod: public.employees | - | - | INSERT (storage.buckets)<br/>UPDATE (employee, employee, USING) | None |
| `20260308070643` | `20260308070643_7e8e693c-d0d3-4d54-bb98-f628d77acadb.sql` | Created: public.scheme_month_snapshots | - | - | - | None |
| `20260308071338` | `20260308071338_da5633c6-2d3d-45dc-b7c1-1d1bc9be8bd6.sql` | Mod: public.vehicles, public.vehicle_assignments | - | - | - | None |
| `20260308074600` | `20260308074600_505a58f7-de3a-4e55-9d20-96bced1928fb.sql` | Created: public.vehicle_mileage | - | - | - | None |
| `20260308074955` | `20260308074955_1cb7258b-936c-4f15-a48f-8bbda5531813.sql` | Mod: public.profiles | - | - | INSERT (storage.buckets)<br/>UPDATE (their, own, own, TO) | None |
| `20260308075948` | `20260308075948_985c6682-cdd2-4600-b9e6-5cd61215cebd.sql` | Created: public.system_settings | - | - | INSERT (public.system_settings)<br/>UPDATE (DROP, system_settings, system_settings, USING, timestamp, ON) | None |
| `20260308084923` | `20260308084923_1221af4a-eb12-4835-96fb-9562bcc2249c.sql` | Mod: public.apps | - | - | - | None |
| `20260308111611` | `20260308111611_3a71d7dd-4a79-494c-aa33-73b5f4dbd9fd.sql` | Mod: public.salary_records | - | - | - | None |
| `20260308121145` | `20260308121145_756f2a5b-e50d-4dee-b1fc-7f631d941b1b.sql` | Mod: public.apps | - | - | - | None |
| `20260308125350` | `20260308125350_32da242e-1c8b-4247-8e75-8057d5e57a62.sql` | Mod: public.employees | - | - | - | None |
| `20260308155337` | `20260308155337_5db0959b-43e7-44ac-ba3b-7b3c1b1c8824.sql` | - | public.handle_new_user_role | - | INSERT (public.user_roles) | None |
| `20260308160244` | `20260308160244_08e17ad0-0a55-4ec5-b5f2-a2dc4ea0e6b0.sql` | Mod: public.employees | - | - | - | None |
| `20260308160641` | `20260308160641_33fe96e5-0f81-4488-8186-8436064285db.sql` | Mod: public.employees | - | - | - | None |
| `20260309003821` | `20260309003821_2560e7e2-5dd9-4024-9c64-6b5e17cad969.sql` | - | public.is_active_user | - | - | None |
| `20260309003853` | `20260309003853_b312456a-78bf-413c-be9d-7ebb91748221.sql` | - | - | - | - | None |
| `20260309003904` | `20260309003904_4ac0abf0-9134-4156-9456-1e4dd05dc643.sql` | - | - | - | UPDATE (policy, storage.buckets, employee, employee, employee, USING) | None |
| `20260309004512` | `20260309004512_08955870-3030-4d1b-841a-781651a23ca5.sql` | Created: public.departments, public.positions<br/>Mod: public.employees | - | - | UPDATE (ON, ON) | None |
| `20260318000852` | `20260318000852_1d17194a-ce8c-4d75-840d-0226be68a413.sql` | Mod: public.employees | - | - | - | None |
| `20260318003456` | `20260318003456_618c1cf7-60bf-4c42-8470-74109a9f6d45.sql` | Mod: public.apps | - | - | - | None |
| `20260318010209` | `20260318010209_91b4f4a3-6035-43db-aa04-230b6ecf97b6.sql` | Created: public.employee_tiers | - | - | UPDATE (ON) | None |
| `20260318011345` | `20260318011345_3b8ae88e-c0ac-444f-af22-613b145dc0d4.sql` | Mod: public.advance_installments | - | - | - | None |
| `20260318013628` | `20260318013628_09bf19b4-b17d-4b43-bb94-d55ee18d5628.sql` | Created: public.app_targets<br/>Mod: public.advances | - | - | - | None |
| `20260318014832` | `20260318014832_8f62f143-4301-4c86-9608-b1b955c9e8b3.sql` | - | public.log_audit_event | - | INSERT (audit_log, public.audit_log)<br/>UPDATE (OR, OR, OR, OR, OR, OR, OR, OR, OR, OR) | None |
| `20260318015512` | `20260318015512_c1513ec8-bda1-4b98-b671-dbf9ae05ce75.sql` | Mod: public.vehicles | - | - | - | None |
| `20260318022147` | `20260318022147_16beb355-291d-4c12-8d89-b3e1f31c9338.sql` | Mod: public.vehicles | - | - | - | None |
| `20260318074211` | `20260318074211_ce2d15d2-a550-4026-889a-c46208c3b4d1.sql` | Mod: public.salary_schemes, public.salary_scheme_tiers | - | - | - | None |
| `20260318090223` | `20260318090223_4fe00ba3-9c12-481b-8ba1-2683f82edffa.sql` | Mod: public.employee_tiers | - | - | - | None |
| `20260318091031` | `20260318091031_ea72075a-49eb-4399-bdcb-7f2bb16bc19a.sql` | Mod: public.employees | - | - | - | None |
| `20260320000001` | `20260320000001_vehicle_mileage_daily.sql` | Created: public.vehicle_mileage_daily | - | - | UPDATE (ON) | None |
| `20260320000002` | `20260320000002_rls_comprehensive_fix.sql` | - | - | - | UPDATE (own, all, their, any, own, own, USING, all, all, USING, roles, roles, USING, system_settings, system_settings, system_settings, USING) | None |
| `20260320000003` | `20260320000003_profiles_realtime.sql` | - | - | - | - | None |
| `20260320000004` | `20260320000004_activate_salah_user.sql` | - | - | - | INSERT (public.profiles, public.user_roles)<br/>UPDATE (auth.users, SET) | None |
| `20260320100000` | `20260320100000_restrict_pii_rls.sql` | - | - | - | - | None |
| `20260321000001` | `20260321000001_platform_accounts.sql` | Created: public.platform_accounts, public.account_assignments<br/>Mod: public.system_settings | - | 5 policy create(s) | UPDATE (ON, USING, ON) | None |
| `20260323150000` | `20260323150000_locked_months.sql` | Created: public.locked_months | - | 2 policy create(s) | - | None |
| `20260323170000` | `20260323170000_platform_accounts_employee_id_and_alerts_trigger.sql` | Mod: public.platform_accounts, public.alerts | public.fn_handle_employee_sponsorship_alerts | - | INSERT (public.alerts)<br/>UPDATE (OF) | None |
| `20260324002310` | `20260324002310_e120f636-1ae5-460a-8e63-d591737abd62.sql` | Created: public.platform_accounts, public.account_assignments, public.vehicle_mileage_daily, public.locked_months | - | - | UPDATE (ON, ON) | None |
| `20260324120000` | `20260324120000_dashboard_alerts_realtime_publication.sql` | - | - | - | - | None |
| `20260324120001` | `20260324120001_vehicle_mileage_daily_rls_finance.sql` | - | - | - | - | None |
| `20260324123500` | `20260324123500_signup_pii_rls_fix.sql` | Mod: public.profiles | public.handle_new_user | - | INSERT (public.profiles) | None |
| `20260324140000` | `20260324140000_pricing_rules.sql` | Created: public.pricing_rules | - | - | UPDATE (ON) | None |
| `20260324150000` | `20260324150000_rls_payroll_attendance_employees_hardening.sql` | Mod: public.employees, public.attendance, public.salary_records | - | - | UPDATE (attendance, attendance, USING) | None |
| `20260324180000` | `20260324180000_add_iqama_alert_days_to_system_settings.sql` | Mod: public.system_settings | - | - | UPDATE (public.system_settings) | None |
| `20260324193000` | `20260324193000_erd_foundation_roles_salary_structure.sql` | Created: public.roles, public.employee_roles, public.salary_tiers<br/>Mod: public.employees, public.daily_orders, public.attendance, public.salary_records | - | - | INSERT (public.roles)<br/>UPDATE (ON, ON) | None |
| `20260324200000` | `20260324200000_salary_engine_rpc.sql` | - | public.calc_tier_salary, public.calculate_salary_for_employee_month, public.calculate_salary_for_month | - | INSERT (public.salary_records)<br/>UPDATE (SET) | None |
| `20260324213000` | `20260324213000_seed_roles_permissions_matrix.sql` | - | - | - | UPDATE (granular, public.roles, public.roles, public.roles, public.roles, public.roles) | None |
| `20260324220000` | `20260324220000_roles_upsert_and_permissions_bootstrap.sql` | Mod: public.roles | - | - | INSERT (public.roles)<br/>UPDATE (SET, public.roles, public.roles, public.roles, public.roles, public.roles) | None |
| `20260324230000` | `20260324230000_seed_default_pricing_rules_for_active_apps.sql` | - | - | - | INSERT (public.pricing_rules) | None |
| `20260324235500` | `20260324235500_user_roles_role_id_bridge.sql` | Mod: public.user_roles | - | - | UPDATE (public.user_roles) | None |
| `20260325001000` | `20260325001000_attendance_checkin_checkout_metrics.sql` | Mod: public.attendance | - | - | - | None |
| `20260325120000` | `20260325120000_external_deductions_linked_advance.sql` | Mod: public.external_deductions | - | - | - | None |
| `20260325120001` | `20260325120001_security_scan_signup_employees_rls.sql` | - | public.handle_new_user_role | - | - | None |
| `20260325140000` | `20260325140000_rename_project_muhimmat_altawseel.sql` | Mod: public.system_settings | - | - | UPDATE (public.system_settings) | None |
| `20260325153000` | `20260325153000_employees_tenant_rls_hardening.sql` | Mod: public.employees | public.jwt_company_id | - | UPDATE (TO) | None |
| `20260325154500` | `20260325154500_unify_company_id_on_employees.sql` | Mod: public.employees | public.sync_employees_company_columns | - | UPDATE (public.employees, ON, TO) | None |
| `20260325160000` | `20260325160000_drop_legacy_trade_register_id_on_employees.sql` | Mod: public.employees | public.fn_handle_employee_sponsorship_alerts | - | INSERT (public.alerts)<br/>UPDATE (public.employees, dependent) | DROP COLUMN: trade_register_id |
| `20260325163000` | `20260325163000_tenant_rls_platform_accounts_and_employee_links.sql` | Mod: public.platform_accounts, public.account_assignments, public.employee_apps, public.employee_scheme | public.employee_in_my_company, public.platform_account_in_my_company, public.assignment_in_my_company... | - | UPDATE (public.platform_accounts, public.account_assignments, ON, ON, own, own, TO) | None |
| `20260325170000` | `20260325170000_tenant_rls_ops_finance_tables.sql` | Mod: public.attendance, public.daily_orders, public.advances, public.advance_installments, public.salary_records, public.external_deductions | public.advance_in_my_company | - | UPDATE (attendance, own, own, own, TO) | None |
| `20260325173000` | `20260325173000_tenant_integrity_assertions_and_not_null.sql` | Mod: public.employees, public.platform_accounts, public.account_assignments | - | - | - | None |
| `20260325174500` | `20260325174500_add_company_id_to_operational_tables.sql` | Mod: public.profiles, public.attendance, public.daily_orders, public.advances, public.advance_installments, public.external_deductions, public.salary_records | public.sync_attendance_company_id, public.sync_daily_orders_company_id, public.sync_advances_company_id... | - | UPDATE (public.attendance, public.daily_orders, public.advances, public.external_deductions, public.salary_records, public.advance_installments, ON, ON, ON, ON, ON, ON, own, own, own, TO) | None |
| `20260325181500` | `20260325181500_company_id_rollout_remaining_tables.sql` | Mod: public.user_roles, public.user_permissions, public.departments, public.positions, public.apps, public.app_targets, public.salary_schemes, public.salary_scheme_tiers, public.scheme_month_snapshots, public.employee_scheme, public.employee_apps, public.employee_tiers, public.vehicles, public.vehicle_assignments, public.maintenance_logs, public.vehicle_mileage, public.vehicle_mileage_daily, public.pl_records, public.alerts, public.locked_months, public.system_settings, public.audit_log | - | - | UPDATE (public.user_roles, public.user_permissions, public.employee_scheme, public.employee_apps, public.employee_tiers, public.vehicle_assignments, public.vehicle_mileage, public.vehicle_mileage_daily, public.vehicles, public.maintenance_logs, public.departments, public.positions, public.salary_schemes, public.salary_scheme_tiers, public.scheme_month_snapshots, public.app_targets, public.apps, public.pl_records, public.alerts, public.alerts, public.locked_months, public.audit_log) | None |
| `20260325190000` | `20260325190000_salary_engine_tenant_secure.sql` | - | public.calculate_salary_for_employee_month, public.calculate_salary_for_month | - | INSERT (public.salary_records)<br/>UPDATE (SET) | None |
| `20260325193000` | `20260325193000_salary_preview_rpc.sql` | - | public.preview_salary_for_month | - | - | None |
| `20260325210500` | `20260325210500_employees_name_not_empty_check.sql` | Mod: public.employees | - | - | - | None |
| `20260325211000` | `20260325211000_edge_rate_limit_guard.sql` | Created: public.edge_rate_limits | public.enforce_rate_limit | - | INSERT (public.edge_rate_limits)<br/>UPDATE (SET, ON) | None |
| `20260325213500` | `20260325213500_generate_missing_multitenant_rls_policies.sql` | Mod: public. | - | - | UPDATE (USING) | None |
| `20260325233000` | `20260325233000_fix_employees_rls_company_id_null.sql` | Mod: public.employees | - | - | UPDATE (TO) | None |
| `20260325234500` | `20260325234500_admin_action_log.sql` | Created: public.admin_action_log | - | - | - | None |
| `20260326001000` | `20260326001000_dashboard_overview_rpc.sql` | - | public.dashboard_overview_rpc | - | - | None |
| `20260326013000` | `20260326013000_supabase_single_backend_phase1_core_rls_audit_rpc.sql` | Mod: public.roles, public.user_roles, public.employees, public.daily_orders, public.attendance, public.advances, public.advance_installments, public.external_deductions, public.salary_records, public.pl_records, public.admin_action_log | public.is_internal_user, public.has_permission, public.set_audit_columns... | 42 policy create(s) | INSERT (public.roles, public.admin_action_log, public.admin_action_log, public.attendance)<br/>UPDATE (SET, public.roles, public.roles, public.roles, public.roles, public.roles, TO, roles, TO, TO, TO, attendance, own, TO, TO, TO, TO, TO, TO, ON, ON, ON, ON, ON, ON, ON, ON, ON, OR, OR, OR, OR, OR, OR, OR, OR, OR, SET, public.attendance) | None |
| `20260326021000` | `20260326021000_phase_1_1_remove_company_id_single_org.sql` | Mod: public.employees, public.user_roles, public.user_permissions, public.departments, public.positions, public.apps, public.app_targets, public.salary_schemes, public.salary_scheme_tiers, public.scheme_month_snapshots, public.employee_scheme, public.employee_apps, public.employee_tiers, public.vehicles, public.vehicle_assignments, public.maintenance_logs, public.vehicle_mileage, public.vehicle_mileage_daily, public.daily_orders, public.attendance, public.external_deductions, public.advances, public.advance_installments, public.salary_records, public.pl_records, public.alerts, public.locked_months, public.system_settings, public.audit_log, public.admin_action_log, public.platform_accounts, public.platform_account_assignments | - | - | - | DROP TABLE: public.companies<br/>DROP COLUMN: company_id, company_id, company_id, company_id, company_id, company_id, company_id, company_id, company_id, company_id, company_id, company_id, company_id, company_id, company_id, company_id, company_id, company_id, company_id, company_id, company_id, company_id, company_id, company_id, company_id, company_id, company_id, company_id, company_id, company_id, company_id, company_id |
| `20260327054600` | `20260327054600_fix_enforce_rate_limit_returning_alias.sql` | - | public.enforce_rate_limit | - | INSERT (public.edge_rate_limits)<br/>UPDATE (SET) | None |
| `20260327090500` | `20260327090500_dashboard_overview_rpc_legacy_signature_compat.sql` | - | public.dashboard_overview_rpc, public.dashboard_overview | - | - | None |
| `20260327092000` | `20260327092000_compat_add_jwt_company_id_stub.sql` | - | public.jwt_company_id | - | - | None |
| `20260327092500` | `20260327092500_restore_single_org_salary_functions.sql` | - | public.calculate_salary_for_employee_month, public.calculate_salary_for_month, public.preview_salary_for_month | - | INSERT (public.salary_records)<br/>UPDATE (SET) | None |
| `20260327095500` | `20260327095500_dashboard_overview_text_monthly_year_compat.sql` | - | public.dashboard_overview_rpc, public.dashboard_overview | - | - | None |
| `20260327101500` | `20260327101500_fix_dashboard_overview_city_enum_unknown.sql` | - | public.dashboard_overview_rpc | - | - | None |
| `20260327113000` | `20260327113000_fix_salary_employee_id_ambiguity.sql` | - | public.calculate_salary_for_employee_month, public.calculate_salary_for_month, public.calculate_salary | - | INSERT (public.salary_records)<br/>UPDATE (SET) | None |
| `20260327120000` | `20260327120000_finalize_remove_company_id_single_org.sql` | Mod: public.profiles, public.employees, public.attendance, public.daily_orders, public.advances, public.advance_installments, public.external_deductions, public.salary_records, public.platform_accounts, public.platform_account_assignments | public.employee_in_my_company, public.advance_in_my_company | - | UPDATE (own, own, own, TO) | DROP COLUMN: company_id, company_id, company_id, company_id, company_id, company_id, company_id, company_id, company_id, company_id |
| `20260327120001` | `20260327120001_avatars_allow_svg_mime.sql` | - | - | - | UPDATE (storage.buckets) | None |
| `20260327123500` | `20260327123500_fix_employees_visibility_after_company_id_removal.sql` | Mod: public.employees | - | 4 policy create(s) | UPDATE (TO) | None |
| `20260327124500` | `20260327124500_assert_no_company_id_leftovers.sql` | - | - | - | - | None |
| `20260327130000` | `20260327130000_allow_attendance_viewers_to_read_employees.sql` | Mod: public.employees | - | 1 policy create(s) | - | None |
| `20260328100000` | `20260328100000_single_org_platform_accounts_triggers_and_rls.sql` | Mod: public.account_assignments | public.platform_account_in_my_company, public.assignment_in_my_company | - | UPDATE (triggers, own, own, own, TO) | DROP COLUMN: company_id |
| `20260328220000` | `20260328220000_fleet_spare_parts.sql` | Created: public.spare_parts | - | - | UPDATE (ON) | None |
| `20260328221000` | `20260328221000_fleet_maintenance_logs_and_parts.sql` | Created: public.maintenance_logs, public.maintenance_parts | - | - | UPDATE (ON) | None |
| `20260328222000` | `20260328222000_fleet_maintenance_triggers.sql` | - | public.fill_maintenance_employee, public.deduct_spare_part_stock, public.restore_spare_part_stock... | - | UPDATE (public.spare_parts, public.spare_parts, public.maintenance_logs, OR) | None |
| `20260328223000` | `20260328223000_fix_function_search_path.sql` | - | public.fill_maintenance_employee, public.deduct_spare_part_stock, public.restore_spare_part_stock... | - | UPDATE (public.spare_parts, public.spare_parts, public.maintenance_logs) | None |
| `20260329123000` | `20260329123000_ensure_spare_parts_exists.sql` | Created: public.spare_parts | - | - | UPDATE (ON) | None |
| `20260329143000` | `20260329143000_supervisor_targets_and_assignments.sql` | Created: public.supervisor_employee_assignments, public.supervisor_targets | - | - | UPDATE (ON, ON) | None |
| `20260329210000` | `20260329210000_salary_per_order_band_and_calc_tiers.sql` | Mod: public.salary_scheme_tiers | public.calc_tier_salary | - | - | None |
| `20260330000000` | `20260330000000_monthly_app_archives.sql` | Created: public.app_monthly_activations<br/>Mod: public.apps | - | - | - | None |
| `20260330120000` | `20260330120000_salary_slip_templates.sql` | Created: public.salary_slip_templates | update_updated_at_column | - | INSERT (public.salary_slip_templates)<br/>UPDATE (ON) | None |
| `20260401000000` | `20260401000000_fix_tier_type_constraint.sql` | Mod: public.salary_scheme_tiers | - | - | - | None |
| `20260402010000` | `20260402010000_assign_platform_account_rpc.sql` | - | public.assign_platform_account | - | INSERT (public.account_assignments)<br/>UPDATE (public.account_assignments, public.platform_accounts) | None |
| `20260403000000` | `20260403000000_add_commercial_record_to_employees.sql` | Mod: public.employees | - | - | - | None |
| `20260403000001` | `20260403000001_update_salary_engine_for_shifts.sql` | - | public.calculate_salary_for_employee_month, public.calculate_salary_for_month | - | INSERT (public.salary_records)<br/>UPDATE (salary, salary, SET) | None |
| `20260404000000` | `20260404000000_remove_company_id_from_platform_accounts.sql` | Mod: public.platform_accounts, public.account_assignments | - | 5 policy create(s) | UPDATE (own, USING) | DROP COLUMN: company_id, company_id |
| `20260404010000` | `20260404010000_cleanup_employee_code_and_employee_cities.sql` | Mod: public.employees | - | - | UPDATE (public.employees, public.employees, public.employees, public.employees) | DROP COLUMN: employee_code |
| `20260405000000` | `20260405000000_add_shifts_and_hybrid_work_types.sql` | Created: daily_shifts, app_hybrid_rules<br/>Mod: apps | check_no_overlap_orders_shifts, update_daily_shifts_updated_at | - | UPDATE (ON, ON, trigger, ON, trigger, ON, daily_shifts, daily_shifts, USING, app_hybrid_rules, app_hybrid_rules, USING) | None |
| `20260406000000` | `20260406000000_fix_salary_preview_for_shifts.sql` | - | public.preview_salary_for_month | - | - | None |
| `20260407000000` | `20260407000000_concurrent_editing_protection.sql` | Created: public.salary_drafts<br/>Mod: public.salary_records | public.update_salary_drafts_updated_at, public.increment_salary_record_version | - | UPDATE (own, their, own, own, USING, updated_at, ON, CREATE, ON, to) | None |
| `20260407000001` | `20260407000001_salary_preview_platform_breakdown.sql` | - | public.preview_salary_for_month | - | - | None |
| `20260407110000` | `20260407110000_employee_commercial_records_and_iqama_docs.sql` | Created: public.commercial_records<br/>Mod: public.employees | public.has_permission | 4 policy create(s) | INSERT (public.commercial_records)<br/>UPDATE (TO, ON, storage.buckets, employee, by, by, TO) | None |
| `20260408000000` | `20260408000000_align_salary_engine_with_sheet_and_admin_titles.sql` | - | public.is_salary_admin_job_title, public.calculate_order_salary_for_app, public.is_salary_month_visible_employee... | - | INSERT (public.salary_records)<br/>UPDATE (SET) | None |
| `20260409000000` | `20260409000000_salary_record_sheet_snapshot.sql` | Mod: public.salary_records | - | - | - | None |
| `20260410000000` | `20260410000000_performance_engine_foundation.sql` | Created: public.employee_targets, public.order_import_batches, public.salary_month_snapshots<br/>Mod: public.daily_orders | public.replace_daily_orders_month_rpc, public.capture_salary_month_snapshot | 6 policy create(s) | INSERT (public.order_import_batches, public.daily_orders, public.salary_month_snapshots)<br/>UPDATE (ON, ON, ON, SET, public.order_import_batches, public.order_import_batches, SET)<br/>DELETE (public.daily_orders) | DELETE FROM: public.daily_orders |
| `20260410010000` | `20260410010000_performance_dashboard_rpcs.sql` | - | public._const_dashboard_month_format, public._const_dashboard_date_format, public._const_dashboard_month_start_suffix... | - | - | None |
| `20260410011000` | `20260410011000_fix_performance_dashboard_avg_orders.sql` | - | - | - | - | None |
| `20260410020000` | `20260410020000_fix_auth_users_fk_cascade_for_delete.sql` | Mod: public.employee_scheme, public.vehicle_assignments, public.maintenance_logs, public.attendance, public.daily_orders, public.advances, public.external_deductions, public.salary_records, public.pl_records, public.alerts, public.audit_log, public.account_assignments, public.locked_months | - | - | - | None |
| `20260410030000` | `20260410030000_fix_salary_engine_ambiguous_column.sql` | - | public.calculate_salary_for_employee_month | - | INSERT (public.salary_records)<br/>UPDATE (SET) | None |
| `20260410040000` | `20260410040000_fix_security_definer_views.sql` | - | - | - | - | None |
| `20260410050000` | `20260410050000_fix_search_path_and_security_invoker.sql` | - | - | - | - | None |
| `20260410060000` | `20260410060000_fix_sponsorship_alerts_company_id.sql` | - | public.fn_handle_employee_sponsorship_alerts | - | INSERT (public.alerts) | None |
| `20260411000000` | `20260411000000_attendance_status_configs.sql` | Created: public.attendance_status_configs | - | - | - | None |
| `20260411010000` | `20260411010000_rls_edge_rate_limits.sql` | Mod: public.edge_rate_limits | - | 1 policy create(s) | - | None |
| `20260411020000` | `20260411020000_fix_shift_threshold_for_attendance.sql` | - | public.calculate_employee_salary | - | - | None |
| `20260411030000` | `20260411030000_fix_preview_salary_shift_threshold.sql` | - | public.preview_salary_for_month | - | - | None |
| `20260411040000` | `20260411040000_fix_preview_salary_read_scheme.sql` | - | public.preview_salary_for_month | - | - | None |
| `20260411050000` | `20260411050000_finance_transactions.sql` | Created: public.finance_transactions | - | - | UPDATE (ON) | None |
| `20260413000000` | `20260413000000_fix_sponsorship_alert_cr_number.sql` | - | public.fn_handle_employee_sponsorship_alerts | - | INSERT (public.alerts) | None |
| `20260413090000` | `20260413090000_fix_salary_preview_skip_unlinked_platforms.sql` | - | public.preview_salary_for_month | - | - | None |
| `20260413100000` | `20260413100000_fix_salary_rpc_flat_rate_and_scheme.sql` | - | public.calc_tier_salary, public.preview_salary_for_month | - | - | None |
| `20260414000000` | `20260414000000_add_salary_slip_template_columns.sql` | Mod: public.salary_slip_templates | - | - | - | None |
| `20260415000000` | `20260415000000_audit_log_performance.sql` | - | - | - | - | None |
| `20260415000001` | `20260415000001_constants.sql` | - | _const_order_cancelled, _const_installment_pending, _const_installment_deferred... | - | - | None |
| `20260415100000` | `20260415100000_fix_calc_tier_with_scheme_id.sql` | - | public.calc_tier_salary, public.preview_salary_for_month | - | - | None |
| `20260415200000` | `20260415200000_debug_and_fix_shift_salary.sql` | - | public.test_shift_salary, public.preview_salary_for_month | - | - | None |
| `20260415210000` | `20260415210000_shift_salary_fallback_full_month.sql` | - | public.preview_salary_for_month, public.calculate_salary_for_employee_month | - | INSERT (public.salary_records)<br/>UPDATE (calculate_salary_for_employee_month, SET) | None |
| `20260415220000` | `20260415220000_shift_salary_always_full_month.sql` | - | public.preview_salary_for_month, public.calculate_salary_for_employee_month | - | INSERT (public.salary_records)<br/>UPDATE (SET) | None |
| `20260416000000` | `20260416000000_apply_constants_pattern.sql` | - | public.calc_tier_salary, public.preview_salary_for_month_v2 | - | - | None |
| `20260416000001` | `20260416000001_refactor_shift_salary_with_constants.sql` | - | public.preview_salary_for_month, public.calculate_salary_for_employee_month | - | INSERT (public.salary_records)<br/>UPDATE (SET) | None |
| `20260416000002` | `20260416000002_fix_security_definer_permissions.sql` | - | - | - | - | None |
| `20260416000003` | `20260416000003_unique_default_slip_template.sql` | - | - | - | UPDATE (salary_slip_templates) | None |
| `20260425000000` | `20260425000000_check_employee_operational_records.sql` | - | public.check_employee_operational_records | - | - | None |
| `20260426000000` | `20260426000000_index_audit_review.sql` | - | - | - | INSERT (admin_action_log) | None |
| `20260427000000` | `20260427000000_fix_admin_action_log_rls.sql` | - | - | 1 policy create(s) | - | None |
| `20260501000000` | `20260501000000_fix_security_warnings.sql` | - | - | - | - | None |
| `20260502000000` | `20260502000000_flip_admin_rider_logic.sql` | - | public.is_salary_admin_job_title | - | - | None |
| `20260503000000` | `20260503000000_leave_requests.sql` | Created: public.leave_requests | - | 4 policy create(s) | UPDATE (USING) | None |
| `20260503000001` | `20260503000001_performance_reviews.sql` | Created: public.hr_performance_reviews | - | 4 policy create(s) | UPDATE (USING) | None |
| `20260503000002` | `20260503000002_fix_security_warnings_v2.sql` | - | public.is_salary_admin_job_title | 6 policy create(s) | UPDATE (ON, USING, ON, USING) | None |
| `20260503000003` | `20260503000003_allow_negative_hours_worked.sql` | Mod: public.daily_shifts | - | - | - | None |
| `20260503000004` | `20260503000004_add_is_archived_to_apps.sql` | Mod: public.apps | - | - | - | None |
| `20260504000000` | `20260504000000_fix_remaining_auth_users_fk.sql` | Mod: public.account_assignments, public.finance_transactions | - | - | - | None |
| `20260504000001` | `20260504000001_fix_security_warnings_v3.sql` | - | public.is_admin_or_hr | 6 policy create(s) | UPDATE (USING, USING) | None |
| `20260504000002` | `20260504000002_fix_logo_upload.sql` | - | - | - | UPDATE (storage.buckets) | None |
| `20260504000003` | `20260504000003_fix_remaining_security_warnings.sql` | - | - | - | - | None |
| `20260505000000` | `20260505000000_get_my_role_privilege_order.sql` | - | public.get_my_role | - | - | None |
| `20260505000001` | `20260505000001_enforce_rate_limit_grant.sql` | - | - | - | - | None |
| `20260510000000` | `20260510000000_fix_employee_status_cast.sql` | - | public.text_to_employee_status | - | - | None |
| `20260510010000` | `20260510010000_fix_security_warnings.sql` | - | public.is_admin_or_hr | - | - | None |
| `20260511000000` | `20260511000000_auto_enum_operators.sql` | - | public. | - | - | None |
| `20260605000000` | `20260605000000_fix_rpc_security_definer.sql` | - | public.get_my_role | - | DELETE (public.user_roles) | DELETE FROM: public.user_roles |
| `20260606000000` | `20260606000000_fix_ambiguous_column_references.sql` | - | public.calculate_employee_salary, public.preview_salary_for_month, public.preview_salary_for_month_v2 | - | - | None |
| `20260606000001` | `20260606000001_fix_advance_due_date_and_unused_vars.sql` | - | public.calculate_employee_salary, public.preview_salary_for_month | - | - | None |
| `20260606000002` | `20260606000002_fix_external_deductions_columns.sql` | - | public.calculate_employee_salary | - | - | None |
| `20260606000003` | `20260606000003_fix_enum_search_path_and_duplicate_indexes.sql` | - | public. | - | - | None |
| `20260606000004` | `20260606000004_fix_emp_status_search_path.sql` | - | public.eq_emp_status_text, public.eq_text_emp_status, public.neq_emp_status_text... | - | - | None |
| `20260606000006` | `20260606000006_consolidate_rls_policies.sql` | - | - | 20 policy create(s) | UPDATE (DROP, own, USING, DROP, all, own, USING, DROP, own, by, USING) | None |
| `20260606000007` | `20260606000007_unified_rls_policies.sql` | - | - | 218 policy create(s) | UPDATE (USING, USING, USING, USING, app_hybrid_rules, USING, USING, USING, USING, USING, USING, USING, daily_shifts, USING, USING, USING, USING, USING, USING, USING, USING, USING, USING, USING, USING, USING, USING, USING, USING, USING, USING, USING, USING, USING, USING, USING, own, USING, USING, USING, USING, USING, USING, USING, USING, USING, USING, USING, system_settings, USING, USING, USING, USING, USING, USING, USING, USING, USING) | None |
| `20260606000009` | `20260606000009_index_foreign_keys.sql` | - | - | - | - | None |
| `20260606000012` | `20260606000012_fix_remaining_fkeys.sql` | - | - | - | - | None |
| `20260606000013` | `20260606000013_restore_rls_security_definer.sql` | - | - | - | - | None |
| `20260606000014` | `20260606000014_fix_rls_performance_timeouts.sql` | - | - | - | - | None |
| `20260606000015` | `20260606000015_fix_rpc_performance_timeouts.sql` | - | - | - | - | None |
| `20260628000002` | `20260628000002_fix_calc_tier_salary_target_bonus.sql` | - | public.calc_tier_salary | - | - | None |
| `20260628000003` | `20260628000003_fix_database_linter_warnings.sql` | - | - | - | - | None |
| `20260628000004` | `20260628000004_prioritize_app_scheme_over_pricing_rules.sql` | - | public.calculate_order_salary_for_app | - | - | None |
| `20260628000005` | `20260628000005_fix_preview_salary_for_month_to_use_app_salary.sql` | - | public.preview_salary_for_month, public.calculate_salary_for_employee_month | - | INSERT (salary_records)<br/>UPDATE (calculate_salary_for_employee_month) | None |
| `20260628000006` | `20260628000006_fix_recursive_role_const_functions.sql` | - | public._const_role_admin, public._const_role_hr, public._const_role_finance... | - | - | None |
| `20260628130000` | `20260628130000_fix_rls_policies_with_constants.sql` | - | - | 12 policy create(s) | UPDATE (USING, USING, USING) | None |
| `20260628130100` | `20260628130100_define_missing_constants.sql` | - | _const_work_shift, _const_work_orders, _const_employee_active... | - | - | None |
| `20260628130500` | `20260628130500_fix_all_remaining_rls.sql` | - | - | 178 policy create(s) | UPDATE (USING, USING, USING, USING, USING, USING, USING, USING, USING, USING, USING, USING, USING, USING, USING, USING, USING, USING, USING, USING, USING, USING, USING, USING, USING, USING, USING, USING, USING, USING, USING, USING, USING, USING, USING, USING, USING, USING, USING, USING, USING, USING, USING, USING, USING) | None |
| `20260628135000` | `20260628135000_add_performance_indexes.sql` | - | - | - | - | None |
| `20260628170000` | `20260628170000_fix_performance_dashboard_rpc_500.sql` | - | public.performance_dashboard_rpc | - | - | None |
| `20260629171000` | `20260629171000_restore_performance_dashboard_rpc_real.sql` | - | public.performance_dashboard_rpc | - | - | None |
| `20260702000000` | `20260702000000_fix_all_recursive_constants.sql` | - | public._const_order_cancelled, public._const_installment_pending, public._const_installment_deferred... | - | - | None |
| `20260702000001` | `20260702000001_employee_wallets.sql` | Created: public.employee_wallet_transactions | - | 4 policy create(s) | UPDATE (USING) | None |
| `20260703000000` | `20260703000000_advances_attachment.sql` | Mod: public.advances | - | - | INSERT (storage.buckets)<br/>UPDATE (SET, their, their, TO) | None |
| `20260703000001` | `20260703000001_treasury.sql` | Created: public.treasury_accounts, public.treasury_categories, public.treasury_transactions | - | - | INSERT (public.treasury_categories, public.treasury_accounts)<br/>UPDATE (ON, ON, ON) | None |
| `20260703000002` | `20260703000002_fix_wallet_rls.sql` | - | - | 4 policy create(s) | UPDATE (USING) | None |
| `20260704000000` | `20260704000000_fix_salary_slip_templates_rls.sql` | - | - | 8 policy create(s) | UPDATE (USING, USING) | None |
| `20260705000000` | `20260705000000_fix_critical_financial_rls_vulnerability.sql` | - | - | 16 policy create(s) | UPDATE (USING, USING, USING, USING) | None |
| `20260705000001` | `20260705000001_fix_preview_salary_authz.sql` | - | public.preview_salary_for_month_v2 | - | - | None |
| `20260705000002` | `20260705000002_prevent_duplicate_maintenance_parts.sql` | Mod: public.maintenance_parts | - | - | - | None |
| `20260705120000` | `20260705120000_lockdown_deprecated_hr_tables.sql` | - | - | - | - | None |
| `20260706000000` | `20260706000000_fix_performance_dashboard_rpc_shape.sql` | - | public.performance_dashboard_rpc | - | - | None |
| `20260706010000` | `20260706010000_treasury_app_id.sql` | Mod: public.treasury_transactions | - | - | - | None |
| `20260706100000` | `20260706100000_fix_salary_engine_insert_columns.sql` | - | public.calculate_salary_for_employee_month | - | INSERT (public.salary_records)<br/>UPDATE (SET) | None |
| `20260706110000` | `20260706110000_remove_test_shift_salary.sql` | - | - | - | - | None |
| `20260706120000` | `20260706120000_fix_apps_text_colors.sql` | - | - | - | UPDATE (public.apps, public.apps) | None |
| `20260706131331` | `20260706131331_fix_supabase_linter_warnings.sql` | - | - | - | - | None |
| `20260706161417` | `20260706161417_fix_supabase_linter_warnings.sql` | - | - | - | UPDATE (vehicle, vehicle, TO) | None |
| `20260706202929` | `20260706202929_drop_supervisor_targets.sql` | - | - | - | - | DROP TABLE: public.supervisor_targets |
| `20260707000000` | `20260707000000_cleanup_duplicate_finance_rls_policies.sql` | - | - | - | - | None |
| `20260707010000` | `20260707010000_spare_parts_invoice_reference.sql` | Mod: public.spare_parts | - | - | INSERT (storage.buckets)<br/>UPDATE (SET, invoice, invoice, TO) | None |
| `20260707064833` | `20260707064833_audit_missing_tables.sql` | - | - | - | UPDATE (OR, OR, OR, OR, OR, OR, OR) | None |
| `20260708000000` | `20260708000000_vehicle_documents.sql` | Created: public.vehicle_documents | - | - | INSERT (storage.buckets)<br/>UPDATE (vehicle, vehicle, TO, SET, their, their, TO) | None |
| `20260709220000` | `20260709220000_fix_employee_tiers_rls_custom_permissions.sql` | - | - | 1 policy create(s) | - | None |
| `20260709220001` | `20260709220001_idx_user_permissions_for_rls.sql` | - | - | - | - | None |
| `20260709220002` | `20260709220002_fix_employee_tiers_cud_rls.sql` | - | - | 3 policy create(s) | UPDATE (USING) | None |
| `20260709220003` | `20260709220003_fix_employees_and_apps_cud_rls.sql` | - | - | 6 policy create(s) | UPDATE (USING, USING) | None |
| `20260709220004` | `20260709220004_fix_operations_rls_fallback.sql` | - | - | 9 policy create(s) | UPDATE (USING, USING, USING) | None |
| `20260709223000` | `20260709223000_fix_employee_apps_assignment_rls.sql` | - | - | 3 policy create(s) | UPDATE (TO) | None |
| `20260709224000` | `20260709224000_fix_all_rls_definitively.sql` | - | - | 9 policy create(s) | UPDATE (USING, USING, USING) | None |
| `20260709232000` | `20260709232000_make_tier_employee_optional.sql` | Mod: public.employee_tiers | - | - | - | None |
| `20260710000000` | `20260710000000_fix_alert_trigger_security.sql` | - | public.fn_handle_employee_sponsorship_alerts | - | INSERT (public.alerts)<br/>UPDATE (an) | None |
| `20260710010000` | `20260710010000_allow_settings_delegate_permission_management.sql` | - | public.has_settings_management_access | 7 policy create(s) | UPDATE (USING, USING) | None |
| `20260710185025` | `20260710185025_fix_linter_security_definer_warnings.sql` | - | - | - | - | None |
| `20260710195129` | `20260710195129_fix_orders_delete_rls.sql` | - | - | 1 policy create(s) | DELETE (daily_orders) | DELETE FROM: daily_orders |
| `20260710195130` | `20260710195130_fix_daily_orders_internal_user_rls.sql` | - | - | 4 policy create(s) | UPDATE (USING) | None |
| `20260710195200` | `20260710195200_audit_all_application_tables.sql` | - | public.log_audit_event | - | INSERT (public.audit_log)<br/>UPDATE (OR) | None |
| `20260712000000` | `20260712000000_user_permissions_source_of_truth.sql` | - | public._permission_resource_key, public.has_permission | - | - | None |
| `20260712002000` | `20260712002000_backfill_user_permissions_source_of_truth.sql` | - | - | - | INSERT (public.user_permissions)<br/>DELETE (user_role_templates) | DELETE FROM: user_role_templates |
| `20260712033000` | `20260712033000_harden_security_definer_execute_privileges.sql` | - | - | - | - | None |
| `20260712034500` | `20260712034500_enforce_single_user_role.sql` | - | - | - | - | None |
| `20260712043000` | `20260712043000_add_commercial_record_renewal_details.sql` | Mod: public.commercial_records | - | - | - | None |
| `20260712051000` | `20260712051000_fix_alert_trigger_registration_number.sql` | - | public.fn_handle_employee_sponsorship_alerts | - | INSERT (public.alerts) | None |
| `20260712230000` | `20260712230000_reduce_audit_and_realtime_load.sql` | - | public.prune_audit_logs | - | DELETE (public.audit_log, public.admin_action_log) | DROP TABLE: public.audit_log, public.platform_accounts<br/>DELETE FROM: public.audit_log, public.admin_action_log |
| `20260712231000` | `20260712231000_skip_high_volume_audit_updates.sql` | - | public.log_audit_event | - | INSERT (public.audit_log)<br/>UPDATE (audit) | None |
| `20260714000000` | `20260714000000_system_integration_performance.sql` | - | public.preview_salary_for_month, public.calculate_salary_for_employee_month, public.replace_daily_orders_month_rpc... | - | INSERT (public.salary_records, public.order_import_batches, public.daily_orders)<br/>UPDATE (SET, SET, public.order_import_batches, public.order_import_batches)<br/>DELETE (public.daily_orders, public.audit_log, public.admin_action_log) | DROP TABLE: public.audit_log, public.platform_accounts<br/>DELETE FROM: public.daily_orders, public.audit_log, public.admin_action_log |
| `20260714010000` | `20260714010000_complete_cleanup_phases_3_4.sql` | Mod: public.maintenance_logs_legacy_pre_fleet | - | - | - | None |
| `20260714020000` | `20260714020000_alert_workflow_center.sql` | Mod: public.alerts | - | - | UPDATE (public.alerts, ON) | None |
| `20260714030000` | `20260714030000_add_rental_fields_to_vehicles.sql` | Mod: public.vehicles | - | - | - | None |
| `20260716000000` | `20260716000000_harden_active_users_and_file_access.sql` | - | public.get_my_role | - | UPDATE (vehicle, vehicle, TO, their, their, TO, their, their, TO, invoice, invoice, TO) | None |
| `20260716010000` | `20260716010000_group_platform_orders_by_salary_scheme.sql` | - | public.calculate_employee_platform_pay, public.preview_salary_for_month, public.calculate_salary_for_employee_month | - | INSERT (public.salary_records)<br/>UPDATE (SET) | None |
| `20260718000000` | `20260718000000_harden_exposed_security_definer_rpcs.sql` | - | public.get_my_role, public.has_permission, public.has_role... | - | - | None |
| `20260721000000` | `20260721000000_fix_dashboard_stats.sql` | - | private.performance_dashboard_rpc | - | - | None |
| `20260721000001` | `20260721000001_fix_dashboard_rpc_active_column.sql` | - | private.performance_dashboard_rpc | - | - | None |
| `20260721000002` | `20260721000002_revert_dashboard_stats.sql` | - | public.performance_dashboard_rpc | - | - | None |
| `20260722000000` | `20260722000000_optimize_dashboard_performance.sql` | - | public.refresh_dashboard_materialized_views, public.performance_dashboard_rpc | - | UPDATE (v_rider_monthly_performance, performance_dashboard_rpc) | None |
| `20260722134829` | `20260722134829_align_alert_summary_with_page.sql` | - | private.alerts_summary_rpc | - | - | None |
| `20260722143039` | `20260722143039_harden_dashboard_views_and_live_data.sql` | - | - | - | - | None |
| `20260722153804` | `20260722153804_archive_pre_fleet_maintenance_cleanup.sql` | Created: app_archive.maintenance_logs_pre_fleet_20260328 | - | - | INSERT (app_archive.maintenance_logs_pre_fleet_20260328) | DROP TABLE: app_archive.maintenance_logs_pre_fleet_20260328, public.maintenance_logs_legacy_pre_fleet |
| `20260723000000` | `20260723000000_rebrand_to_wasla.sql` | Mod: public.system_settings | - | - | UPDATE (public.system_settings, public.salary_slip_templates) | None |
| `20260723010000` | `20260723010000_add_wps_establishment_fields.sql` | Mod: public.trade_registers | - | - | - | None |
| `20260723020000` | `20260723020000_add_company_address.sql` | Mod: public.trade_registers | - | - | - | None |
| `20260725220000` | `20260725220000_telegram_integration.sql` | Created: public.telegram_settings, public.telegram_notification_logs<br/>Mod: public.employees | - | - | UPDATE (telegram_settings) | None |
| `20260725230000` | `20260725230000_harden_financial_inputs_rls.sql` | - | public.employee_in_my_company, public.get_company_branding | 9 policy create(s) | UPDATE (TO, TO) | None |
| `20260725231000` | `20260725231000_protect_approved_salary_records.sql` | - | public.protect_approved_salary_record, public.calculate_salary_for_month | - | UPDATE (OR) | None |
| `20260725232000` | `20260725232000_add_dashboard_permission.sql` | - | - | - | INSERT (public.user_permissions) | None |
| `20260725233000` | `20260725233000_restrict_profile_directory_access.sql` | - | - | 1 policy create(s) | - | None |
| `20260726000000` | `20260726000000_salary_approval_endpoint.sql` | Mod: public.user_permissions | private.has_permission, public.protect_approved_salary_record, private.approve_salary_records... | - | INSERT (public.salary_records)<br/>UPDATE (public.user_permissions, OR, OF, public.salary_records, public.salary_records) | None |
| `20260726001000` | `20260726001000_fix_supabase_linter_findings.sql` | - | public.employee_in_my_company, public.get_company_branding, public.performance_dashboard_rpc | - | UPDATE (app, TO, telegram_settings, telegram, TO) | None |
| `20260726003000` | `20260726003000_hide_telegram_bot_token.sql` | - | - | - | UPDATE (telegram_settings, telegram) | None |
| `20260726004000` | `20260726004000_reduce_high_volume_realtime_egress.sql` | - | - | - | - | DROP TABLE: public. |
| `20260726010000` | `20260726010000_rider_daily_notification_rows.sql` | - | public.rider_daily_notification_rows | - | - | None |
| `20260726011000` | `20260726011000_telegram_daily_send_idempotency.sql` | Mod: public.telegram_notification_logs | - | - | UPDATE (public.telegram_notification_logs, public.telegram_notification_logs) | None |
| `20260727000000` | `20260727000000_rider_message_template_dated_wording.sql` | Mod: public.telegram_settings | - | - | UPDATE (public.telegram_settings) | None |
| `20260727010000` | `20260727010000_rider_daily_rows_report_skip_reasons.sql` | - | public.rider_daily_notification_rows | - | - | None |
| `20260801013156` | `20260801013156_telegram_rider_self_service.sql` | Created: public.telegram_rider_requests, public.telegram_violation_acknowledgements | public.validate_telegram_violation_acknowledgement | - | UPDATE (ON, ON, ON, ON, OR, OR) | None |
| `20260801144500` | `20260801144500_telegram_rider_iban_review_ranking.sql` | Mod: public.telegram_rider_requests | - | - | UPDATE (request, rows., requests.) | None |
| `20260801193341` | `20260801193341_telegram_bot_usage_and_broadcast.sql` | Created: public.telegram_bot_activity<br/>Mod: public.employees | public.record_telegram_bot_activity | - | INSERT (public.telegram_bot_activity)<br/>UPDATE (keeps, public.employees, exactly) | None |
| `20260801200000` | `20260801200000_close_settings_delegate_privilege_escalation.sql` | - | - | 4 policy create(s) | INSERT (user_permissions)<br/>UPDATE (policies, user_roles, USING, USING) | None |
| `20260801200100` | `20260801200100_fix_hybrid_fallback_orders_monthly_tiering.sql` | - | public.calculate_employee_platform_pay | - | - | None |
| `20260801200200` | `20260801200200_clarify_attendance_status_configs_select_policy.sql` | - | - | 1 policy create(s) | - | None |
| `20260802231023` | `20260802231023_use_http_conflict_for_salary_approval.sql` | - | - | - | - | None |
| `20260802232024` | `20260802232024_fix_salary_approval_conflict_target.sql` | - | - | - | - | None |
| `20260803040000` | `20260803040000_add_admin_personal_chat_id_to_telegram_settings.sql` | Mod: public.telegram_settings | - | - | - | None |
| `20260804140000` | `20260804140000_telegram_pending_fuel_imports.sql` | Created: public.telegram_pending_fuel_imports | - | - | - | None |
| `20260806120000` | `20260806120000_traffic_violation_detail_columns.sql` | Mod: public.external_deductions | - | - | - | None |
| `20260810120000` | `20260810120000_leave_management_system.sql` | Created: public.leave_types, public.leave_policies, public.public_holidays, public.leave_requests, public.leave_ledger | public.leave_requests_reject_overlap, public.leave_ledger_block_mutation, public.accrue_monthly_leave | 12 policy create(s) | INSERT (public.leave_ledger, public.leave_types, public.leave_policies, public.public_holidays)<br/>UPDATE (ON, OR, ON, USING) | DROP TABLE: public.leave_requests |
| `20260810130000` | `20260810130000_leave_request_actions.sql` | - | public.approve_leave_request, public.reject_leave_request, public.cancel_leave_request | - | INSERT (public.leave_ledger, public.leave_ledger)<br/>UPDATE (public.leave_requests, public.leave_requests, public.leave_requests) | None |
| `20260810140000` | `20260810140000_leave_attendance_and_settlement.sql` | - | public.apply_leave_to_attendance, public.revoke_leave_from_attendance, public.approve_leave_request... | - | INSERT (public.attendance, public.leave_ledger, public.leave_ledger, public.leave_ledger)<br/>UPDATE (public.attendance, public.attendance, public.leave_requests, public.leave_requests)<br/>DELETE (public.attendance) | DELETE FROM: public.attendance |
| `20260811074623` | `20260811074623_violation_review_queue.sql` | Created: public.violation_review_queue | public.transfer_assigned_violation_reviews | 4 policy create(s) | INSERT (public.external_deductions)<br/>UPDATE (ON, TO, LOOP, public.violation_review_queue) | None |
| `20260811082213` | `20260811082213_require_violation_review_number.sql` | Mod: public.violation_review_queue | - | - | UPDATE (public.violation_review_queue) | None |
| `20260811085930` | `20260811085930_add_rental_lessor_to_vehicles.sql` | Mod: public.vehicles | - | - | - | None |
| `20260811093647` | `20260811093647_add_violation_payroll_fields.sql` | Mod: public.external_deductions | public.transfer_assigned_violation_reviews | - | INSERT (public.external_deductions)<br/>UPDATE (public.external_deductions, LOOP, public.violation_review_queue) | None |
| `20260811120000` | `20260811120000_unpaid_violation_notice_once.sql` | - | - | - | - | None |
| `20260811133000` | `20260811133000_apply_violation_payroll_fields.sql` | Mod: public.external_deductions | public.transfer_assigned_violation_reviews | - | INSERT (public.external_deductions)<br/>UPDATE (public.external_deductions, LOOP, public.violation_review_queue) | None |
| `20260811143000` | `20260811143000_rental_violation_charges.sql` | Created: public.rental_violation_charges<br/>Mod: public.violation_review_queue | public.transfer_assigned_violation_reviews | 4 policy create(s) | INSERT (public.external_deductions, public.rental_violation_charges)<br/>UPDATE (ON, TO, OR, LOOP, public.violation_review_queue, public.violation_review_queue) | None |
| `20260811162311` | `20260811162311_remove_whatsapp_notification_channel.sql` | Mod: public.telegram_notification_logs | - | - | UPDATE (public.telegram_notification_logs) | None |
| `20260811172451` | `20260811172451_add_vehicle_rental_assignments.sql` | Created: public.vehicle_rental_assignments | public.prevent_overlapping_vehicle_custody, public.find_rental_vehicle_for_violation | 2 policy create(s) | INSERT (public.vehicle_rental_assignments)<br/>UPDATE (OF, OF) | None |
| `20260811180756` | `20260811180756_add_violation_payment_date.sql` | Mod: public.external_deductions | - | - | UPDATE (public.external_deductions) | None |
| `20260811181231` | `20260811181231_retain_activity_logs_two_months.sql` | - | public.prune_activity_logs_two_months | - | DELETE (public.audit_log, public.admin_action_log) | DELETE FROM: public.audit_log, public.admin_action_log |
| `20260811182404` | `20260811182404_fix_monthly_app_activation_state.sql` | Mod: public.app_monthly_activations | - | - | - | None |
| `20260811210259` | `20260811210259_sync_absconded_telegram_status.sql` | - | public.sync_employee_telegram_with_sponsorship_status | - | UPDATE (of, public.employees) | None |
| `20260811232500` | `20260811232500_add_page_specific_permissions.sql` | - | - | - | INSERT (public.user_permissions, public.user_permissions) | None |
| `20260812001000` | `20260812001000_maintenance_invoices_required.sql` | Created: public.maintenance_invoices<br/>Mod: public.spare_parts | public.require_invoice_for_new_spare_part, public.create_maintenance_invoice_with_items | - | INSERT (public.maintenance_invoices, public.maintenance_invoices, public.spare_parts)<br/>UPDATE (ON, public.spare_parts, OF) | None |
| `20260812002000` | `20260812002000_allow_legacy_spare_parts_without_invoice.sql` | Mod: public.spare_parts | public.require_invoice_for_new_spare_part | - | UPDATE (OF) | None |
| `20260812003000` | `20260812003000_maintenance_invoice_item_history.sql` | Created: public.maintenance_invoice_items | public.snapshot_maintenance_invoice_item | - | INSERT (public.maintenance_invoice_items, public.maintenance_invoice_items) | None |
