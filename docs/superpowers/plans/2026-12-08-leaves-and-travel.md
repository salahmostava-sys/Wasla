# Leaves & Travel Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the leaves page into "الإجازات والسفر". It tracks travel (exit/re-entry) and actual returns, answers "who is away from operations", and raises return/visa alerts through the existing alerts pipeline.

**Architecture:** The data lives in new descriptive columns on `leave_requests`, plus an RPC that records a return. One pure TS module (`shared/lib/leaveAbsence.ts`) decides the absence state of each request. Both the leaves page and `alertsBuilder` use that module, so it lives in `shared/`: ESLint forbids `shared/` from importing `@modules/*` at runtime. The alerts get their rows through a new `leave_returns` slice of `alerts_page_data_rpc`.

**Tech Stack:** React + TypeScript, TanStack Query, React Aria adapter UI (`@shared/components/ui/*`), Supabase Postgres + pgTAP, vitest, i18next.

**Spec:** `docs/superpowers/specs/2026-12-08-leaves-and-travel-design.md`

## Global Constraints

- Only `status = 'approved'` requests count as absence. Pending, rejected and cancelled requests never count.
- The expected return date is `end_date + 1 day`. It is never stored.
- `RETURNING_SOON_DAYS = 7` and `VISA_WARNING_DAYS = 14` are exported constants.
- Every approved leave type needs a recorded return. There is no per-type exemption.
- Only users with `leaves.write` record a return. There are no permission or role-template changes.
- Metric cards use `SummaryMetricCard` with a tone from `primary | success | warning | destructive | info | neutral`. There are no raw Tailwind palette classes (DESIGN.md contract tests).
- Do not touch `frontend/modules/employees/components/EmployeeProfile.tsx` or other employee-profile files. Do not build the letters. Leave the row action menu open for an extra item.
- All new UI strings get `t()` keys with Arabic and English. Arabic counts get `_zero/_one/_two/_few/_many/_other` plus a bare key, and `count` must be a number.
- Never use PowerShell `-replace` on `.tsx`/`.ts` files. Never run `npm audit fix --force`.
- Dates are `yyyy-MM-dd` strings. `today` is always a parameter in pure code; never call `new Date()` inside `leaveAbsence.ts`.

## Review Focus

1. **A leave that ended yesterday with no return recorded** must show as "due today", not "late". The leave ends yesterday, the rider is expected back today, and only tomorrow is the rider one day late. Tested in Task 2.
2. **A rider with two approved requests** (one finished with a return recorded, one upcoming) must appear once, in the more urgent state, and must not be counted twice in "غائبون الآن". Tested in Task 2 (`summarizeAbsence`).
3. **The deploy-day backfill** must not flag past leave as late. It also must not touch pending, cancelled or future requests. Tested in Task 1 (pgTAP).
4. **Recording a return on a cancelled request, or with a future date,** must be refused by the RPC with a clear Arabic error. Tested in Task 1.
5. **A persisted alert workflow row** (assigned or snoozed) with the same id as a generated leave alert must merge into it, not duplicate. Tested in Task 3.

---

## File Map

| File | Responsibility |
|---|---|
| `supabase/migrations/20261209090000_leave_travel_and_return.sql` | Columns, checks, index, backfill, `record_leave_return`, `alerts_page_data_rpc` + `leave_returns` |
| `supabase/tests/leave_return_tracking.test.sql` | pgTAP for the migration |
| `frontend/services/types/leave.ts` | Row and input types gain travel and return fields |
| `frontend/services/leaveService.ts` | `getApprovedAbsenceRequests`, `recordReturn`, `updateTravelDetails`, `createRequest` travel fields |
| `frontend/services/attendanceService.ts` | `getAttendanceForEmployees` (for the return hint) |
| `frontend/services/alertsService.ts` | 9th slice `leave_returns` |
| `frontend/shared/lib/leaveAbsence.ts` (+ `.test.ts`) | All absence rules (pure) |
| `frontend/shared/lib/alertsBuilder.ts` (+ test) | `pushLeaveReturnAlerts` |
| `frontend/shared/hooks/useAlerts.ts` | Pass the 9th slice |
| `frontend/modules/alerts/lib/alertsViewModel.ts`, `components/AlertCard.tsx` | Labels, filters, icons for 3 new types |
| `frontend/app/i18n/leaves.ts`, `frontend/app/i18n/index.ts` | New keys |
| `frontend/modules/leaves/lib/queryKeys.ts` | `absence`, `attendanceHints` keys |
| `frontend/modules/leaves/hooks/useLeaveAbsence.ts` | Page data: requests + hints + derived lists |
| `frontend/modules/leaves/components/AbsenceOverview.tsx` | Metric cards + "يحتاج متابعتك" |
| `frontend/modules/leaves/components/AbsenceRegister.tsx` | Register table with filter chips + row actions menu |
| `frontend/modules/leaves/components/RecordReturnDialog.tsx` (+ test) | Record / undo return |
| `frontend/modules/leaves/components/TravelDetailsDialog.tsx` | Edit travel fields on an approved request |
| `frontend/modules/leaves/components/LeaveRequestDialog.tsx` (+ test) | Travel checkbox + visa fields |
| `frontend/modules/leaves/components/EmployeeLeaveStatus.tsx` (+ test) | Badge + `useEmployeeLeaveStatus` (not mounted) |
| `frontend/modules/leaves/pages/LeavesPage.tsx` (+ test) | New default tab, title, cards moved |

---

### Task 0: Setup

- [ ] **Step 1:** Run `npm ci` at the worktree root (workspaces: frontend, server). Expected: it completes. Do not run `npm audit fix`.
- [ ] **Step 2:** Run `npm --prefix frontend test -- --run frontend/modules/leaves` and record the baseline. Expected: all tests pass.

### Task 1: Migration + pgTAP

**Files:**
- Create: `supabase/migrations/20261209090000_leave_travel_and_return.sql`
- Create: `supabase/tests/leave_return_tracking.test.sql`

**Interfaces:**
- Produces columns on `public.leave_requests`:
  - `is_travel boolean NOT NULL DEFAULT false`
  - `exit_reentry_visa_no text`
  - `exit_reentry_visa_expiry date`
  - `returned_on date`
  - `return_recorded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL`
  - `return_recorded_at timestamptz`
  - `return_note text`
- Produces `public.record_leave_return(p_request_id uuid, p_returned_on date, p_note text DEFAULT NULL) RETURNS void`.
- Produces a new key `leave_returns` in `alerts_page_data_rpc`. Each element is `{id, employee_id, employee_name, start_date, end_date, is_travel, exit_reentry_visa_expiry}`.

- [ ] **Step 1: Write the pgTAP test** `supabase/tests/leave_return_tracking.test.sql`. Follow the `leave_accrual_schedule.test.sql` pattern: `BEGIN; … no_plan(); … ROLLBACK;`, with fixture employees that use fixed UUIDs. Assertions:
  - `has_column` for each of the 7 new columns.
  - CHECK constraints:
    - `returned_on < start_date` raises `23514`.
    - `is_travel = false` with a non-null `exit_reentry_visa_no` raises `23514`.
  - `has_function('public','record_leave_return', ARRAY['uuid','date','text'])`.
  - Execute privileges: anon cannot execute; authenticated can.
  - Backfill, which is itself a migration statement. Because tests run after migrations, the backfill is tested through a helper instead: the migration defines `public.backfill_leave_returns(p_cutoff date) RETURNS integer` (internal; `REVOKE ALL … FROM PUBLIC, anon, authenticated`) and calls it once with `current_date`. Test cases:
    - An approved fixture with `end_date = cutoff - 1` gets `returned_on = end_date + 1` and `return_note = 'سُجّلت تلقائياً عند تفعيل متابعة العودة'`.
    - An approved fixture with `end_date = cutoff` is untouched.
    - Pending and cancelled fixtures are untouched.
    - A second call returns `0`, so the helper is idempotent.
  - `record_leave_return`. To exercise its validation without the auth plumbing, run it as `postgres` with `has_permission` stubbed. If stubbing is awkward, test the validation through an internal `public._validate_leave_return(leave_requests, date)` helper instead.
    - On a cancelled request it raises an error whose message contains `معتمد`.
    - With `p_returned_on = current_date + 1` it raises.
    - With a valid date it sets `returned_on`.
    - With `NULL` it clears all four return columns.
  - `alerts_page_data_rpc('2099-01-01') -> 'leave_returns'` includes:
    - An approved, unreturned request of an active employee whose `end_date = current_date - 2`.
    - A travelling request with `end_date = current_date + 30` and `exit_reentry_visa_expiry = current_date + 10`.

    It excludes:
    - A returned request.
    - A pending request.
    - A request with `end_date = current_date + 30` and no visa.

- [ ] **Step 2: Write the migration.** Inside `BEGIN; … COMMIT;`:
  1. `ALTER TABLE … ADD COLUMN IF NOT EXISTS` for the 7 columns.
  2. Add `CONSTRAINT leave_requests_return_after_start CHECK (returned_on IS NULL OR returned_on >= start_date)`.
  3. Add `CONSTRAINT leave_requests_visa_requires_travel CHECK (is_travel OR (exit_reentry_visa_no IS NULL AND exit_reentry_visa_expiry IS NULL))`.
  4. Add `CREATE INDEX IF NOT EXISTS idx_leave_requests_open_returns ON public.leave_requests (end_date) WHERE status = 'approved' AND returned_on IS NULL`.
  5. Create `backfill_leave_returns(p_cutoff date)`. It updates rows with `status='approved' AND returned_on IS NULL AND end_date < p_cutoff` and returns the row count. It is internal-only. Call it with `PERFORM public.backfill_leave_returns(current_date);`.
  6. Create `record_leave_return`, `LANGUAGE plpgsql`, `SECURITY INVOKER`, `SET search_path = public`:
     - The first statement checks `IF NOT public.has_permission('leaves','write') THEN RAISE EXCEPTION 'لا تملك صلاحية تسجيل المباشرة' USING ERRCODE='insufficient_privilege'`.
     - Lock the row with `SELECT … FOR UPDATE`.
     - If the row is not found, raise `'طلب الإجازة غير موجود'`.
     - If `status <> 'approved'`, raise `'لا تُسجَّل المباشرة إلا لإجازة معتمدة'`.
     - If `p_returned_on IS NOT NULL AND (p_returned_on < start_date OR p_returned_on > current_date)`, raise `'تاريخ المباشرة يجب أن يكون بين بداية الإجازة واليوم'`.
     - Otherwise, update `returned_on`, `return_recorded_by = CASE WHEN p_returned_on IS NULL THEN NULL ELSE auth.uid() END`, `return_recorded_at` (`now()`, or NULL when undoing), and `return_note` (or NULL when undoing).
     - Grants: `REVOKE ALL … FROM PUBLIC, anon; GRANT EXECUTE … TO authenticated, service_role;`.
  7. `CREATE OR REPLACE FUNCTION public.alerts_page_data_rpc(p_expiry_horizon date)`. Copy it **verbatim** from `20260913055054_batch_alerts_page_data.sql`, then append this key:
     ```sql
     'leave_returns', COALESCE((
       SELECT jsonb_agg(to_jsonb(leave_rows))
       FROM (
         SELECT lr.id, lr.employee_id, e.name AS employee_name, lr.start_date, lr.end_date,
                lr.is_travel, lr.exit_reentry_visa_expiry
         FROM public.leave_requests AS lr
         JOIN public.employees AS e ON e.id = lr.employee_id
         WHERE lr.status = 'approved'
           AND lr.returned_on IS NULL
           AND e.status = 'active'
           AND (lr.end_date < current_date + 7
                OR (lr.is_travel AND lr.exit_reentry_visa_expiry < current_date + 14))
       ) AS leave_rows
     ), '[]'::jsonb)
     ```
     Repeat the REVOKE, GRANT and COMMENT lines from the original.
  8. Add a top-of-file comment explaining why, in the same style as the sibling leave migrations.

- [ ] **Step 3: Run the DB test**, only if no other session is running Docker or Supabase jobs (check `docker ps`). Run `npx supabase db reset` and then `npx supabase test db`. Expected: `leave_return_tracking.test.sql` passes. If Docker is busy or unavailable, skip this step and say so in the PR body.
- [ ] **Step 4:** Run `npm run test:migrations`. Expected: PASS (migration naming and history).
- [ ] **Step 5: Commit** with the message `feat(db): leave travel + return tracking, leave_returns alert slice`.

### Task 2: Absence rules (pure)

**Files:**
- Create: `frontend/shared/lib/leaveAbsence.ts`
- Test: `frontend/shared/lib/leaveAbsence.test.ts`

**Interfaces (Produces):**
```ts
export const RETURNING_SOON_DAYS = 7;
export const VISA_WARNING_DAYS = 14;
export type AbsenceState = 'upcoming' | 'on_leave' | 'due_today' | 'late' | 'returned';
export type AbsenceRequest = {
  id: string; employee_id: string; employee_name: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  start_date: string; end_date: string; returned_on: string | null;
  is_travel: boolean; exit_reentry_visa_expiry: string | null;
  leave_type_id?: string;
};
export function expectedReturnDate(endDate: string): string;
export function absenceState(req: AbsenceRequest, today: string): AbsenceState | null; // null unless approved
export function daysLate(req: AbsenceRequest, today: string): number;            // 0 unless late
export function daysUntilReturn(req: AbsenceRequest, today: string): number;     // expectedReturn - today
export function isAwayNow(state: AbsenceState | null): boolean;                  // on_leave | due_today | late
export function isReturningSoon(req: AbsenceRequest, today: string): boolean;
export function isDepartingSoon(req: AbsenceRequest, today: string): boolean;
export function daysUntilVisaExpiry(req: AbsenceRequest, today: string): number | null;
export function isVisaWarning(req: AbsenceRequest, today: string): boolean;     // travelling, away, not returned, ≤ 14
export function primaryAbsence(reqs: AbsenceRequest[], today: string): { request: AbsenceRequest; state: AbsenceState } | null;
export type AbsenceSummary = { awayNow: number; late: number; returningSoon: number; travellingAbroad: number };
export function summarizeAbsence(reqs: AbsenceRequest[], today: string): AbsenceSummary; // distinct employees
export type FollowUpKind = 'late' | 'due_today' | 'returning_soon' | 'departing_soon';
export type FollowUpItem = { request: AbsenceRequest; kind: FollowUpKind; days: number };
export function buildFollowUps(reqs: AbsenceRequest[], today: string): FollowUpItem[];
export type RegisterFilter = 'all' | 'on_leave' | 'late' | 'upcoming' | 'ended';
export function matchesRegisterFilter(state: AbsenceState | null, filter: RegisterFilter): boolean;
export type AttendanceMark = { employee_id: string; date: string; status: string };
export function findAttendanceReturnHint(req: AbsenceRequest, marks: AttendanceMark[], today: string): string | null;
```

- [ ] **Step 1: Write the failing tests** with fixture builder `req(overrides)`, default approved, `start 2026-12-01`, `end 2026-12-10`, `today = '2026-12-08'` unless stated otherwise:
  - `expectedReturnDate('2026-12-10') === '2026-12-11'`. Month and year rollover: `'2026-12-31'` gives `'2027-01-01'`.
  - `absenceState`, one case per state:
    - Pending, rejected and cancelled give `null`.
    - `start 2026-12-09` gives `upcoming`.
    - Today `2026-12-10` (the last leave day) gives `on_leave`.
    - Today `2026-12-11` gives `due_today`.
    - Today `2026-12-12` gives `late`, with `daysLate = 1`.
    - `returned_on '2026-12-05'` with today `2026-12-08` gives `returned` (early return).
    - `returned_on` after today (should not happen) does not count as returned.
  - `isReturningSoon`:
    - End `2026-12-14` with today `2026-12-08` (`daysUntilReturn` 7) gives true.
    - End `2026-12-15` (8) gives false.
    - A `due_today` request (0) gives true.
    - A late request gives false.
  - `isDepartingSoon`: start `2026-12-15` gives true (7); start `2026-12-16` gives false.
  - `isVisaWarning`:
    - Travelling, on leave, expiry `2026-12-22` (14) gives true.
    - Expiry `2026-12-23` (15) gives false.
    - Expired `2026-12-01` gives true.
    - `is_travel false` gives false.
    - Returned gives false.
    - Upcoming gives false.
  - `primaryAbsence`: given `[returned, upcoming, late]` for one employee, it picks late.
  - `summarizeAbsence`:
    - The same employee with two away requests counts as 1 in `awayNow`.
    - A late rider counts in both `awayNow` and `late`.
    - `travellingAbroad` counts only away + `is_travel`.
  - `buildFollowUps`:
    - Order is late (most days first), then due_today, then returning_soon (soonest first), then departing_soon (soonest first).
    - Pending requests are excluded.
  - `matchesRegisterFilter`:
    - `on_leave` matches `on_leave` and `due_today`.
    - `ended` matches only `returned`.
    - `all` matches every non-null state.
  - `findAttendanceReturnHint` with end `2026-12-05` and today `2026-12-08`:
    - Marks `[{12-04 present}, {12-06 leave}, {12-07 present}]` give `'2026-12-07'`.
    - A `late` status also counts.
    - Marks for another employee are ignored.
    - A returned request gives `null`.
- [ ] **Step 2:** Run `npm --prefix frontend test -- --run shared/lib/leaveAbsence`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement** with `date-fns` (`parseISO`, `addDays`, `differenceInCalendarDays`, `format(…,'yyyy-MM-dd')`). Compare ISO strings lexically. The priority order for `primaryAbsence` is late, due_today, on_leave, upcoming, returned.
- [ ] **Step 4:** Re-run. Expected: PASS.
- [ ] **Step 5: Commit** with the message `feat(leaves): pure absence rules (returning soon / late / visa)`.

### Task 3: Alerts integration

**Files:**
- Modify: `frontend/services/alertsService.ts` (`AlertsPageData`, `AlertsFetchResult` becomes a 9-tuple, `success(data.leave_returns)`), `frontend/services/alertsService.test.ts`
- Modify: `frontend/shared/lib/alertsBuilder.ts`, `frontend/shared/hooks/useAlerts.ts`
- Modify: `frontend/modules/alerts/lib/alertsViewModel.ts` (`alertTypeKeys`, `ALERT_TYPE_FILTERS`), `frontend/modules/alerts/components/AlertCard.tsx` (`typeIcons`: `Plane` for visa, `CalendarClock` for due, `CalendarX` for overdue)
- Modify: `frontend/app/i18n/index.ts` (alert keys)
- Test: the existing alertsBuilder test file (find it with `grep -l buildAlertsFromResponses frontend/shared/lib/*.test.ts`)

**Interfaces:**
- Consumes: Task 2 functions. Task 1 row shape.
- Produces:
  - `export type LeaveReturnAlertRow = { id: string; employee_id: string; employee_name: string; start_date: string; end_date: string; is_travel: boolean; exit_reentry_visa_expiry: string | null }`.
  - `AlertSourceResponses.leaveReturnsRes: { data: LeaveReturnAlertRow[] | null }`.
  - Alert types `leave_return_due`, `leave_return_overdue`, `exit_reentry_visa`.

- [ ] **Step 1: Write the failing tests** (builder). Rows map to `AbsenceRequest` with `status:'approved', returned_on:null`, and today is `2026-12-08`:
  - End `2026-12-03` (expected `12-04`, 4 days late) gives one alert:
    - `type 'leave_return_overdue'`, `id 'leave-late-<id>'`, `sourceKey` the same as the id.
    - `severity 'urgent'`, `daysLeft -4`, `dueDate '2026-12-04'`.
    - `entityType 'employee'`, `entityId employee_id`, `entityName employee_name`.
  - End `2026-12-09` (2 days) gives `leave_return_due`, `warning`, `daysLeft 2`.
  - End `2026-12-12` (4 days) gives `leave_return_due`, `info`.
  - End `2026-12-07` (due today) gives `leave_return_due`, `warning`, `daysLeft 0`.
  - Travelling, end `2027-01-10`, visa `2026-12-13` (5 days) gives `exit_reentry_visa`, `urgent`, `id 'leave-visa-<id>'`, `dueDate` the visa date.
  - Visa `2026-12-20` (12 days) gives `warning`.
  - A persisted row `{source_key:'leave-late-<id>', status:'in_progress'}` merges into the overdue alert. Exactly one alert with that id exists, and it has `workflowStatus 'in_progress'` (Review Focus 5).
  - `alertsService.test.ts`: the result has length 9 and the 9th slice `.data` equals the RPC's `leave_returns`.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3: Implement** `pushLeaveReturnAlerts(alerts: Alert[], rows: LeaveReturnAlertRow[] | null | undefined, today: Date): void`. Call it in `buildAlertsFromResponses` right after `pushAbscondedSummaryAlerts` and **before** `pushPersistedDbAlerts`. `today` becomes `format(today,'yyyy-MM-dd')`. Severity rules:
  - Due: `warning` if `daysUntilReturn ≤ 2`, else `info`.
  - Overdue: always `urgent`.
  - Visa: `urgent` if `≤ 7` days, else `warning`.

  Skip rows that the rules don't flag. `useAlerts` passes `leaveReturnsRes`. i18n alert keys:
  - `alertTypeLeaveReturnDue`: 'عودة من إجازة' / 'Return from leave'
  - `alertTypeLeaveReturnOverdue`: 'متأخر عن العودة' / 'Late return from leave'
  - `alertTypeExitReentryVisa`: 'تأشيرة خروج وعودة' / 'Exit/re-entry visa'
- [ ] **Step 4:** Re-run the alerts and services tests. Expected: PASS, and the existing alerts tests still pass.
- [ ] **Step 5: Commit** with the message `feat(alerts): leave return and exit/re-entry visa alerts`.

### Task 4: Types, services, query keys, page hook

**Files:**
- Modify: `frontend/services/types/leave.ts`, `frontend/services/leaveService.ts`, `frontend/services/attendanceService.ts`, `frontend/modules/leaves/lib/queryKeys.ts`
- Create: `frontend/modules/leaves/hooks/useLeaveAbsence.ts`
- Test: `frontend/services/leaveService.test.ts` (create it if it is absent; mock the same way as `alertsService.test.ts`)

**Interfaces (Produces):**
- `LeaveRequestRow` gains `is_travel?: boolean; exit_reentry_visa_no?: string | null; exit_reentry_visa_expiry?: string | null; returned_on?: string | null; return_recorded_by?: string | null; return_recorded_at?: string | null; return_note?: string | null`.
- `LeaveRequestInput` gains `is_travel?: boolean; exit_reentry_visa_no?: string | null; exit_reentry_visa_expiry?: string | null`.
- `leaveService.getApprovedAbsenceRequests(today: string): Promise<AbsenceRequest[]>` selects `id, employee_id, leave_type_id, status, start_date, end_date, returned_on, is_travel, exit_reentry_visa_no, exit_reentry_visa_expiry, return_note, employees(name)`. It filters with `.eq('status','approved').lte('start_date', today+30).or('returned_on.is.null,end_date.gte.<today-30>')` and pages with `fetchAllPagesOrThrow`.
- `leaveService.recordReturn(requestId: string, returnedOn: string | null, note?: string): Promise<void>` calls the RPC `record_leave_return`.
- `leaveService.updateTravelDetails(requestId: string, input: { is_travel: boolean; exit_reentry_visa_no: string | null; exit_reentry_visa_expiry: string | null }): Promise<void>` does a direct `update`. When `is_travel` is false, it sends both visa fields as null.
- `leaveService.createRequest` sends the 3 travel fields.
- `attendanceService.getAttendanceForEmployees(employeeIds: string[], from: string, to: string): Promise<AttendanceMark[]>` selects `employee_id, date, status` with `.in('employee_id', ids)` and a date range. It returns `[]` without querying when `ids` is empty.
- `leaveQueryKeys.absence(uid)` is `['leaves', uid, 'absence']`. `leaveQueryKeys.attendanceHints(uid, key: string)` is `['leaves', uid, 'attendance-hints', key]`.
- `useLeaveAbsence()` returns `{ requests: AbsenceRequest[]; summary: AbsenceSummary; followUps: FollowUpItem[]; hintsByRequest: Map<string, string>; activeRiders: number | null; today: string; loading: boolean; error: unknown; refetch: () => Promise<unknown> }`.
  - The hints query is enabled only when there is at least one late or due_today request. It fetches from the minimum expected return date to today.
  - `activeRiders` comes from `attendanceService.getActiveEmployeesCount()` with `staleTime` 300 000 ms.

- [ ] **Step 1: Write the failing service tests:**
  - `recordReturn('r1','2026-12-08','ok')` calls rpc `record_leave_return` with `{p_request_id:'r1',p_returned_on:'2026-12-08',p_note:'ok'}`.
  - `recordReturn('r1', null)` sends `p_returned_on: null, p_note: null`.
  - `updateTravelDetails('r1',{is_travel:false, exit_reentry_visa_no:'X', exit_reentry_visa_expiry:'2027-01-01'})` updates with both visa fields `null`.
  - `getAttendanceForEmployees([], …)` resolves `[]` and never calls `from`.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3: Implement** the service methods, types, keys and hook. After `recordReturn` or `updateTravelDetails` succeeds, callers invalidate `leaveQueryKeys.absence(uid)`, `leaveQueryKeys.requests(uid)`, and `invalidateAlertData(queryClient, uid)` from `@shared/lib/queryKeys/alerts`.
- [ ] **Step 4:** Run the tests plus `npm --prefix frontend run typecheck`. Expected: PASS, with no type errors.
- [ ] **Step 5: Commit** with the message `feat(leaves): absence data services and page hook`.

### Task 5: Record-return & travel dialogs

**Files:**
- Create: `frontend/modules/leaves/components/RecordReturnDialog.tsx`, `TravelDetailsDialog.tsx`
- Test: `frontend/modules/leaves/components/RecordReturnDialog.test.tsx`

**Interfaces:**
- `RecordReturnDialog({ request, hintDate, onClose, onSaved }: { request: AbsenceRequest | null; hintDate?: string | null; onClose: () => void; onSaved: () => void })`.
  - The date input's default value is `hintDate ?? today`. Its min is `request.start_date` and its max is today. There is an optional note.
  - When `request.returned_on` is set, the dialog shows the "تراجع عن المباشرة" mode, which calls `recordReturn(id, null)`.
- `TravelDetailsDialog({ request, onClose, onSaved })`. It shows the travel checkbox, then the visa no and expiry when checked. It shows a non-blocking warning when the expiry is before `expectedReturnDate(request.end_date)`.

- [ ] **Step 1: Write the failing tests.** Mock `leaveService`. Use `press()` from the project's React Aria test helpers, as in `LeaveSettlementDialog.test.tsx`.
  - With `hintDate '2026-12-07'`, the date field shows `2026-12-07`. Saving calls `recordReturn(id,'2026-12-07', undefined)`, then `onSaved`.
  - Without a hint, the date defaults to today (use fake timers set to `2026-12-08`).
  - A request with `returned_on` shows the undo button, which calls `recordReturn(id, null)`.
  - When the RPC rejects, the dialog shows an error toast and stays open.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3: Implement.** Copy the dialog shell from `LeaveSettlementDialog.tsx`.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5: Commit** with the message `feat(leaves): record-return and travel-details dialogs`.

### Task 6: Absence tab, register, page restructure, i18n

**Files:**
- Create: `frontend/modules/leaves/components/AbsenceOverview.tsx`, `AbsenceRegister.tsx`
- Modify: `frontend/modules/leaves/pages/LeavesPage.tsx`, `frontend/modules/leaves/pages/LeavesPage.test.tsx`, `frontend/app/i18n/leaves.ts`

**Interfaces:**
- Consumes: `useLeaveAbsence` (Task 4), the Task 5 dialogs, and the Task 2 functions.
- `AbsenceOverview({ summary, followUps, hintsByRequest, activeRiders, loading, canRecord, onRecordReturn })`. It shows 4 `SummaryMetricCard`s:
  - غائبون الآن: `primary`. The description is `leaveAbsenceOfRiders` with `count = activeRiders`, hidden when `activeRiders` is null.
  - متأخرون عن العودة: `destructive`.
  - راجعون خلال أسبوع: `warning`.
  - مسافرون خارج المملكة: `info`.

  Below the cards is the "يحتاج متابعتك" list. Each row shows a name and a line built from the kind and days. A row shows the hint line when `hintsByRequest` has its id. Late and due_today rows have a "سجّل المباشرة" button when `canRecord` is true. The empty state reads "لا أحد يعود أو يغادر خلال أسبوع.".
- `AbsenceRegister({ requests, today, leaveTypes, canRecord, onRecordReturn, onEditTravel })` shows filter chips (`RegisterFilter`) and a table with these columns: المندوب، النوع، من، إلى، العودة المتوقعة، العودة الفعلية (with "رجع مبكراً" when early), سفر، الحالة. Each row has an actions menu (`FileActionsMenu`-style dropdown) with these items:
  - "سجّل المباشرة" or "تراجع عن المباشرة".
  - "تفاصيل السفر".

  Export the menu's item list type so a later letters item can be appended. Add a comment there: `// Letters session: add «إقرار مباشرة عمل» here.`
- `LeavesPage` changes:
  - `PageTab` becomes `'absence' | 'requests' | 'balances'`, with default `'absence'`.
  - Keep the `?tab=balances` and `?tab=requests` URLs working.
  - The cards above the tabs are replaced by `AbsenceOverview`. The old 3 balance cards move inside `renderBalancesTab()` as `SummaryMetricCard`s, with icons `Wallet`, `Hourglass`, `CalendarCheck` and the same tones.
  - Delete the local `SummaryCard`.
  - `leaveTitle` becomes 'الإجازات والسفر' / 'Leave & travel'.
  - Add the subtitle key `leaveTravelSubtitle`: 'الإجازات، الخروج والعودة، ومن سيغيب عن التشغيل.' / 'Leave, exit/re-entry, and who will be away from operations.' Show it next to the policy summary line.
- i18n keys in `leaves.ts`. Counted keys (`_zero/_one/_two/_few/_many/_other` plus bare) are marked ★:
  - Tab: `leaveAbsenceTab`.
  - Cards: `leaveAwayNow`, `leaveLateReturn`, `leaveReturningSoon`, `leaveTravellingAbroad`, ★`leaveAbsenceOfRiders` ("من {{count}} مندوب").
  - Follow-up section: `leaveFollowUpTitle`, `leaveFollowUpEmpty`, ★`leaveLateBy` ("متأخر {{count}} يوم"), `leaveDueToday` ("يُتوقع رجوعه اليوم"), ★`leaveReturnsIn` ("يرجع بعد {{count}} يوم"), ★`leaveDepartsIn` ("يسافر بعد {{count}} يوم"), `leaveAttendanceHint` ("الحضور سجّله حاضراً يوم {{date}} — أكّد المباشرة").
  - Actions: `leaveRecordReturn`, `leaveUndoReturn`, `leaveTravelDetails`.
  - Register: `leaveExpectedReturn`, `leaveActualReturn`, `leaveReturnedEarly`, `leaveTravel`.
  - Register filters: `leaveFilterAll`, `leaveFilterOnLeave`, `leaveFilterLate`, `leaveFilterUpcoming`, `leaveFilterEnded`.
  - States: `leaveStateUpcoming`, `leaveStateOnLeave`, `leaveStateDueToday`, `leaveStateLate`, `leaveStateReturned`.
  - Dialogs: `leaveReturnDate`, `leaveReturnNote`, `leaveReturnSaved`, `leaveReturnUndone`, `leaveIsTravel` ("مسافر خارج المملكة (خروج وعودة)"), `leaveVisaNo`, `leaveVisaExpiry`, `leaveVisaBeforeReturnWarning`, `leaveTravelSaved`.

- [ ] **Step 1: Write the failing page tests** (extend `LeavesPage.test.tsx`; mock `useLeaveAbsence`):
  - The default tab is the absence tab. The heading text is 'الإجازات والسفر'.
  - With one late follow-up and a hint, the page shows "متأخر 3 أيام" and the hint line. Pressing "سجّل المباشرة" opens the record dialog.
  - `?tab=balances` still selects the balances tab, and the balance cards render there.
  - An empty `followUps` shows 'لا أحد يعود أو يغادر خلال أسبوع.'.
  - A register test: the `late` chip filters out an on-leave row.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3: Implement** the components, the page changes and the i18n keys.
- [ ] **Step 4:** Run `npm --prefix frontend test -- --run modules/leaves app/i18n` plus the DESIGN.md contract tests (`grep -rl "DESIGN.md" frontend --include=*.test.ts`). Expected: PASS, including `arabicCounts.test.ts` and `literals.test.ts`.
- [ ] **Step 5: Commit** with the message `feat(leaves): absence & travel tab, register, page restructure`.

### Task 7: Travel fields in the request dialog

**Files:**
- Modify: `frontend/modules/leaves/components/LeaveRequestDialog.tsx`, `frontend/modules/leaves/lib/leaveRequestForm.ts`
- Test: `frontend/modules/leaves/components/LeaveRequestDialog.test.tsx`

- [ ] **Step 1: Write the failing tests:**
  - Checking "تشمل تذكرة طيران" also checks "مسافر خارج المملكة". The traveller box can then be unchecked on its own.
  - With traveller checked, the visa fields appear. Submitting passes `is_travel: true, exit_reentry_visa_no, exit_reentry_visa_expiry` to `createRequest`.
  - A visa expiry before end+1 shows `leaveVisaBeforeReturnWarning`, and the submit button stays enabled.
  - With traveller unchecked, the visa fields are hidden and both are sent as `null`.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement. The form state in `leaveRequestForm.ts` gains `isTravel`, `visaNo` and `visaExpiry`.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5: Commit** with the message `feat(leaves): exit/re-entry travel fields on leave requests`.

### Task 8: EmployeeLeaveStatus (not mounted)

**Files:**
- Create: `frontend/modules/leaves/components/EmployeeLeaveStatus.tsx`, `EmployeeLeaveStatus.test.tsx`

**Interfaces (Produces):**
- `useEmployeeLeaveStatus(employeeId: string): { status: { request: AbsenceRequest; state: AbsenceState } | null; loading: boolean }`. It reuses `leaveQueryKeys.absence(uid)` data (the same query as `useLeaveAbsence`), filters by employee, and applies `primaryAbsence`.
- `EmployeeLeaveStatus({ employeeId }: { employeeId: string })`. It renders nothing when the status is null or returned. Otherwise it renders one badge:
  - "في إجازة حتى {{date}}" (end date).
  - "متأخر {{count}} يوم" (destructive tone).
  - "يُتوقع رجوعه اليوم".
  - "إجازة تبدأ {{date}}".
  - It appends "· مسافر" when `is_travel`.

  Badge tones come from the existing `Badge` variants, not raw palette classes. Add a JSDoc line saying it is meant to be mounted in the employee profile after `feat/soft-surface-redesign` merges.

- [ ] **Step 1: Write the failing tests.** Mock the hook data:
  - A late request renders "متأخر 2 يوم" with the correct plural form for 2 ("متأخر يومين").
  - A returned request renders nothing.
  - An upcoming travelling request renders the start date and "مسافر".
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the tests. Expected: PASS.
- [ ] **Step 5: Commit** with the message `feat(leaves): EmployeeLeaveStatus badge for the employee profile`.

### Task 9: Full verification + PR

- [ ] **Step 1:** Run `npm --prefix frontend run lint`, `npm --prefix frontend run typecheck` and `npm --prefix frontend test`. Expected: all pass. Report any failure verbatim and do not paper over it.
- [ ] **Step 2: Do a UI check if a dev server can run against a DB that has the migration** (a local Supabase via `npx supabase start`, only if Docker is free). Open `/leaves` and take screenshots of the absence tab, a late follow-up and the record dialog. If no migrated DB is reachable, skip this step and say so in the PR body.
- [ ] **Step 3:** Push `feat/leaves-and-travel` and open a PR against `main`. The body covers:
  - A summary.
  - The deploy note: the migration ships in the next production batch after `20261107090000`, and the `alerts_page_data_rpc` drift may need a pendingConflictAllowance.
  - The follow-ups: mount `EmployeeLeaveStatus` in the profile after soft-surface merges; the letters item in the row menu; the month timeline.
  - Which checks ran and which were skipped.
  - End the body with `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.
- [ ] **Step 4:** Leave a hand-over note in the shared notes folder for the letters session. It names the row-actions menu export and the `AbsenceRequest` type a letter can read.
