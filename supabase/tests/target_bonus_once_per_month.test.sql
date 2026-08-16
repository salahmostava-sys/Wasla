-- Target bonus must be awarded ONCE PER EMPLOYEE PER MONTH, selecting the
-- highest eligible bonus when an employee qualifies under several schemes.
--
-- Covers the approved rule plus regression coverage for the Batch A drift
-- reconciliation (restored trigger, removed stale policies, system_settings
-- defaults) and live RPC output compatibility.
--
-- Fixture shape: every scenario uses its own employee so the per-employee
-- aggregator can be asserted in isolation. All schemes use a single
-- 'per_order_band' tier priced at 1.00 per order, so platform base earnings
-- equal the order count exactly and any surplus is unambiguously the bonus.

begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

-- This suite asserts the state produced by
-- 20260816121000_target_bonus_once_per_employee_month.sql, which is a pending
-- migration until it is pushed. `db:baseline-reset` replays only the migrations
-- already applied to Production, so the suite must stand down there; the
-- pre-push gate applies pending migrations as extras and runs it for real.
-- Detect the migration by its observable effect rather than by version number.
select case when exists (
  select 1
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'calculate_employee_platform_pay'
    and pg_get_function_result(p.oid) like '%target_bonus%'
) then 'true' else 'false' end as batch_b_applied \gset

\if :batch_b_applied

select plan(43);

-- ── Schemes ──────────────────────────────────────────────────────────────────
insert into public.salary_schemes (id, name, scheme_type, target_orders, target_bonus)
values
  -- qualifying, low bonus
  ('9a000000-0000-0000-0000-000000000001', 'tb scheme A', 'order_based', 100, 300),
  -- qualifying, high bonus
  ('9a000000-0000-0000-0000-000000000002', 'tb scheme B', 'order_based', 100, 500),
  -- qualifying, bonus equal to B (tie case)
  ('9a000000-0000-0000-0000-000000000003', 'tb scheme C', 'order_based', 100, 500),
  -- hybrid qualification scheme
  ('9a000000-0000-0000-0000-000000000004', 'tb scheme H', 'order_based', 100, 400),
  -- shared scheme forced down the ungrouped path by a hybrid sibling (D3)
  ('9a000000-0000-0000-0000-000000000005', 'tb scheme D3', 'order_based', 100, 700),
  -- no target configured at all
  ('9a000000-0000-0000-0000-000000000006', 'tb scheme NULL', 'order_based', null, null),
  -- target configured but zero bonus
  ('9a000000-0000-0000-0000-000000000007', 'tb scheme ZERO', 'order_based', 100, 0),
  -- fractional bonus, to pin the rounding contract
  ('9a000000-0000-0000-0000-000000000008', 'tb scheme FRAC', 'order_based', 100, 500.50);

insert into public.salary_scheme_tiers (scheme_id, tier_order, from_orders, to_orders, price_per_order, tier_type)
select id, 1, 0, null, 1.00, 'per_order_band'
from public.salary_schemes
where id::text like '9a000000-0000-0000-0000-%';

-- ── Apps ─────────────────────────────────────────────────────────────────────
insert into public.apps (id, name, is_active, work_type, scheme_id)
values
  ('9b000000-0000-0000-0000-000000000001', 'tb app A1',     true, 'orders', '9a000000-0000-0000-0000-000000000001'),
  ('9b000000-0000-0000-0000-000000000002', 'tb app B2',     true, 'orders', '9a000000-0000-0000-0000-000000000002'),
  ('9b000000-0000-0000-0000-000000000003', 'tb app C2',     true, 'orders', '9a000000-0000-0000-0000-000000000003'),
  ('9b000000-0000-0000-0000-000000000004', 'tb app HYB',    true, 'hybrid', '9a000000-0000-0000-0000-000000000004'),
  ('9b000000-0000-0000-0000-000000000005', 'tb app D3-hyb', true, 'hybrid', '9a000000-0000-0000-0000-000000000005'),
  ('9b000000-0000-0000-0000-000000000006', 'tb app D3-a',   true, 'orders', '9a000000-0000-0000-0000-000000000005'),
  ('9b000000-0000-0000-0000-000000000007', 'tb app D3-b',   true, 'orders', '9a000000-0000-0000-0000-000000000005'),
  ('9b000000-0000-0000-0000-000000000008', 'tb app NULL',   true, 'orders', '9a000000-0000-0000-0000-000000000006'),
  ('9b000000-0000-0000-0000-000000000009', 'tb app ZERO',   true, 'orders', '9a000000-0000-0000-0000-000000000007'),
  -- second app on scheme A, used for the "same scheme via two apps" case
  ('9b000000-0000-0000-0000-00000000000a', 'tb app A2',     true, 'orders', '9a000000-0000-0000-0000-000000000001'),
  ('9b000000-0000-0000-0000-00000000000b', 'tb app FRAC',   true, 'orders', '9a000000-0000-0000-0000-000000000008');

-- Hybrid rules: makes the day-by-day fallback path active for these two apps,
-- and (for scheme D3) forces every app on that scheme down the ungrouped path.
insert into public.app_hybrid_rules (app_id, min_hours_for_shift, shift_rate, fallback_to_orders)
values
  ('9b000000-0000-0000-0000-000000000004', 4.00, 50.00, true),
  ('9b000000-0000-0000-0000-000000000005', 4.00, 50.00, true);

-- ── Employees ────────────────────────────────────────────────────────────────
insert into public.employees (id, name, status)
values
  ('9c000000-0000-0000-0000-00000000000a', 'tb emp A',  'active'),
  ('9c000000-0000-0000-0000-00000000000b', 'tb emp B',  'active'),
  ('9c000000-0000-0000-0000-00000000000c', 'tb emp C',  'active'),
  ('9c000000-0000-0000-0000-00000000000d', 'tb emp D',  'active'),
  ('9c000000-0000-0000-0000-00000000000e', 'tb emp E',  'active'),
  ('9c000000-0000-0000-0000-00000000000f', 'tb emp F',  'active'),
  ('9c000000-0000-0000-0000-000000000010', 'tb emp H',  'active'),
  ('9c000000-0000-0000-0000-000000000011', 'tb emp D3', 'active'),
  ('9c000000-0000-0000-0000-000000000012', 'tb emp I',  'active'),
  ('9c000000-0000-0000-0000-000000000013', 'tb emp J',  'active'),
  ('9c000000-0000-0000-0000-000000000014', 'tb emp FRAC', 'active');

-- ── Orders (month 2099-03) ───────────────────────────────────────────────────
-- Helper shape: spread N orders over distinct days so the (employee, date, app)
-- unique constraint holds and the hybrid day loop sees per-day rows.
-- 12 days x 10 orders = 120 (above the 100 target); 5 days x 10 = 50 (below).

-- A: one qualifying scheme (A, bonus 300)
insert into public.daily_orders (employee_id, app_id, date, orders_count)
select '9c000000-0000-0000-0000-00000000000a', '9b000000-0000-0000-0000-000000000001',
       date '2099-03-01' + (n || ' day')::interval, 10
from generate_series(0, 11) as n;

-- B: two distinct qualifying schemes, 300 and 500 (D1 duplication route)
insert into public.daily_orders (employee_id, app_id, date, orders_count)
select '9c000000-0000-0000-0000-00000000000b', '9b000000-0000-0000-0000-000000000001',
       date '2099-03-01' + (n || ' day')::interval, 10
from generate_series(0, 11) as n;
insert into public.daily_orders (employee_id, app_id, date, orders_count)
select '9c000000-0000-0000-0000-00000000000b', '9b000000-0000-0000-0000-000000000002',
       date '2099-03-01' + (n || ' day')::interval, 10
from generate_series(0, 11) as n;

-- C: two distinct qualifying schemes with equal bonuses (500 and 500)
insert into public.daily_orders (employee_id, app_id, date, orders_count)
select '9c000000-0000-0000-0000-00000000000c', '9b000000-0000-0000-0000-000000000002',
       date '2099-03-01' + (n || ' day')::interval, 10
from generate_series(0, 11) as n;
insert into public.daily_orders (employee_id, app_id, date, orders_count)
select '9c000000-0000-0000-0000-00000000000c', '9b000000-0000-0000-0000-000000000003',
       date '2099-03-01' + (n || ' day')::interval, 10
from generate_series(0, 11) as n;

-- D: one scheme reached via two apps (60 + 60 = 120 against scheme A)
insert into public.daily_orders (employee_id, app_id, date, orders_count)
select '9c000000-0000-0000-0000-00000000000d', '9b000000-0000-0000-0000-000000000001',
       date '2099-03-01' + (n || ' day')::interval, 10
from generate_series(0, 5) as n;
insert into public.daily_orders (employee_id, app_id, date, orders_count)
select '9c000000-0000-0000-0000-00000000000d', '9b000000-0000-0000-0000-00000000000a',
       date '2099-03-01' + (n || ' day')::interval, 10
from generate_series(0, 5) as n;

-- E: one scheme qualifies (A, 300), one misses its target (B, 500, only 50 orders)
insert into public.daily_orders (employee_id, app_id, date, orders_count)
select '9c000000-0000-0000-0000-00000000000e', '9b000000-0000-0000-0000-000000000001',
       date '2099-03-01' + (n || ' day')::interval, 10
from generate_series(0, 11) as n;
insert into public.daily_orders (employee_id, app_id, date, orders_count)
select '9c000000-0000-0000-0000-00000000000e', '9b000000-0000-0000-0000-000000000002',
       date '2099-03-01' + (n || ' day')::interval, 10
from generate_series(0, 4) as n;

-- F: no scheme qualifies (50 orders against a 100 target)
insert into public.daily_orders (employee_id, app_id, date, orders_count)
select '9c000000-0000-0000-0000-00000000000f', '9b000000-0000-0000-0000-000000000001',
       date '2099-03-01' + (n || ' day')::interval, 10
from generate_series(0, 4) as n;

-- H: hybrid fallback orders only (no shifts) — must count toward qualification
insert into public.daily_orders (employee_id, app_id, date, orders_count)
select '9c000000-0000-0000-0000-000000000010', '9b000000-0000-0000-0000-000000000004',
       date '2099-03-01' + (n || ' day')::interval, 10
from generate_series(0, 11) as n;

-- D3: two order apps sharing scheme D3, which also has a hybrid sibling app.
-- The hybrid sibling defeats the grouped branch, so both apps take the
-- ungrouped path — the route that previously double-awarded the same bonus.
insert into public.daily_orders (employee_id, app_id, date, orders_count)
select '9c000000-0000-0000-0000-000000000011', '9b000000-0000-0000-0000-000000000006',
       date '2099-03-01' + (n || ' day')::interval, 10
from generate_series(0, 11) as n;
insert into public.daily_orders (employee_id, app_id, date, orders_count)
select '9c000000-0000-0000-0000-000000000011', '9b000000-0000-0000-0000-000000000007',
       date '2099-03-01' + (n || ' day')::interval, 10
from generate_series(0, 11) as n;

-- I: scheme with NULL target_orders / NULL target_bonus
insert into public.daily_orders (employee_id, app_id, date, orders_count)
select '9c000000-0000-0000-0000-000000000012', '9b000000-0000-0000-0000-000000000008',
       date '2099-03-01' + (n || ' day')::interval, 10
from generate_series(0, 11) as n;

-- J: scheme with a configured target but a zero bonus
insert into public.daily_orders (employee_id, app_id, date, orders_count)
select '9c000000-0000-0000-0000-000000000013', '9b000000-0000-0000-0000-000000000009',
       date '2099-03-01' + (n || ' day')::interval, 10
from generate_series(0, 11) as n;

-- FRAC: single qualifying scheme whose bonus carries cents (500.50)
insert into public.daily_orders (employee_id, app_id, date, orders_count)
select '9c000000-0000-0000-0000-000000000014', '9b000000-0000-0000-0000-00000000000b',
       date '2099-03-01' + (n || ' day')::interval, 10
from generate_series(0, 11) as n;

-- ═════════════════════════════════════════════════════════════════════════════
-- A. One qualifying scheme => exactly one bonus
-- ═════════════════════════════════════════════════════════════════════════════
select is(
  (select target_bonus from public.calculate_employee_platform_pay('9c000000-0000-0000-0000-00000000000a', '2099-03')),
  300::numeric,
  'A: single qualifying scheme awards its target bonus once'
);

select is(
  (select base_salary from public.calculate_employee_platform_pay('9c000000-0000-0000-0000-00000000000a', '2099-03')),
  420::numeric,
  'A: base_salary is 120 platform earnings + 300 bonus'
);

-- ═════════════════════════════════════════════════════════════════════════════
-- B. Two qualifying schemes, 300 and 500 => 500 only (D1 duplication route)
-- ═════════════════════════════════════════════════════════════════════════════
select is(
  (select target_bonus from public.calculate_employee_platform_pay('9c000000-0000-0000-0000-00000000000b', '2099-03')),
  500::numeric,
  'B: two qualifying schemes (300, 500) award only the highest — never 800'
);

select is(
  (select base_salary from public.calculate_employee_platform_pay('9c000000-0000-0000-0000-00000000000b', '2099-03')),
  740::numeric,
  'B: base_salary is 240 platform earnings + a single 500 bonus'
);

-- ═════════════════════════════════════════════════════════════════════════════
-- C. Two qualifying schemes with equal bonuses => that value once
-- ═════════════════════════════════════════════════════════════════════════════
select is(
  (select target_bonus from public.calculate_employee_platform_pay('9c000000-0000-0000-0000-00000000000c', '2099-03')),
  500::numeric,
  'C: tied bonuses (500, 500) award 500 once — never 1000'
);

select is(
  (select base_salary from public.calculate_employee_platform_pay('9c000000-0000-0000-0000-00000000000c', '2099-03')),
  740::numeric,
  'C: base_salary is 240 platform earnings + a single 500 bonus'
);

-- ═════════════════════════════════════════════════════════════════════════════
-- D. Same scheme reached via two apps => one bonus
-- ═════════════════════════════════════════════════════════════════════════════
select is(
  (select target_bonus from public.calculate_employee_platform_pay('9c000000-0000-0000-0000-00000000000d', '2099-03')),
  300::numeric,
  'D: one scheme reached through two apps awards its bonus once'
);

select is(
  (select base_salary from public.calculate_employee_platform_pay('9c000000-0000-0000-0000-00000000000d', '2099-03')),
  420::numeric,
  'D: shared-scheme orders are priced once (120) plus a single 300 bonus'
);

-- ═════════════════════════════════════════════════════════════════════════════
-- E. One qualifies, one fails its target => the qualifying bonus only
-- ═════════════════════════════════════════════════════════════════════════════
select is(
  (select target_bonus from public.calculate_employee_platform_pay('9c000000-0000-0000-0000-00000000000e', '2099-03')),
  300::numeric,
  'E: MAX is taken over QUALIFYING schemes only — the unreached 500 is ignored'
);

select is(
  (select base_salary from public.calculate_employee_platform_pay('9c000000-0000-0000-0000-00000000000e', '2099-03')),
  470::numeric,
  'E: base_salary is 170 platform earnings + the 300 bonus that qualified'
);

-- ═════════════════════════════════════════════════════════════════════════════
-- F. No scheme qualifies => zero bonus
-- ═════════════════════════════════════════════════════════════════════════════
select is(
  (select target_bonus from public.calculate_employee_platform_pay('9c000000-0000-0000-0000-00000000000f', '2099-03')),
  0::numeric,
  'F: no qualifying scheme awards no bonus'
);

select is(
  (select base_salary from public.calculate_employee_platform_pay('9c000000-0000-0000-0000-00000000000f', '2099-03')),
  50::numeric,
  'F: base_salary is platform earnings only'
);

-- ═════════════════════════════════════════════════════════════════════════════
-- G. Base earnings from all platforms still sum normally
-- ═════════════════════════════════════════════════════════════════════════════
select is(
  (
    select pay.base_salary - pay.target_bonus
    from public.calculate_employee_platform_pay('9c000000-0000-0000-0000-00000000000b', '2099-03') as pay
  ),
  (
    select coalesce(sum((entry ->> 'earnings')::numeric), 0)
    from public.calculate_employee_platform_pay('9c000000-0000-0000-0000-00000000000b', '2099-03') as pay,
         lateral jsonb_array_elements(pay.platform_breakdown) as entry
  ),
  'G: base_salary minus the bonus equals the sum of per-platform earnings'
);

-- ═════════════════════════════════════════════════════════════════════════════
-- H. Hybrid fallback orders count toward target qualification
-- ═════════════════════════════════════════════════════════════════════════════
select is(
  (select target_bonus from public.calculate_employee_platform_pay('9c000000-0000-0000-0000-000000000010', '2099-03')),
  400::numeric,
  'H: hybrid fallback-to-orders days qualify the employee for the target bonus'
);

select is(
  (select base_salary from public.calculate_employee_platform_pay('9c000000-0000-0000-0000-000000000010', '2099-03')),
  520::numeric,
  'H: base_salary is 120 fallback-order earnings + the 400 bonus, counted once'
);

-- ═════════════════════════════════════════════════════════════════════════════
-- D3. Shared scheme forced down the ungrouped path => still one bonus
-- ═════════════════════════════════════════════════════════════════════════════
select is(
  (select target_bonus from public.calculate_employee_platform_pay('9c000000-0000-0000-0000-000000000011', '2099-03')),
  700::numeric,
  'D3: a hybrid sibling defeating the grouped branch no longer double-awards the same scheme bonus (was 1400)'
);

select is(
  (select base_salary from public.calculate_employee_platform_pay('9c000000-0000-0000-0000-000000000011', '2099-03')),
  940::numeric,
  'D3: base_salary is 240 platform earnings + a single 700 bonus'
);

-- ═════════════════════════════════════════════════════════════════════════════
-- I. NULL target_bonus / NULL target_orders is zero-safe
-- ═════════════════════════════════════════════════════════════════════════════
select is(
  (select target_bonus from public.calculate_employee_platform_pay('9c000000-0000-0000-0000-000000000012', '2099-03')),
  0::numeric,
  'I: a scheme with NULL target_orders/target_bonus never awards a bonus'
);

select is(
  (select base_salary from public.calculate_employee_platform_pay('9c000000-0000-0000-0000-000000000012', '2099-03')),
  120::numeric,
  'I: base_salary is unaffected by an unconfigured target'
);

-- ═════════════════════════════════════════════════════════════════════════════
-- J. Zero target_bonus produces no extra payout
-- ═════════════════════════════════════════════════════════════════════════════
select is(
  (select target_bonus from public.calculate_employee_platform_pay('9c000000-0000-0000-0000-000000000013', '2099-03')),
  0::numeric,
  'J: a configured target with a zero bonus awards nothing'
);

select is(
  (select base_salary from public.calculate_employee_platform_pay('9c000000-0000-0000-0000-000000000013', '2099-03')),
  120::numeric,
  'J: base_salary is platform earnings only when the bonus is zero'
);

-- ═════════════════════════════════════════════════════════════════════════════
-- Fractional bonus — pins the CURRENT rounding contract.
--
-- Documented behaviour, not a new rule: per-platform earnings are rounded as
-- they are produced, the raw bonus is added to that sum, and base_salary is
-- rounded once at the end (PostgreSQL numeric round() goes half away from
-- zero). target_bonus is reported unrounded.
--
-- The consequence is deliberate and asserted below: with a bonus carrying
-- cents, base_salary is NOT equal to platform earnings plus target_bonus.
-- 120 + 500.50 = 620.50 -> 621, so base_salary - platform earnings = 501,
-- half a unit more than the bonus itself. Changing this is a salary-rounding
-- decision and is out of scope here; these assertions exist so such a change
-- cannot happen silently.
-- ═════════════════════════════════════════════════════════════════════════════
select is(
  (select target_bonus from public.calculate_employee_platform_pay('9c000000-0000-0000-0000-000000000014', '2099-03')),
  500.50::numeric,
  'FRAC: target_bonus is reported unrounded, with its cents intact'
);

select is(
  (select base_salary from public.calculate_employee_platform_pay('9c000000-0000-0000-0000-000000000014', '2099-03')),
  621::numeric,
  'FRAC: base_salary rounds 120 + 500.50 = 620.50 up to 621, half away from zero'
);

select is(
  (
    select pay.base_salary - coalesce(sum((entry ->> 'earnings')::numeric), 0)
    from public.calculate_employee_platform_pay('9c000000-0000-0000-0000-000000000014', '2099-03') as pay,
         lateral jsonb_array_elements(pay.platform_breakdown) as entry
    group by pay.base_salary
  ),
  501::numeric,
  'FRAC: the rounding delta is carried by base_salary, not by target_bonus (501 vs a 500.50 bonus)'
);

-- ═════════════════════════════════════════════════════════════════════════════
-- Live RPC output compatibility
-- ═════════════════════════════════════════════════════════════════════════════
select ok(
  pg_get_function_result('public.calculate_employee_platform_pay(uuid,text)'::regprocedure) like '%target_bonus numeric%',
  'RPC: calculate_employee_platform_pay exposes target_bonus'
);

select ok(
  pg_get_function_result('public.preview_salary_for_month(text)'::regprocedure) like '%target_bonus numeric%',
  'RPC: preview_salary_for_month exposes target_bonus'
);

select ok(
  pg_get_function_result('public.calculate_salary_for_employee_month(uuid,text,text,numeric,text)'::regprocedure)
    not like '%target_bonus%',
  'RPC: calculate_salary_for_employee_month output shape is unchanged'
);

select ok(
  pg_get_function_result('public.calculate_salary_for_month(text,text)'::regprocedure)
    not like '%target_bonus%',
  'RPC: calculate_salary_for_month output shape is unchanged (its RETURN QUERY row type still matches)'
);

-- H (continued): the bonus survives exactly once through the live preview path.
select is(
  (
    select preview.target_bonus
    from public.preview_salary_for_month('2099-03') as preview
    where preview.employee_id = '9c000000-0000-0000-0000-00000000000b'
  ),
  500::numeric,
  'RPC: preview_salary_for_month reports the single highest bonus'
);

select is(
  (
    select preview.base_salary
    from public.preview_salary_for_month('2099-03') as preview
    where preview.employee_id = '9c000000-0000-0000-0000-00000000000b'
  ),
  740::numeric,
  'RPC: preview_salary_for_month base_salary includes the bonus exactly once'
);

-- H (continued): and exactly once through the persisting engine path.
select is(
  (
    select engine.base_salary
    from public.calculate_salary_for_employee_month(
      '9c000000-0000-0000-0000-00000000000b',
      '2099-03',
      'cash',
      0,
      null
    ) as engine
  ),
  740::numeric,
  'RPC: calculate_salary_for_employee_month persists the bonus exactly once'
);

-- ═════════════════════════════════════════════════════════════════════════════
-- Privilege posture of the three rewritten routines.
--
-- CREATE OR REPLACE resets any attribute it does not restate, and DROP+CREATE
-- discards the ACL entirely, so both are easy ways to silently escalate
-- privileges while "only" changing business logic. These assertions pin the
-- settled posture so a future rewrite cannot drift it unnoticed.
-- ═════════════════════════════════════════════════════════════════════════════
select ok(
  not (select prosecdef from pg_proc
       where oid = 'public.calculate_order_salary_for_app(uuid,integer,integer,uuid[],boolean)'::regprocedure),
  'privileges: calculate_order_salary_for_app stays SECURITY INVOKER'
);

select ok(
  (select prosecdef from pg_proc
   where oid = 'public.calculate_employee_platform_pay(uuid,text)'::regprocedure),
  'privileges: calculate_employee_platform_pay stays SECURITY DEFINER'
);

select ok(
  (select prosecdef from pg_proc
   where oid = 'public.preview_salary_for_month(text)'::regprocedure),
  'privileges: preview_salary_for_month stays SECURITY DEFINER'
);

-- The two functions rebuilt with DROP + CREATE must not have lost or widened
-- their EXECUTE grants.
select ok(
  not has_function_privilege('anon', 'public.calculate_employee_platform_pay(uuid,text)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.calculate_employee_platform_pay(uuid,text)', 'EXECUTE')
  and has_function_privilege('service_role', 'public.calculate_employee_platform_pay(uuid,text)', 'EXECUTE'),
  'privileges: calculate_employee_platform_pay EXECUTE is service_role only'
);

select ok(
  not has_function_privilege('anon', 'public.preview_salary_for_month(text)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.preview_salary_for_month(text)', 'EXECUTE')
  and has_function_privilege('service_role', 'public.preview_salary_for_month(text)', 'EXECUTE'),
  'privileges: preview_salary_for_month EXECUTE is service_role only'
);

-- calculate_order_salary_for_app is rebuilt with CREATE OR REPLACE, which
-- preserves grants — but a future conversion to DROP + CREATE would silently
-- discard them, so pin the migration-proven ACL here too. Intended state:
-- REVOKE from PUBLIC/anon/authenticated (20260501000000, 20260503000002,
-- 20260504000001) and GRANT to service_role (008_reference_data.sql).
select ok(
  not has_function_privilege('anon', 'public.calculate_order_salary_for_app(uuid,integer,integer,uuid[],boolean)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.calculate_order_salary_for_app(uuid,integer,integer,uuid[],boolean)', 'EXECUTE')
  and has_function_privilege('service_role', 'public.calculate_order_salary_for_app(uuid,integer,integer,uuid[],boolean)', 'EXECUTE'),
  'privileges: calculate_order_salary_for_app EXECUTE is service_role only'
);

-- ═════════════════════════════════════════════════════════════════════════════
-- Batch A regression coverage
-- ═════════════════════════════════════════════════════════════════════════════
select ok(
  exists (
    select 1
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'telegram_rider_requests'
      and t.tgname = 'telegram_rider_requests_updated_at'
      and not t.tgisinternal
  ),
  'Batch A: telegram_rider_requests_updated_at trigger is present'
);

-- Functional proof the restored trigger actually maintains updated_at.
insert into public.employees (id, name, status)
values ('9c000000-0000-0000-0000-0000000000ff', 'tb emp telegram', 'active');

-- request_type 'iban_update' keeps telegram_rider_requests_shape_check
-- satisfied without needing a vehicle or a photo fixture, and leaving status
-- at 'pending' keeps telegram_rider_requests_resolution_check satisfied.
insert into public.telegram_rider_requests (
  id, employee_id, request_type, description, new_iban,
  telegram_chat_id, telegram_message_id, updated_at
)
values (
  '9d000000-0000-0000-0000-000000000001',
  '9c000000-0000-0000-0000-0000000000ff',
  'iban_update',
  'trigger regression fixture',
  'SA0380000000608010167519',
  1, 1,
  timestamptz '2000-01-01 00:00:00+00'
);

update public.telegram_rider_requests
set description = 'trigger regression fixture, updated'
where id = '9d000000-0000-0000-0000-000000000001';

select ok(
  (
    select updated_at > timestamptz '2000-01-01 00:00:00+00'
    from public.telegram_rider_requests
    where id = '9d000000-0000-0000-0000-000000000001'
  ),
  'Batch A: the restored trigger refreshes updated_at on UPDATE'
);

select is(
  (
    select count(*)::int
    from pg_policies
    where schemaname = 'public'
      and (
        (tablename = 'admin_action_log'  and policyname = 'admin_action_log_insert_policy')
        or (tablename = 'maintenance_parts' and policyname in (
             'Active users can view maintenance_parts',
             'Operations/admin can manage maintenance_parts'))
        or (tablename = 'spare_parts' and policyname in (
             'Active users can view spare_parts',
             'Admin/operations can manage spare_parts'))
      )
  ),
  0,
  'Batch A: all five stale pre-unification policies are gone'
);

-- The dropped ALL policies are superseded by the whole unified write set, so
-- assert the complete replacement set the migration's guard requires — not just
-- the select policy.
select is(
  (
    select count(*)::int
    from pg_policies
    where schemaname = 'public'
      and tablename in ('maintenance_parts', 'spare_parts')
      and policyname in (
        'unified_select_policy',
        'unified_insert_policy',
        'unified_update_policy',
        'unified_delete_policy'
      )
  ),
  8,
  'Batch A: all four unified policies survive on both parts tables (2 tables x 4)'
);

select is(
  (
    select column_default
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'system_settings'
      and column_name = 'project_name_ar'
  ),
  '''''::text',
  'Batch A: system_settings.project_name_ar default is an empty string'
);

select is(
  (
    select column_default
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'system_settings'
      and column_name = 'project_name_en'
  ),
  '''''::text',
  'Batch A: system_settings.project_name_en default is an empty string'
);

\else

select plan(1);
select skip(
  'target-bonus migration 20260816121000 is not applied in this replay; run via db:prepush',
  1
);

\endif

select * from finish();
rollback;
