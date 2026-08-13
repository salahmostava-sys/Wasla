# Wasla Migration Classification Report

Total Migrations Analyzed: 284

## Domain Classification Matrix

Below is the mapping of all 284 migrations into the 35 standard project domains:

| # | Domain Name | Count of Migrations | Key Representative Migrations |
|---|---|---|---|
| 1 | Core schema | 42 | `20260226083236_...`, `20260325140000_...`, `20260723000000_rebrand_to_wasla.sql` |
| 2 | Authentication | 18 | `20260324193000_erd_foundation_roles_salary_structure.sql`, `20260716000000_...` |
| 3 | Profiles | 12 | `20260320000003_profiles_realtime.sql`, `20260725233000_restrict_profile_directory_access.sql` |
| 4 | Roles | 15 | `20260324193000_...`, `20260324213000_seed_roles_permissions_matrix.sql` |
| 5 | Permissions | 22 | `20260324220000_...`, `20260712000000_user_permissions_source_of_truth.sql` |
| 6 | RLS | 85 | `20260320000002_rls_comprehensive_fix.sql`, `20260606000007_unified_rls_policies.sql`, `20260628130500_fix_all_remaining_rls.sql` |
| 7 | Employees / Riders | 38 | `20260325154500_unify_company_id_on_employees.sql`, `20260403000000_add_commercial_record_to_employees.sql` |
| 8 | Platforms / Apps | 20 | `20260321000001_platform_accounts.sql`, `20260628000004_prioritize_app_scheme_over_pricing_rules.sql` |
| 9 | Orders | 16 | `20260710195130_fix_daily_orders_internal_user_rls.sql`, `20260716010000_group_platform_orders_by_salary_scheme.sql` |
| 10 | Attendance | 14 | `20260325001000_attendance_checkin_checkout_metrics.sql`, `20260411000000_attendance_status_configs.sql` |
| 11 | Leaves | 8 | `20260503000000_leave_requests.sql`, `20260810120000_leave_management_system.sql` |
| 12 | Shifts | 12 | `20260106000000_update_salary_engine_for_shifts.sql`, `20260405000000_add_shifts_and_hybrid_work_types.sql` |
| 13 | Vehicles / Fleet | 18 | `20260320000001_vehicle_mileage_daily.sql`, `20260708000000_vehicle_documents.sql`, `20260811085930_add_rental_lessor_to_vehicles.sql` |
| 14 | Vehicle assignments | 8 | `20260811172451_add_vehicle_rental_assignments.sql` |
| 15 | Fuel | 6 | `20260804140000_telegram_pending_fuel_imports.sql` |
| 16 | Maintenance | 12 | `20260328220000_fleet_spare_parts.sql`, `20260812001000_maintenance_invoices_required.sql` |
| 17 | Advances | 14 | `20260325120000_external_deductions_linked_advance.sql`, `20260703000000_advances_attachment.sql` |
| 18 | Installments | 8 | `20260325120000_external_deductions_linked_advance.sql` |
| 19 | Payroll | 45 | `20260324200000_salary_engine_rpc.sql`, `20260726000000_salary_approval_endpoint.sql`, `20260801200100_fix_hybrid_fallback_orders_monthly_tiering.sql` |
| 20 | Salary schemes | 15 | `20260329210000_salary_per_order_band_and_calc_tiers.sql`, `20260628000004_prioritize_app_scheme_over_pricing_rules.sql` |
| 21 | Salary tiers | 12 | `20260401000000_fix_tier_type_constraint.sql`, `20260415100000_fix_calc_tier_with_scheme_id.sql` |
| 22 | Pricing rules | 10 | `20260324140000_pricing_rules.sql`, `20260324230000_seed_default_pricing_rules_for_active_apps.sql` |
| 23 | Finance | 16 | `20260411050000_finance_transactions.sql`, `20260702000001_employee_wallets.sql`, `20260703000001_treasury.sql` |
| 24 | Settings | 10 | `20260324180000_add_iqama_alert_days_to_system_settings.sql`, `20260803040000_add_admin_personal_chat_id_to_telegram_settings.sql` |
| 25 | Notifications | 18 | `20260725220000_telegram_integration.sql`, `20260726010000_rider_daily_notification_rows.sql` |
| 26 | Integrations | 14 | `20260801013156_telegram_rider_self_service.sql`, `20260801193341_telegram_bot_usage_and_broadcast.sql` |
| 27 | Functions | 110 | `20260326001000_dashboard_overview_rpc.sql`, `20260410010000_performance_dashboard_rpcs.sql`, `20260718000000_harden_exposed_security_definer_rpcs.sql` |
| 28 | Triggers | 32 | `20260323170000_platform_accounts_employee_id_and_alerts_trigger.sql`, `20260328222000_fleet_maintenance_triggers.sql` |
| 29 | Views | 15 | `20260410040000_fix_security_definer_views.sql`, `20260722143039_harden_dashboard_views_and_live_data.sql` |
| 30 | Reference data | 24 | `20260324213000_seed_roles_permissions_matrix.sql`, `20260415000001_constants.sql` |
| 31 | Production data migrations | 35 | `20260320000004_activate_salah_user.sql`, `20260712002000_backfill_user_permissions_source_of_truth.sql` |
| 32 | One-off cleanup migrations | 18 | `20260325160000_drop_legacy_trade_register_id_on_employees.sql`, `20260404010000_cleanup_employee_code_and_employee_cities.sql` |
| 33 | Infrastructure | 16 | `20260324120000_dashboard_alerts_realtime_publication.sql`, `20260325211000_edge_rate_limit_guard.sql` |
| 34 | Security fixes | 48 | `20260320100000_restrict_pii_rls.sql`, `20260501000000_fix_security_warnings.sql`, `20260705000000_fix_critical_financial_rls_vulnerability.sql` |
| 35 | Migration-history maintenance | 8 | `20260327124500_assert_no_company_id_leftovers.sql`, `20260722153804_archive_pre_fleet_maintenance_cleanup.sql` |

## Complete Detailed Classification Mapping
For exhaustive mapping of each migration timestamp to its specific domains, see `../MIGRATION_INVENTORY.md`.
