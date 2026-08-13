# Wasla Baseline Candidates - Items Requiring Human Review

The following topics contain historical ambiguities or production considerations that MUST be reviewed by human engineers before any migration-history consolidation or database reset:

> [!IMPORTANT]
> **1. Multitenancy vs. Single-Org Refactoring**
> Historical migrations contained multitenant `company_id` columns that were stripped out in March 2026. The baseline candidate assumes single-organization structure. Human review must verify whether multi-tenancy support will ever be re-introduced.

> [!WARNING]
> **2. Initial Reference Data Seeding**
> Migration `20260324230000` seeded pricing rules based on production `apps`. In a completely fresh database, should default platforms (e.g. HungerStation, Jahez, ToYou) be automatically created in `008_reference_data.sql`?

> [!NOTE]
> **3. User Permission Backfill Rules**
> Migration `20260712002000` backfilled granular permissions from role definitions to `user_permissions` table. Fresh installations will use role-based permission evaluation dynamically via `has_permission()`. Verify if explicit per-user permission rows should be auto-created on user registration.

> [!CAUTION]
> **4. Legacy Table Sunset**
> Migration `20260705120000` locked down deprecated HR tables. In the baseline candidate, deprecated legacy tables are omitted. Ensure no external legacy background job depends on those tables.
