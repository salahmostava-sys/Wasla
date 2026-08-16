-- Violation review cascade — database-level regression coverage for
-- 20260816190000_cascade_delete_violation_reviews.sql.
--
-- The migration replaced a trigger that deleted review rows by violation_number
-- fallback with real foreign keys. The single most important assertion in this
-- file is the one that fallback got wrong: deleting an OLD ledger row must not
-- delete a NEWLY re-imported pending review that happens to share the ticket
-- number. Because violation_review_queue is UNIQUE on violation_number, that was
-- not a rare edge case — it was the normal re-import path.

begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select case when exists (
  select 1 from pg_constraint
  where conname = 'violation_review_queue_transferred_deduction_id_fkey'
) then 'true' else 'false' end as cascade_applied \gset

\if :cascade_applied

select plan(31);

-- ── Fixtures ────────────────────────────────────────────────────────────────
insert into public.employees (id, name, status) values
  ('f1000000-0000-4000-8000-000000000001', 'مندوب المخالفات', 'active');

insert into public.external_deductions (id, employee_id, type, amount, apply_month, violation_number, incident_date)
values
  ('f2000000-0000-4000-8000-000000000001','f1000000-0000-4000-8000-000000000001','fine',150,'2099-03','TICKET-A','2099-03-01'),
  ('f2000000-0000-4000-8000-000000000002','f1000000-0000-4000-8000-000000000001','fine',200,'2099-03','TICKET-B','2099-03-02');

insert into public.rental_violation_charges (id, violation_number, incident_date, amount, lessor_name)
values ('f3000000-0000-4000-8000-000000000001','TICKET-C','2099-03-03',300,'مؤجر تجريبي');

insert into public.violation_review_queue
  (id, violation_number, incident_date, amount, status, transferred_deduction_id, transferred_rental_charge_id)
values
  -- transferred into deduction A
  ('f4000000-0000-4000-8000-000000000001','TICKET-A','2099-03-01',150,'transferred','f2000000-0000-4000-8000-000000000001',null),
  -- transferred into deduction B (the control: must survive A's deletion)
  ('f4000000-0000-4000-8000-000000000002','TICKET-B','2099-03-02',200,'transferred','f2000000-0000-4000-8000-000000000002',null),
  -- transferred into a rental charge
  ('f4000000-0000-4000-8000-000000000003','TICKET-C','2099-03-03',300,'transferred',null,'f3000000-0000-4000-8000-000000000001'),
  -- never transferred: an ordinary pending review
  ('f4000000-0000-4000-8000-000000000004','TICKET-D','2099-03-04',400,'pending',null,null);

-- ═══ 1. Exact relational identity ═══════════════════════════════════════════
select is(
  (select confdeltype from pg_constraint where conname='violation_review_queue_transferred_deduction_id_fkey'),
  'c', 'transferred_deduction_id has an exact FK with ON DELETE CASCADE'
);

select is(
  (select confdeltype from pg_constraint where conname='violation_review_queue_transferred_rental_charge_id_fkey'),
  'c', 'transferred_rental_charge_id has an exact FK with ON DELETE CASCADE'
);

select is(
  (select confrelid::regclass::text from pg_constraint where conname='violation_review_queue_transferred_deduction_id_fkey'),
  'external_deductions', 'the deduction FK points at external_deductions'
);

select is(
  (select confrelid::regclass::text from pg_constraint where conname='violation_review_queue_transferred_rental_charge_id_fkey'),
  'rental_violation_charges', 'the rental FK points at rental_violation_charges'
);

-- Exactly ONE foreign key per column. Both columns already carried an
-- ON DELETE SET NULL constraint before this migration; adding a second FK rather
-- than replacing it left SET NULL to blank the link first, after which CASCADE
-- matched nothing and the review row survived a parent deletion. These two
-- assertions are what caught that.
select is(
  (select count(*)::int from pg_constraint
   where conrelid='public.violation_review_queue'::regclass and contype='f'
     and conkey = array[(select attnum from pg_attribute
                         where attrelid='public.violation_review_queue'::regclass
                           and attname='transferred_deduction_id')]),
  1, 'transferred_deduction_id has exactly one foreign key, not a CASCADE stacked on a SET NULL'
);

select is(
  (select count(*)::int from pg_constraint
   where conrelid='public.violation_review_queue'::regclass and contype='f'
     and conkey = array[(select attnum from pg_attribute
                         where attrelid='public.violation_review_queue'::regclass
                           and attname='transferred_rental_charge_id')]),
  1, 'transferred_rental_charge_id has exactly one foreign key'
);

-- ═══ 2. No violation_number fallback survives ═══════════════════════════════
select is(
  (select count(*)::int from pg_trigger t join pg_class c on c.oid=t.tgrelid
   where c.relname in ('external_deductions','rental_violation_charges')
     and t.tgname in ('trg_external_deduction_violation_deleted','trg_rental_violation_charge_deleted')),
  0, 'the fallback triggers are gone'
);

select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid=p.pronamespace
   where n.nspname='public'
     and p.proname in ('handle_external_deduction_violation_deleted','handle_rental_violation_charge_deleted')),
  0, 'the fallback trigger functions are gone'
);

-- ═══ 3. Deleting a deduction removes ONLY its own review ════════════════════
delete from public.external_deductions where id='f2000000-0000-4000-8000-000000000001';

select is(
  (select count(*)::int from public.violation_review_queue where id='f4000000-0000-4000-8000-000000000001'),
  0, 'the review linked to the deleted deduction is cascaded away'
);

select is(
  (select count(*)::int from public.violation_review_queue where id='f4000000-0000-4000-8000-000000000002'),
  1, 'the review linked to a DIFFERENT deduction survives'
);

select is(
  (select count(*)::int from public.violation_review_queue where id='f4000000-0000-4000-8000-000000000003'),
  1, 'the rental-charge review is untouched by a deduction deletion'
);

select is(
  (select count(*)::int from public.violation_review_queue where id='f4000000-0000-4000-8000-000000000004'),
  1, 'the never-transferred pending review is untouched'
);

-- ═══ 4. The bug the fallback caused ═════════════════════════════════════════
-- TICKET-A is now importable again (its review went with its deduction). Re-import
-- it as pending, then delete an UNRELATED older ledger row that shares nothing but
-- the ticket-number namespace. Under the old `OR violation_number = OLD.violation_number`
-- arm this freshly reopened row was deleted; it must now survive.
insert into public.violation_review_queue (id, violation_number, incident_date, amount, status)
values ('f4000000-0000-4000-8000-000000000005','TICKET-A','2099-03-01',150,'pending');

insert into public.external_deductions (id, employee_id, type, amount, apply_month, violation_number, incident_date)
values ('f2000000-0000-4000-8000-000000000003','f1000000-0000-4000-8000-000000000001','fine',150,'2099-02','TICKET-A','2099-02-01');

delete from public.external_deductions where id='f2000000-0000-4000-8000-000000000003';

select is(
  (select count(*)::int from public.violation_review_queue where id='f4000000-0000-4000-8000-000000000005'),
  1,
  'a re-imported PENDING review survives deletion of an unrelated older deduction sharing its violation_number'
);

select is(
  (select status from public.violation_review_queue where id='f4000000-0000-4000-8000-000000000005'),
  'pending', 'and it is still pending, not silently reopened or altered'
);

-- ═══ 5. Rental charge deletion ══════════════════════════════════════════════
delete from public.rental_violation_charges where id='f3000000-0000-4000-8000-000000000001';

select is(
  (select count(*)::int from public.violation_review_queue where id='f4000000-0000-4000-8000-000000000003'),
  0, 'deleting a rental charge cascades away its linked review'
);

select is(
  (select count(*)::int from public.violation_review_queue where id='f4000000-0000-4000-8000-000000000004'),
  1, 'and leaves the never-transferred pending review alone'
);

select is(
  (select count(*)::int from public.violation_review_queue where id='f4000000-0000-4000-8000-000000000002'),
  1, 'and leaves the other deduction-linked review alone'
);

-- ═══ 6. Dangling links are impossible now ═══════════════════════════════════
select throws_ok(
  $$insert into public.violation_review_queue
    (violation_number, incident_date, amount, status, transferred_deduction_id)
    values ('TICKET-Z','2099-03-09',90,'transferred','f2000000-0000-4000-8000-0000000000ff')$$,
  '23503', null,
  'a review can no longer point at a non-existent deduction — which is why the orphan cleanup was a one-time step'
);

select throws_ok(
  $$insert into public.violation_review_queue
    (violation_number, incident_date, amount, status, transferred_rental_charge_id)
    values ('TICKET-Y','2099-03-10',90,'transferred','f3000000-0000-4000-8000-0000000000ff')$$,
  '23503', null, 'nor at a non-existent rental charge'
);

-- ═══ 7. Never-transferred rows are not "orphans" ════════════════════════════
-- The previous migration's cleanup also deleted rows where BOTH links were null,
-- which is the normal state of every pending review. Re-running that predicate
-- must find nothing to delete among the fixtures still present.
select is(
  (select count(*)::int from public.violation_review_queue review
   where review.transferred_deduction_id is not null
     and not exists (select 1 from public.external_deductions d where d.id = review.transferred_deduction_id)),
  0, 'no genuine deduction orphans exist'
);

select is(
  (select count(*)::int from public.violation_review_queue review
   where review.transferred_rental_charge_id is not null
     and not exists (select 1 from public.rental_violation_charges c where c.id = review.transferred_rental_charge_id)),
  0, 'no genuine rental-charge orphans exist'
);

select ok(
  (select count(*) from public.violation_review_queue
   where transferred_deduction_id is null and transferred_rental_charge_id is null) > 0,
  'never-transferred rows still exist and were NOT treated as orphans'
);

-- ═══ 8. Legacy ghost: PRE-migration state -> cleanup -> POST state ══════════
--
-- The rows the dangling-link cleanup can never see. Under the OLD
-- ON DELETE SET NULL foreign keys, deleting a parent BLANKED the link instead of
-- removing the review, leaving `status='transferred'` with both links NULL — a
-- row holding the UNIQUE(violation_number) slot forever so the ticket could never
-- be re-imported.
--
-- Reconstructing that state requires dropping the pairing CHECK this migration
-- adds, because the constraint now makes the state unconstructible. That is the
-- point, and it is asserted directly below: the drop is what proves the
-- constraint was doing the work, and everything here rolls back with the suite.
savepoint before_legacy_reconstruction;

alter table public.violation_review_queue
  drop constraint violation_review_queue_transferred_link_required;

-- PRE-MIGRATION shape: exactly what SET NULL left behind.
insert into public.violation_review_queue
  (id, violation_number, incident_date, amount, status, transferred_deduction_id, transferred_rental_charge_id)
values
  ('f5000000-0000-4000-8000-000000000001','GHOST-1','2099-04-01',110,'transferred',null,null),
  ('f5000000-0000-4000-8000-000000000002','GHOST-2','2099-04-02',120,'transferred',null,null);

-- Legitimate neighbours that must NOT be swept up by the cleanup.
insert into public.violation_review_queue
  (id, violation_number, incident_date, amount, status, transferred_deduction_id)
values ('f5000000-0000-4000-8000-000000000003','LIVE-DED','2099-04-03',130,'transferred','f2000000-0000-4000-8000-000000000002');

insert into public.rental_violation_charges (id, violation_number, incident_date, amount, lessor_name)
values ('f3000000-0000-4000-8000-000000000002','LIVE-RENT','2099-04-04',140,'مؤجر حي');
insert into public.violation_review_queue
  (id, violation_number, incident_date, amount, status, transferred_rental_charge_id)
values ('f5000000-0000-4000-8000-000000000004','LIVE-RENT','2099-04-04',140,'transferred','f3000000-0000-4000-8000-000000000002');

insert into public.violation_review_queue (id, violation_number, incident_date, amount, status)
values ('f5000000-0000-4000-8000-000000000005','PLAIN-PENDING','2099-04-05',150,'pending');

select is(
  (select count(*)::int from public.violation_review_queue
   where status='transferred' and transferred_deduction_id is null and transferred_rental_charge_id is null),
  2, 'PRE: two legacy ghosts exist in the historical shape'
);

-- Re-run the migration's own cleanup predicate verbatim.
delete from public.violation_review_queue
where status = 'transferred'
  and transferred_deduction_id is null
  and transferred_rental_charge_id is null;

select is(
  (select count(*)::int from public.violation_review_queue
   where id in ('f5000000-0000-4000-8000-000000000001','f5000000-0000-4000-8000-000000000002')),
  0, 'POST: the cleanup removed both legacy ghosts, freeing their violation_number slots'
);

select is(
  (select count(*)::int from public.violation_review_queue where id='f5000000-0000-4000-8000-000000000003'),
  1, 'POST: a live transferred review linked to an external_deduction SURVIVES the cleanup'
);

select is(
  (select count(*)::int from public.violation_review_queue where id='f5000000-0000-4000-8000-000000000004'),
  1, 'POST: a live transferred review linked to a rental charge SURVIVES the cleanup'
);

select is(
  (select count(*)::int from public.violation_review_queue where id='f5000000-0000-4000-8000-000000000005'),
  1, 'POST: an ordinary pending review with both links NULL SURVIVES — it is not a ghost'
);

-- The freed ticket can now be re-imported, which is the whole purpose.
select lives_ok(
  $$insert into public.violation_review_queue (violation_number, incident_date, amount, status)
    values ('GHOST-1','2099-04-01',110,'pending')$$,
  'POST: the ticket held by a removed ghost can be re-imported as pending'
);

rollback to savepoint before_legacy_reconstruction;

-- ═══ 9. The ghost state cannot recur ════════════════════════════════════════
select throws_ok(
  $$insert into public.violation_review_queue (violation_number, incident_date, amount, status)
    values ('GHOST-NEW','2099-05-01',160,'transferred')$$,
  '23514', null,
  'a transferred review with NO link is now rejected outright — the ghost state is unreachable'
);

select throws_ok(
  $$insert into public.violation_review_queue
    (violation_number, incident_date, amount, status, transferred_deduction_id, transferred_rental_charge_id)
    values ('GHOST-BOTH','2099-05-02',170,'transferred',
            'f2000000-0000-4000-8000-000000000002','f3000000-0000-4000-8000-000000000001')$$,
  '23514', null,
  'a transferred review claiming BOTH a deduction and a rental charge is rejected'
);

select lives_ok(
  $$insert into public.violation_review_queue (violation_number, incident_date, amount, status)
    values ('PENDING-OK','2099-05-03',180,'pending')$$,
  'a pending review with both links NULL remains perfectly legal'
);

-- ═══ 10. Supporting indexes ═════════════════════════════════════════════════
select is(
  (select count(*)::int from pg_class
   where relname in ('violation_review_queue_transferred_deduction_idx',
                     'violation_review_queue_transferred_rental_charge_idx')),
  2, 'both referencing-side indexes exist so parent deletes do not seq-scan the queue'
);

\else

select plan(1);
select skip('violation cascade migration 20260816190000 is not applied in this replay; run via db:prepush', 1);

\endif

select * from finish();
rollback;
