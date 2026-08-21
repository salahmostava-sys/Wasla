# Telegram Platform

Current architecture of Wasla's Telegram integration. Describes what is implemented and live
today; historical phase plans and deployment reports live in `docs/archive/`.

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
(added in the T1 migration), while their handlers remain unwired — see "Not yet implemented"
below.

Inbound webhook requests are routed by matching Telegram's `X-Telegram-Bot-Api-Secret-Token`
header against `HMAC-SHA256(service_role_key, bot_token)` for each configured bot — never by
trusting a role field in the request body.

## Rider bot

Menu/keyboard registry: `server/lib/telegram/core/riderMenu.js`. Business logic:
`server/lib/telegramRiderSelfService.js`.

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
`employee-documents` storage bucket (`server/lib/telegramRiderSelfService.js`,
`promoteRiderDocument()`) *before* the RPC runs; the RPC only records the resulting path.

Authorization is permission-module scoped (`server/lib/domains/telegram.js`,
`REQUEST_TYPES_BY_MODULE`): the `settings` module can resolve all 12 types, the `attendance`
module only `check_in`/`check_out`/`attendance_correction`. Allowed types are read from
`user_permissions` server-side and passed into the RPC as an argument — never trusted from the
frontend.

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

Authorization requires **both** the `settings` Telegram-admin permission and a separate payroll
role check (`server/lib/domains/payrollRole.js`) — deliberately, so neither alone is enough to
move payroll data over Telegram.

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

Group messages (for the operations bot) support `telegram_settings.group_language_mode`
(`ar`/`en`/`bilingual`, added in T1); the helper that expands this into a locale list exists and
is read by the operations router, but has no live call site yet — see below.

## Implemented vs. not yet implemented

**Implemented and live**: rider bot (self-service, profile/document requests, campaigns,
private salary-slip delivery), the request/approval model, bot-token security, RLS/grant
posture on every Telegram table, ar/en rider-facing locale resolution.

**Foundation only, not wired to a live handler**:
- Operations and executive bot routing (`server/lib/telegram/router.js`) returns
  `unimplemented: true` for both — no handler is registered for either role.
- Telegram-user-to-Wasla-user actor mapping does not exist; `authorizeOperationsAction()` /
  `authorizeExecutiveAction()` are implemented and tested but every production call site would
  fail closed (`sender_not_wasla_user`) because nothing supplies the actor-resolution callback
  they require. `server/lib/telegram/management.js` marks this explicitly:
  `EXECUTIVE_ACTOR_MAPPING_IMPLEMENTED = false`.
- `operations_group_id` is not finalized — code still falls back to `admin_group_id` (the
  existing rider-notification group) when it's unset.
- `group_language_mode` has no live group-message call site yet.

**Phase numbering note**: campaigns and salary-slip delivery were originally scoped as a later
phase in early T1 planning, but shipped under T3 instead. T4 authoritative scope is not
currently defined in repository documentation. It must be explicitly defined before T4
implementation begins.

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
| Rider bot core + low-level Telegram calls | `server/lib/telegramWebhook.js` |
| Rider self-service business logic | `server/lib/telegramRiderSelfService.js` |
| Admin domain logic | `server/lib/domains/telegram.js` |
| Campaign send logic | `server/lib/domains/telegramCampaigns.js` |
| Salary-slip send logic | `server/lib/domains/telegramSalarySlips.js` |
| Frontend admin UI | `frontend/modules/settings/components/Telegram*.tsx` |
| Frontend salary-slip send UI | `frontend/modules/salaries/components/SalarySlipTelegramSendPanel.tsx` |

## Migrations

`20260725220000_telegram_integration.sql` and `20260726003000_hide_telegram_bot_token.sql`
(original schema + RLS lockdown), `20260801013156_telegram_rider_self_service.sql`,
`20260817120000_telegram_multi_bot_foundation.sql` (T1),
`20260816170000_telegram_rider_photo_checkin.sql`,
`20260819010000_telegram_data_campaigns.sql`,
`20260819020000_telegram_rider_requests_t3_types.sql`,
`20260819030000_payroll_slips_storage.sql` (T3).
