# Needs validation and unvalidated work

No record has completed independent validation, so none is emitted as a final needs_validation finding. The following are **unvalidated ledger candidates**, without severity.

## orders/finance-month-lock-client-only

Boundary: supabase/migrations#locked_months versus daily_orders mutation

Source observation: Product says all locked-month cells are read-only. Current daily_orders DML policies check identity/resource/orders permission without locked_months. Lock SELECT requires finance.view; getMonthLockStatus returns locked:!!data, so a filtered-out row looks unlocked. No database mutation was executed; approved payroll/payout effects are not established.

Reviewed source: `frontend/services/orderService.ts`, `frontend/app/i18n/index.ts`, `supabase/migrations/20260813140000_effective_permission_precedence.sql`, `supabase/migrations/20260813150000_profiles_super_admin.sql`, `supabase/migrations/20260831055516_harden_production_table_privileges.sql`.

Blockers: Mandatory fresh hunter/candidate verifier/final-record verifier could not be launched: agent thread limit reached; no final verdict. Target runtime evidence absent; deployment-only policies and attachments remain unobserved.

Safe next step: fresh independent source verifier reconstructs the complete trace and strongest controls. In an approved isolated fixture use only dummy principals and minimal rows: disabled ordinary profile UPDATE; settings delegate own denial DELETE; admin settings-denied action; locked historical order count update; or mocked SDK/provider logout with selected dummy UUID. Stop at the minimum transition/argument result. The owner may review applied catalog/provider contracts from an isolated copy; do not send audit traffic to a deployment.

## profiles.self-reactivation

Boundary: supabase/migrations#effective permission

Source observation: Current profiles UPDATE USING/WITH CHECK accept auth.uid()=id, authenticated has table UPDATE, guard protects Super Admin transitions but does not constrain ordinary is_active changes. Gateway preserves JWT without requireAuth. No later profile restriction found by source search. Runtime result and current catalog unobserved.

Reviewed source: `supabase/migrations/20260813150000_profiles_super_admin.sql`, `supabase/migrations/20260831055516_harden_production_table_privileges.sql`, `supabase/migrations/20260828225307_p0_payroll_authority_permissions.sql`, `server/lib/domains/dataGateway.js`.

Blockers: Mandatory fresh hunter/candidate verifier/final-record verifier could not be launched: agent thread limit reached; no final verdict. Target runtime evidence absent; deployment-only policies and attachments remain unobserved.

Safe next step: fresh independent source verifier reconstructs the complete trace and strongest controls. In an approved isolated fixture use only dummy principals and minimal rows: disabled ordinary profile UPDATE; settings delegate own denial DELETE; admin settings-denied action; locked historical order count update; or mocked SDK/provider logout with selected dummy UUID. Stop at the minimum transition/argument result. The owner may review applied catalog/provider contracts from an isolated copy; do not send audit traffic to a deployment.

## permissions.delegate-self-delete-fallback

Boundary: supabase/migrations#user_permissions RLS

Source observation: Current INSERT/UPDATE prohibit non-Super-Admin self-targeting but surviving DELETE requires only active/settings-management authority. Missing explicit rows fall back to role defaults. Source retains authenticated DELETE. Own-row delete and regained authority are not runtime-observed.

Reviewed source: `supabase/migrations/20260710010000_allow_settings_delegate_permission_management.sql`, `supabase/migrations/20260813150000_profiles_super_admin.sql`, `supabase/migrations/20260828225307_p0_payroll_authority_permissions.sql`, `supabase/migrations/20260831055516_harden_production_table_privileges.sql`.

Blockers: Mandatory fresh hunter/candidate verifier/final-record verifier could not be launched: agent thread limit reached; no final verdict. Target runtime evidence absent; deployment-only policies and attachments remain unobserved.

Safe next step: fresh independent source verifier reconstructs the complete trace and strongest controls. In an approved isolated fixture use only dummy principals and minimal rows: disabled ordinary profile UPDATE; settings delegate own denial DELETE; admin settings-denied action; locked historical order count update; or mocked SDK/provider logout with selected dummy UUID. Stop at the minimum transition/argument result. The owner may review applied catalog/provider contracts from an isolated copy; do not send audit traffic to a deployment.

## admin.role-bypasses-settings-denial

Boundary: api/_lib.js#verifyRequestUser

Source observation: Handler requires active identity and protects Super Admin/admin targets from delegates, but accepts admin role before explicit settings can_edit decision. SQL helper requires effective settings edit or Super Admin. Product policy and bounded denied-admin result not independently verified.

Reviewed source: `server/lib/domains/admin.js`, `api/_lib.js`, `supabase/migrations/20260813150000_profiles_super_admin.sql`, `supabase/migrations/20260828225307_p0_payroll_authority_permissions.sql`.

Blockers: Mandatory fresh hunter/candidate verifier/final-record verifier could not be launched: agent thread limit reached; no final verdict. Target runtime evidence absent; deployment-only policies and attachments remain unobserved.

Safe next step: fresh independent source verifier reconstructs the complete trace and strongest controls. In an approved isolated fixture use only dummy principals and minimal rows: disabled ordinary profile UPDATE; settings delegate own denial DELETE; admin settings-denied action; locked historical order count update; or mocked SDK/provider logout with selected dummy UUID. Stop at the minimum transition/argument result. The owner may review applied catalog/provider contracts from an isolated copy; do not send audit traffic to a deployment.

## admin.session-revocation-uuid-as-jwt

Boundary: node_modules/@supabase/auth-js/src/GoTrueAdminApi.ts#signOut JWT contract

Source observation: validateAdminRequest requires user_id UUID; handleRevokeSession passes that UUID to auth.admin.signOut. Installed SDK documents jwt and submits it as logout authorization. This source contract mismatch is independently source-read by coordinator after recon_authority, but no fresh Phase3/Phase5 reviewer or bounded SDK/provider fixture was available. Existing access tokens may outlive provider global signout, so stronger immediate revocation must not be inferred.

Reviewed source: `server/lib/domains/admin.js`, `server/lib/requestValidation.js`, `frontend/services/authService.ts`, `frontend/app/providers/AuthContext.tsx`, `node_modules/@supabase/auth-js/src/GoTrueAdminApi.ts`.

Blockers: Mandatory fresh hunter/candidate verifier/final-record verifier could not be launched: agent thread limit reached; no final verdict. Target runtime evidence absent; deployment-only policies and attachments remain unobserved.

Safe next step: fresh independent source verifier reconstructs the complete trace and strongest controls. In an approved isolated fixture use only dummy principals and minimal rows: disabled ordinary profile UPDATE; settings delegate own denial DELETE; admin settings-denied action; locked historical order count update; or mocked SDK/provider logout with selected dummy UUID. Stop at the minimum transition/argument result. The owner may review applied catalog/provider contracts from an isolated copy; do not send audit traffic to a deployment.

Other missing work: mandatory reconnaissance1d;35 deferred units; both required coverage critics; Phase3/Phase5 independent verdicts. Prior run1 partial decisions do not close these gaps.
