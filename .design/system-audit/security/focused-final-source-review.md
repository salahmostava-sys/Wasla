# Focused independent source review

Reviewer: `/root/security_final_verifier`. This fresh reviewer completed a second source check before the full sequential audit resumed. This note summarizes its returned assessment; it is not a Phase 5 verification of finalized `findings.json` records, because the full audit had not reached that phase.

Four source-grounded hypotheses remain `needs_validation`, without severity:

1. Own-profile UPDATE can reach `is_active` without an activity condition in the inspected policy. The ordinary-user path and deployed trigger/catalog controls require a disabled dummy principal with an otherwise valid JWT in an isolated database.
2. The permission DELETE policy may allow a user with independent settings authority to remove their own explicit denial and regain role-template permissions. Actual grants, RLS and effective permission precedence require isolated database verification.
3. Direct daily-order mutation does not show the same month-lock condition enforced by the UI. A locked dummy month, visible lock policy and a minimally scoped write must establish the database outcome; payroll effects have not been demonstrated.
4. The admin revocation handler passes a user UUID to the installed Auth SDK's JWT-oriented `signOut` method. Provider behavior and the intended revocation contract require validation. The handler propagates SDK errors; silent successful revocation was not established. Passing the administrator's JWT would target the wrong principal and is not a fix.

The claimed unintended admin-role API bypass is rejected in this focused review: `docs/permissions/SUPER_ADMIN_AUTHORIZATION.md:118` documents the current API exception. Changing this policy requires an explicit product decision; a SQL/API difference alone does not establish an unintended boundary violation.

The reviewer checked the current PDF limit changes and found no additional source candidate in that bounded scope. The centralized 3 MiB decoded limit, 4 MiB Base64 limit, limited JSON overhead, early ingress checks and PDF header check are consistent from source. No real provider upload or production configuration was tested.

The resumed 43-unit audit subsequently stopped as incomplete after platform rejection of new hunters and coordinator resumptions. Its terminal report preserves these gaps. Neither this note nor the earlier focused review closes the previously deferred coverage units.
