BEGIN;

-- Violations on a rented vehicle that are billed to the lessor instead of a rider.
--
-- These cannot live in external_deductions: that table is a payroll deduction keyed
-- to employee_id, and there is nobody to deduct from. A rental company is owed
-- money by us monthly, so an unpaid ticket on their bike is netted off that rent —
-- a different ledger with its own settlement state, not a fine on a person.
--
-- Deliberately denormalised (lessor_name as text, the report fields copied): the
-- charge is evidence of what the traffic report said at the time, and must not
-- change if the vehicle is later re-registered to a different lessor or deleted.
CREATE TABLE public.rental_violation_charges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  violation_number text,
  incident_date date NOT NULL,
  violation_time text,
  violation_city text,
  amount numeric(10,2) NOT NULL CHECK (amount > 0),
  violation_description text,
  violation_plate_number text,
  violation_vehicle_brand text,
  note text,
  -- Empty is rejected rather than stored: a charge nobody can be billed for is a
  -- silent write-off, and the review screen already refuses to route one.
  lessor_name text NOT NULL CHECK (btrim(lessor_name) <> ''),
  -- Which bike it was, when it can still be identified. SET NULL because the
  -- charge outlives the fleet row.
  vehicle_id uuid REFERENCES public.vehicles(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'due' CHECK (status IN ('due', 'invoiced', 'settled')),
  settled_at timestamptz,
  source_review_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  -- Same guard as the review queue: re-importing the same report cannot bill the
  -- lessor twice for one ticket.
  UNIQUE (violation_number)
);

COMMENT ON TABLE public.rental_violation_charges IS
  'Traffic violations on rented vehicles, billed to the lessor rather than deducted from a rider.';
COMMENT ON COLUMN public.rental_violation_charges.lessor_name IS
  'Lessor as recorded on the vehicle when the charge was routed. Copied, not joined, so it survives fleet changes.';

CREATE INDEX rental_violation_charges_lessor_status_idx
  ON public.rental_violation_charges (lessor_name, status, incident_date DESC);

ALTER TABLE public.rental_violation_charges ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.rental_violation_charges FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.rental_violation_charges TO authenticated, service_role;

CREATE POLICY rental_violation_charges_select ON public.rental_violation_charges
  FOR SELECT TO authenticated
  USING (public.is_internal_user() AND public.has_permission('violation_resolver', 'view'));

CREATE POLICY rental_violation_charges_insert ON public.rental_violation_charges
  FOR INSERT TO authenticated
  WITH CHECK (public.is_internal_user() AND public.has_permission('violation_resolver', 'write'));

CREATE POLICY rental_violation_charges_update ON public.rental_violation_charges
  FOR UPDATE TO authenticated
  USING (public.is_internal_user() AND public.has_permission('violation_resolver', 'write'))
  WITH CHECK (public.is_internal_user() AND public.has_permission('violation_resolver', 'write'));

CREATE POLICY rental_violation_charges_delete ON public.rental_violation_charges
  FOR DELETE TO authenticated
  USING (
    public.is_internal_user()
    AND (
      public.has_permission('violation_resolver', 'delete')
      OR public.has_permission('violation_resolver', 'write')
    )
  );

CREATE TRIGGER audit_rental_violation_charges
  AFTER INSERT OR UPDATE OR DELETE ON public.rental_violation_charges
  FOR EACH ROW EXECUTE FUNCTION public.log_audit_event();

-- ── Routing a queued review to the lessor ────────────────────────────────────

ALTER TABLE public.violation_review_queue
  ADD COLUMN IF NOT EXISTS charged_lessor_name text,
  ADD COLUMN IF NOT EXISTS transferred_rental_charge_id uuid
    REFERENCES public.rental_violation_charges(id) ON DELETE SET NULL;

COMMENT ON COLUMN public.violation_review_queue.charged_lessor_name IS
  'Set instead of assigned_employee_id when the ticket is billed to the vehicle''s lessor.';

-- A ticket is charged to exactly one party. Without this, a row carrying both
-- would transfer twice — a payroll deduction and a lessor charge for one fine.
ALTER TABLE public.violation_review_queue
  DROP CONSTRAINT IF EXISTS violation_review_queue_single_charged_party;
ALTER TABLE public.violation_review_queue
  ADD CONSTRAINT violation_review_queue_single_charged_party
  CHECK (assigned_employee_id IS NULL OR charged_lessor_name IS NULL);

CREATE OR REPLACE FUNCTION public.transfer_assigned_violation_reviews(p_review_ids uuid[])
RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, public AS $$
DECLARE
  review_row public.violation_review_queue%ROWTYPE;
  deduction_id uuid;
  charge_id uuid;
  transferred_count integer := 0;
BEGIN
  FOR review_row IN SELECT * FROM public.violation_review_queue
    WHERE id = ANY(p_review_ids) AND status = 'pending'
      AND (assigned_employee_id IS NOT NULL OR btrim(coalesce(charged_lessor_name, '')) <> '')
    FOR UPDATE
  LOOP
    IF review_row.assigned_employee_id IS NOT NULL THEN
      INSERT INTO public.external_deductions (
        employee_id, amount, type, apply_month, incident_date, approval_status, payment_status, note, payroll_note,
        violation_number, violation_time, violation_city, violation_description, violation_plate_number, violation_vehicle_brand
      ) VALUES (
        review_row.assigned_employee_id, review_row.amount, 'fine', to_char(review_row.incident_date, 'YYYY-MM'),
        review_row.incident_date, 'approved', 'unpaid', review_row.note, review_row.note, review_row.violation_number,
        review_row.violation_time, review_row.violation_city, review_row.violation_description,
        review_row.violation_plate_number, review_row.violation_vehicle_brand
      ) RETURNING id INTO deduction_id;

      UPDATE public.violation_review_queue
      SET status = 'transferred', transferred_deduction_id = deduction_id, updated_at = now()
      WHERE id = review_row.id;
    ELSE
      INSERT INTO public.rental_violation_charges (
        violation_number, incident_date, violation_time, violation_city, amount, violation_description,
        violation_plate_number, violation_vehicle_brand, note, lessor_name, vehicle_id, status, source_review_id
      ) VALUES (
        review_row.violation_number, review_row.incident_date, review_row.violation_time, review_row.violation_city,
        review_row.amount, review_row.violation_description, review_row.violation_plate_number,
        review_row.violation_vehicle_brand, review_row.note, btrim(review_row.charged_lessor_name),
        -- Resolved here rather than trusted from the client, and left NULL when the
        -- plate matches no single rented bike.
        (SELECT v.id FROM public.vehicles v
          WHERE v.status = 'rental'
            AND replace(upper(coalesce(v.plate_number, '')), ' ', '')
                = replace(upper(coalesce(review_row.violation_plate_number, '')), ' ', '')
          LIMIT 1),
        'due', review_row.id
      ) RETURNING id INTO charge_id;

      UPDATE public.violation_review_queue
      SET status = 'transferred', transferred_rental_charge_id = charge_id, updated_at = now()
      WHERE id = review_row.id;
    END IF;

    transferred_count := transferred_count + 1;
  END LOOP;
  RETURN transferred_count;
END; $$;

REVOKE ALL ON FUNCTION public.transfer_assigned_violation_reviews(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.transfer_assigned_violation_reviews(uuid[]) TO authenticated, service_role;

COMMIT;
