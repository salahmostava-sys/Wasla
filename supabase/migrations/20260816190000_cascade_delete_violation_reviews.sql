-- Remove a violation review when the ledger row it was transferred into is deleted.
--
-- Rewritten from a trigger-based approach that matched on violation_number as a
-- fallback:
--
--   DELETE FROM violation_review_queue
--   WHERE transferred_deduction_id = OLD.id
--      OR (OLD.violation_number IS NOT NULL AND violation_number = OLD.violation_number);
--
-- That second arm is the problem. violation_number is the TICKET identity, not
-- the row identity, and violation_review_queue is UNIQUE on it — so exactly one
-- review row exists per ticket, and it is very often not the one that was
-- transferred into the deduction being deleted. Deleting an old settled fine
-- would therefore silently delete a freshly re-imported, still-pending review
-- for the same ticket: the reopened row disappears with no trace, which is the
-- opposite of what re-import is for. It also fires for rows never linked to that
-- deduction at all.
--
-- The correct identity is already on the table — transferred_deduction_id and
-- transferred_rental_charge_id — and both DO carry foreign keys already, added by
-- 20260811074623_violation_review_queue.sql and 20260811143000_rental_violation_charges.sql
-- (settled in supabase/baseline/005_finance_payroll.sql:622 and 004_fleet.sql:243).
-- They are declared ON DELETE **SET NULL**, which is the real reason a text
-- fallback looked necessary: deleting the ledger row silently blanked the link
-- and left a row still marked 'transferred' but pointing at nothing — the exact
-- "stale orphaned transferred review" state that then had to be swept up.
--
-- So the fix is to CHANGE those constraints, not to add more. Adding a second FK
-- to the same column does not work: PostgreSQL enforces both, SET NULL blanks the
-- column first, and the CASCADE then matches nothing — the review survives with a
-- null link. Each constraint below is therefore dropped and re-declared.
--
-- Referential actions are not subject to RLS, so the cleanup cannot be partially
-- applied by policy the way a SECURITY DEFINER trigger could be.
--
-- A re-imported pending row carries transferred_deduction_id IS NULL, so no
-- parent deletion can reach it. That is the invariant the old fallback broke.

BEGIN;

-- Defensive: an earlier draft of this same unapplied migration installed these.
-- They are superseded by the foreign keys below and must not remain, or the
-- violation_number fallback would still fire.
DROP TRIGGER IF EXISTS trg_external_deduction_violation_deleted ON public.external_deductions;
DROP TRIGGER IF EXISTS trg_rental_violation_charge_deleted ON public.rental_violation_charges;
DROP FUNCTION IF EXISTS public.handle_external_deduction_violation_deleted();
DROP FUNCTION IF EXISTS public.handle_rental_violation_charge_deleted();

-- ── 1a. Dangling-link cleanup ────────────────────────────────────────────────
-- Required before the foreign keys below: a FK cannot be added while a
-- referencing row points at something absent. Each arm needs a NON-NULL link
-- resolving to nothing.
DELETE FROM public.violation_review_queue AS review
WHERE review.transferred_deduction_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM public.external_deductions AS deduction
    WHERE deduction.id = review.transferred_deduction_id
  );

DELETE FROM public.violation_review_queue AS review
WHERE review.transferred_rental_charge_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM public.rental_violation_charges AS charge
    WHERE charge.id = review.transferred_rental_charge_id
  );

-- ── 1b. Legacy ghost cleanup ─────────────────────────────────────────────────
-- The rows 1a cannot reach, and the reason this migration needs a second pass.
--
-- Under the OLD `ON DELETE SET NULL` foreign keys, deleting the parent deduction
-- or rental charge did not delete the review — it BLANKED the link. What remains
-- is a row still marked 'transferred' with both link columns NULL: a ghost that
-- occupies the UNIQUE (violation_number) slot forever, so the ticket can never be
-- re-imported, while pointing at nothing that could ever be re-created. Because
-- its links are already NULL, the dangling-link cleanup above matches none of
-- them.
--
-- Deleting on `status = 'transferred' AND both links IS NULL` is safe here, and
-- the proof is that the state is unreachable by any legitimate write. Every
-- statement in this repository's history that sets status = 'transferred' assigns
-- a link in the SAME statement, atomically:
--
--   20260811074623_violation_review_queue.sql:86          -> transferred_deduction_id
--   20260811093647_add_violation_payroll_fields.sql:30    -> transferred_deduction_id
--   20260811133000_apply_violation_payroll_fields.sql:56  -> transferred_deduction_id
--   20260811143000_rental_violation_charges.sql:122       -> transferred_deduction_id
--   20260811143000_rental_violation_charges.sql:143       -> transferred_rental_charge_id
--   supabase/baseline/006_functions_triggers_views.sql:12099 / :12120 (settled form)
--
-- No migration and no application code ever sets either link back to NULL, and no
-- application code writes the 'transferred' status at all — the frontend only
-- carries it as a TypeScript union member. So a transferred row with both links
-- NULL cannot have been produced by a transfer; the only mechanism that could
-- produce it is the SET NULL referential action firing on a parent delete. That
-- makes it necessarily orphaned rather than merely ambiguous.
--
-- Scoped to 'transferred' precisely so it cannot touch pending rows, whose normal
-- state is exactly "both links NULL". An earlier draft deleted on the NULL pair
-- alone and would have wiped every pending review in the queue.
DELETE FROM public.violation_review_queue
WHERE status = 'transferred'
  AND transferred_deduction_id IS NULL
  AND transferred_rental_charge_id IS NULL;

-- ── 2. Exact relational identity ─────────────────────────────────────────────
-- Both the pre-existing SET NULL constraints and any half-applied constraint from
-- an earlier draft of this same unapplied migration are dropped, so exactly one
-- foreign key per column remains afterwards.
ALTER TABLE public.violation_review_queue
  DROP CONSTRAINT IF EXISTS violation_review_queue_transferred_deduction_id_fkey;
ALTER TABLE public.violation_review_queue
  DROP CONSTRAINT IF EXISTS violation_review_queue_transferred_deduction_fkey;
ALTER TABLE public.violation_review_queue
  ADD CONSTRAINT violation_review_queue_transferred_deduction_id_fkey
  FOREIGN KEY (transferred_deduction_id)
  REFERENCES public.external_deductions(id)
  ON DELETE CASCADE;

ALTER TABLE public.violation_review_queue
  DROP CONSTRAINT IF EXISTS violation_review_queue_transferred_rental_charge_id_fkey;
ALTER TABLE public.violation_review_queue
  DROP CONSTRAINT IF EXISTS violation_review_queue_transferred_rental_charge_fkey;
ALTER TABLE public.violation_review_queue
  ADD CONSTRAINT violation_review_queue_transferred_rental_charge_id_fkey
  FOREIGN KEY (transferred_rental_charge_id)
  REFERENCES public.rental_violation_charges(id)
  ON DELETE CASCADE;

-- ── 3. Make the ghost state unreachable ──────────────────────────────────────
-- The cleanup above removes today's ghosts; this stops tomorrow's. With CASCADE
-- the referential action can no longer strand a transferred row, so the pairing
-- invariant now actually holds and is worth enforcing: a transferred review must
-- name exactly one ledger row it was transferred into. Pending rows are
-- unconstrained, since both links being NULL is their normal state.
--
-- This is also what makes the 1b predicate self-documenting rather than a piece
-- of folklore: after this constraint exists, "transferred with no link" is not
-- merely unproduced, it is rejected.
ALTER TABLE public.violation_review_queue
  DROP CONSTRAINT IF EXISTS violation_review_queue_transferred_link_required;
ALTER TABLE public.violation_review_queue
  ADD CONSTRAINT violation_review_queue_transferred_link_required CHECK (
    status <> 'transferred'
    OR (transferred_deduction_id IS NOT NULL) <> (transferred_rental_charge_id IS NOT NULL)
  );

-- Supporting indexes: without them every parent delete seq-scans the queue to
-- find referencing rows, and PostgreSQL does not create them automatically for
-- the referencing side of a foreign key.
CREATE INDEX IF NOT EXISTS violation_review_queue_transferred_deduction_idx
  ON public.violation_review_queue (transferred_deduction_id)
  WHERE transferred_deduction_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS violation_review_queue_transferred_rental_charge_idx
  ON public.violation_review_queue (transferred_rental_charge_id)
  WHERE transferred_rental_charge_id IS NOT NULL;

COMMIT;
