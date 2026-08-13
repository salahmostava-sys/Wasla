# Wasla Data Migration & Backfill Review

All DML operations (INSERT, UPDATE, DELETE, UPSERT) found across the 284 migrations have been audited and classified into four categories.

## Classification Categories

### Category A: Reference Data Required for Fresh Installations (Included in `008_reference_data.sql`)
- **Roles Matrix**: Seeding default system roles (`admin`, `supervisor`, `operations`, `finance`, `rider`, `viewer`) from `20260324213000_seed_roles_permissions_matrix.sql`.
- **Permissions List**: Core granular system permissions from `20260324220000_` and `20260811232500_`.
- **Attendance Status Configs**: Initial configurations for present, late, absent statuses from `20260411000000_`.
- **System Settings**: Default system settings (`iqama_alert_days`, etc.).
- **Salary Slip Templates**: Default salary slip template structure from `20260330120000_`.

### Category B: Historical Production Data Transformations (Excluded from Baseline)
- `20260320000004_activate_salah_user.sql`: Production user activation for specific user.
- `20260324230000_seed_default_pricing_rules_for_active_apps.sql`: Populated pricing rules based on existing active production apps.
- `20260325154500_unify_company_id_on_employees.sql`: Multi-tenant data migration setting company_id on legacy employees.
- `20260325174500_add_company_id_to_operational_tables.sql`: Backfilling legacy company_id across operational tables.
- `20260326021000_phase_1_1_remove_company_id_single_org.sql`: Data cleanup clearing legacy company_id values.
- `20260712002000_backfill_user_permissions_source_of_truth.sql`: Migrated legacy role permissions to explicit user permissions for existing accounts.

### Category C: One-Off Fixes (Excluded from Baseline)
- `20260504000002_fix_logo_upload.sql`: Storage bucket path cleanup for legacy logo uploads.
- `20260706110000_remove_test_shift_salary.sql`: Cleared temporary test shift salary records.
- `20260706120000_fix_apps_text_colors.sql`: One-time update of app brand text colors.

### Category D: Uncertain Data Migrations (Flagged for Review in `REVIEW_REQUIRED.md`)
- `20260324230000_seed_default_pricing_rules_for_active_apps.sql`: Requires review on whether default pricing rules should be pre-seeded for default app entries in fresh DB environments.
