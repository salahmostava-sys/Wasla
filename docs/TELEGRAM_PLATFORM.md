# Telegram Platform

Current architecture of Wasla's Telegram integration. It describes what is implemented and live
today; superseded phase plans and deployment reports remain recoverable from Git history.

## Bot identities

Three bot roles are declared (`server/lib/telegram/core/botRoles.js`): `rider`, `operations`,
`executive`. Rider and executive bots are private-chat only; the operations bot is group-only.

Token resolution (`server/lib/telegram/core/botRegistry.js`) checks an environment variable
first, falling back to the matching `telegram_settings` column:

| Role | Env var | `telegram_settings` column |
|------|---------|------------------------------|
| rider | `TELEGRAM_RIDER_BOT_TOKEN` | `bot_token` |
| operations | `TELEGRAM_OPERATIONS_BOT_TOKEN` | `operations_bot_token` |
| executive | `TELEGRAM_EXECUTIVE_BOT_TOKEN` | `executive_bot_token` |

Bot credentials use this server-side configuration mechanism. Repository documentation does
not assert the current live credential state. The operations and executive columns exist
(added in T1), and T4 wires both roles to separate, fail-closed runtimes.

Inbound webhook requests are routed by matching Telegram's `X-Telegram-Bot-Api-Secret-Token`
header against `HMAC-SHA256(service_role_key, bot_token)` for each configured bot — never by
trusting a role field in the request body.

## Rider bot

Menu/keyboard registry: `server/lib/telegram/core/riderMenu.js`. Business logic:
`server/lib/telegram/rider/` (see "Module map" below).

Keyboard actions: check-in / check-out (photo-verified), attendance viewing and correction
requests, vehicle info, fault reporting, document/violation viewing, performance/ranking,
IBAN update, profile view, and a generic "request update" / "my requests" pair.

Command-only actions (T3, not on the keyboard): `/name`, `/phone`, `/language`, `/idphoto`,
`/iqama`, `/license`, `/personalphoto` — one command per request type.

## Request/approval model

All rider-initiated changes flow through one table, `telegram_rider_requests`, with 12 request
types (`supabase/migrations/20260819020000_telegram_rider_requests_t3_types.sql`):

```
attendance_correction, vehicle_fault, iban_update, check_in, check_out,
name_change, phone_change, language_change,
document_update_id, document_update_iqama, document_update_license, document_update_personal
```

Every request is resolved through one RPC, `resolve_telegram_rider_request` (7-argument form;
the earlier 6-argument overload was dropped, not kept alongside it). It locks the row, checks
the caller's allowed types against the row's real type, applies the type-specific effect
(writes to the one `employees` column or `attendance` row the type owns), and marks the row
resolved — never as a blind approve. `SECURITY INVOKER`, `service_role`-only.

Document-update approvals promote a rider-submitted Telegram file into the existing
`employee-documents` storage bucket (`server/lib/telegram/requests/review.js`,
`promoteRiderDocument()`) *before* the RPC runs; the RPC only records the resulting path.

Authorization is permission-module scoped (`server/lib/telegram/requests/catalog.js`,
`REQUEST_TYPES_BY_MODULE`): the `settings` module can resolve all 12 types, the `attendance`
module only `check_in`/`check_out`/`attendance_correction`. Both the Telegram callback and the
dashboard go through `reviewRiderRequest` (`requests/review.js`), which uses the *effective*
permission rule (`hasEffectiveWaslaPermission` in `telegram/actors.js`, the same precedence as
`private.has_permission`: inactive denies, Super Admin allows, an explicit `user_permissions` row
decides including a deny, and a missing row denies. Since migration
`20261104120000_remove_role_template_permission_fallback.sql` no authorization decision consults
a role template: `private.role_permission_templates` and the helpers that still read it
(`private.role_default_permission`, `private.role_default_within_caller_authority`,
`private.permission_row_removal_within_caller_authority`) are reference-only and used by no
policy, routine gate or server check. The Users & Permissions screen writes each user's rows,
prefilled from the role defaults). Because Telegram reads explicit rows only, that migration's
backfill can widen a linked user's Telegram access; its precheck
(`supabase/oneoff/role_template_fallback_precheck.sql`, sections 7 and 8) lists who gains what.
The allowed types are passed into
the RPC as an argument and re-checked there — never trusted from the frontend.

## Data-update campaigns

`telegram_data_campaigns` / `telegram_campaign_recipients`
(`supabase/migrations/20260819010000_telegram_data_campaigns.sql`). A campaign asks for a
server-validated allowlist of fields (`name`, `phone`, `language`, `iban`) and/or documents
(`id`, `iqama`, `license`, `personal`) — validated by both a DB `CHECK` constraint and the
Node layer (`server/lib/domains/telegramCampaigns.js`).

A campaign is a targeting/tracking layer over the rider-request pipeline, not a second approval
engine: a rider's response becomes an ordinary `telegram_rider_requests` row tagged with
`campaign_id`, resolved through the same RPC every other rider request uses. Sending uses an
atomic pending→sending claim per recipient so concurrent sends can't double-deliver.

## Salary slip delivery

`telegram_salary_slip_deliveries` + the private `payroll-slips` storage bucket
(`supabase/migrations/20260819030000_payroll_slips_storage.sql`). Server domain:
`server/lib/domains/telegramSalarySlips.js`.

The PDF is generated client-side (same jsPDF path used for print/export today — no server-side
render pipeline). The server validates the PDF's magic bytes and size before storing it, stores
it at a server-decided path (`{employee_id}/{month_year}.pdf`), and re-validates before sending.
Sending uses the same claim-then-settle pattern as campaigns, with a sanitized `error_code` on
failure (never the raw Telegram error text, which could echo request content).

Payroll is the primary operational sender: salary record/run → generate/view the canonical slip
→ send via Telegram. The Telegram Control Center is monitoring/history only. Row status is shown
in Payroll as not linked/not sent/sent/failed, and month/run bulk send always previews eligible,
linked, missing-link, PDF-ready, PDF-missing, already-sent, previously-failed, and will-send counts.
Missing links and per-recipient failures are isolated from the rest of the batch.

Authorization requires **both** the server-side `salaries.can_view`/`salaries.can_edit` permission
appropriate to the action and a separate admin/finance payroll role check
(`server/lib/domains/payrollRole.js`). Bulk send never accepts a force flag; duplicate successful
delivery is blocked by the database claim, while a dedicated single-recipient resend action is
available only after explicit confirmation. The server resolves the rider's private chat from the
employee record and accepts no arbitrary `chat_id`. Telegram outcomes never update salary
calculation, approval, salary records, or the canonical PDF.

## Security boundaries

`telegram_settings`, `telegram_rider_requests`, `telegram_data_campaigns`,
`telegram_campaign_recipients`, and `telegram_salary_slip_deliveries` are all RLS-enabled with
`anon`/`authenticated` explicitly revoked and only `service_role` granted. The
`resolve_telegram_rider_request` RPC is `service_role`-only. The `payroll-slips` bucket is
private (`public = false`) with no `storage.objects` policies at all — every read/write goes
through the server's service-role client, unlike buckets that grant broad `authenticated`
access.

## Bilingual support

`server/lib/telegram/core/locale.js` resolves a locale in order: a saved in-bot preference (not
currently populated by any production call site) → the rider's Telegram device
`language_code` → `employees.preferred_language` → Arabic default. An approved `language_change`
request writes directly to `employees.preferred_language`, which this resolver then reads.

Group messages support `telegram_settings.group_language_mode` (`ar`/`en`/`bilingual`). T4
uses it for operations command replies and scheduled expiry alerts.

## T4: Telegram Control Center and role runtimes

T4 extends the existing Telegram architecture as one managed platform:

- `telegram_delivery_log` is the canonical, sanitized outbox for all three roles;
  `telegram_delivery_attempts` records every attempt. T1–T3 delivery tables are mirrored by
  database triggers. Salary history stores only a document label/period. Retry is restricted
  to failed, non-mutating test/generic/alert/summary deliveries and remains idempotent.
  Every Payroll salary-slip attempt is mirrored here; generic preview text contains only the
  document label and payroll period, never an amount, employee identity, or payroll payload.
- The existing settings page is the Control Center: role status, sent history, read-only
  View-as-Rider, campaigns, requests, operations alerts, executive access, and settings.
  “Test To Me” resolves the current Wasla user's verified mapping on the server and accepts no
  chat id from the browser.
- `telegram_actor_mappings` maps one verified Telegram user to one Wasla auth user. Short-lived
  `/link` challenges are stored only as SHA-256 hashes. Operations and executive access also
  require an active Wasla profile and the canonical `user_permissions` capability for every
  command. Telegram group membership alone grants nothing.
- The operations runtime is group-only, restricted to `operations_group_id`, and uses an
  allowlisted command-to-capability map. Its deny policy rejects payroll/salary keys, with IBAN
  review isolated behind its own permission. The daily alert endpoint is CRON-secret protected,
  uses exact configured thresholds, deduplicates each subject/date/threshold, and records sends
  in the canonical outbox.
- The executive runtime is private-chat-only. Each mapping carries an explicit allowlist of
  executive domains; wildcard/full-access values are rejected. Payroll is denied unless the
  distinct `executive.finance.payroll` domain and `salaries.can_view` are both present.
- All T4 tables are RLS-enabled and browser roles are explicitly revoked. T4 RPCs are
  `SECURITY INVOKER` and executable only by `service_role`.

No preview or simulator path calls a Telegram API or a business mutation handler. Preview
locale overrides are transient and never update the employee.

## Reference: key files

| Purpose | Path |
|---|---|
| Bot registry / token resolution | `server/lib/telegram/core/botRegistry.js` |
| Bot role declarations | `server/lib/telegram/core/botRoles.js` |
| Authorization (rider/operations/executive) | `server/lib/telegram/core/authorization.js` |
| Operations payroll deny policy | `server/lib/telegram/core/denyPolicy.js` |
| Inbound update router | `server/lib/telegram/router.js` |
| Locale resolution / i18n catalog | `server/lib/telegram/core/locale.js`, `core/i18n.js` |
| Rider menu/keyboard registry | `server/lib/telegram/core/riderMenu.js` |
| Webhook entry point | `api/telegram-webhook.js` → `server/lib/handlers.js` |
| Admin action API entry point | `api/telegram.js` → `server/lib/handlers.js` |
| Webhook handler, update dispatcher (`processTelegramUpdate`), alert cron handlers | `server/lib/telegramWebhook.js` |
| Low-level Telegram calls (`callTelegramBot`, `sendTelegramMessage`, file download) | `server/lib/telegram/core/client.js` |
| Rider self-service business logic | `server/lib/telegram/rider/*` (module map below) |
| Admin domain logic | `server/lib/domains/telegram.js` |
| Canonical outbox / attempt lifecycle | `server/lib/telegram/delivery.js` |
| Actor mapping and linking | `server/lib/telegram/actors.js` |
| Operations / executive runtimes | `server/lib/telegram/operations.js`, `telegram/executive.js` |
| Operations alerts | `server/lib/telegram/alerts.js`, `api/telegram-operations-alerts.js` |
| Read-only rider simulator | `server/lib/telegram/simulator.js` |
| Campaign send logic | `server/lib/domains/telegramCampaigns.js` |
| Salary-slip send logic | `server/lib/domains/telegramSalarySlips.js` |
| Frontend admin UI | `frontend/modules/settings/components/Telegram*.tsx` |
| Frontend salary-slip send UI | `frontend/modules/salaries/components/SalarySlipTelegramSendPanel.tsx` |

## Module map

`server/lib/telegramRiderSelfService.js` (the compatibility barrel) no longer exists:
import from the module that owns the code.

| Folder | Owns |
|---|---|
| `telegram/core/` | Transport and shared policy: `client.js` (Bot API calls, file download, error redaction), `time.js` (Riyadh dates), `authorization.js`, `botRegistry.js`/`botRoles.js`, `denyPolicy.js`, `locale.js`/`i18n.js`/`riderMenu.js` |
| `telegram/rider/` | The rider conversation: `conversation.js` (`handleRiderUpdate`, eligibility), `parse.js` (message to action), `orders.js` (order figures), `replies.js` (read-only replies), `submissions.js` (requests and uploads), `violations.js`, `alerts.js` (proactive daily alerts), `common.js` |
| `telegram/requests/` | Rider request lifecycle: `catalog.js` (request types, callback encode/decode), `review.js` (`reviewRiderRequest`/`resolveRiderRequest`, one authorization rule for the Telegram callback and the dashboard), `notices.js` (admin-group notices) |
| `telegram/operations/` | Operations-bot read side: `readModels.js` (pending requests, rider status, daily stats), `adminConsole.js` (`/find`, `/pending`, `/riders`, `/stats` behind actor + `operations.riders.search`; `/import_km`, `/import_fuel` and the workbook upload behind actor + `fuel.can_edit`) |
| `telegram/outbound/` | Sending: `audience.js` (who may be messaged), `notificationLog.js` (claim, send once, settle, `deliverOnce`), `requestError.js` |
| `telegram/` (top level) | `actors.js` (effective permission), `alerts.js`, `audit.js`, `controlCenter.js`, `delivery.js`, `executive.js`, `management.js`, `operations.js`, `router.js`, `simulator.js`; plus `core/redact.js` and `core/riderCatalog.js` (rider message catalog) |
| `telegram/admin/` | Dashboard actions: `actions.js` (`TELEGRAM_ACTIONS`, one table: schema, permission, runner; an unknown action is rejected), `schemas.js` |

`telegramWebhook.js` keeps only the HTTP handlers and the dispatcher; `domains/telegram.js`
keeps the dashboard action runners that have not moved yet.

## Migrations

`20260725220000_telegram_integration.sql` and `20260726003000_hide_telegram_bot_token.sql`
(original schema + RLS lockdown), `20260801013156_telegram_rider_self_service.sql`,
`20260817120000_telegram_multi_bot_foundation.sql` (T1),
`20260816170000_telegram_rider_photo_checkin.sql`,
`20260819010000_telegram_data_campaigns.sql`,
`20260819020000_telegram_rider_requests_t3_types.sql`,
`20260819030000_payroll_slips_storage.sql` (T3),
`20260821142623_telegram_t4_control_center.sql` (T4).
