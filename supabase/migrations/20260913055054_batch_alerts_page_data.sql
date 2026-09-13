-- Return the alert page's read model in one network round trip. The function is
-- deliberately SECURITY INVOKER so every underlying table keeps enforcing the
-- caller's existing RLS policies.
CREATE OR REPLACE FUNCTION public.alerts_page_data_rpc(
  p_expiry_horizon date
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'employees', COALESCE((
      SELECT jsonb_agg(to_jsonb(employee_rows))
      FROM (
        SELECT
          e.id,
          e.name,
          e.commercial_record,
          e.residency_expiry,
          e.probation_end_date,
          e.health_insurance_expiry,
          e.license_expiry,
          e.sponsorship_status,
          e.status
        FROM public.employees AS e
        WHERE e.status = 'active'
          AND (
            e.residency_expiry <= p_expiry_horizon
            OR e.probation_end_date <= p_expiry_horizon
            OR e.health_insurance_expiry <= p_expiry_horizon
            OR e.license_expiry <= p_expiry_horizon
          )
      ) AS employee_rows
    ), '[]'::jsonb),
    'vehicles', COALESCE((
      SELECT jsonb_agg(to_jsonb(vehicle_rows))
      FROM (
        SELECT v.id, v.plate_number, v.insurance_expiry, v.authorization_expiry
        FROM public.vehicles AS v
        WHERE v.status IN ('active', 'maintenance', 'rental')
          AND (
            v.insurance_expiry <= p_expiry_horizon
            OR v.authorization_expiry <= p_expiry_horizon
          )
      ) AS vehicle_rows
    ), '[]'::jsonb),
    'platform_accounts', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', pa.id,
          'account_username', pa.account_username,
          'iqama_expiry_date', pa.iqama_expiry_date,
          'app_id', pa.app_id,
          'apps', CASE
            WHEN a.id IS NULL THEN NULL
            ELSE jsonb_build_object('name', a.name)
          END
        )
      )
      FROM public.platform_accounts AS pa
      LEFT JOIN public.apps AS a ON a.id = pa.app_id
      WHERE pa.status = 'active'
        AND pa.iqama_expiry_date IS NOT NULL
        AND pa.iqama_expiry_date <= p_expiry_horizon
    ), '[]'::jsonb),
    'alerts', COALESCE((
      SELECT jsonb_agg(to_jsonb(alert_rows) ORDER BY alert_rows.created_at DESC)
      FROM (
        SELECT
          al.id,
          al.type,
          al.due_date,
          al.is_resolved,
          al.message,
          al.details,
          al.entity_id,
          al.entity_type,
          al.source_key,
          al.status,
          al.assigned_to,
          al.estimated_cost,
          al.resolution_note,
          al.snoozed_until,
          CASE
            WHEN p.id IS NULL THEN NULL
            ELSE jsonb_build_object('name', p.name, 'email', p.email)
          END AS assigned_profile,
          al.created_at
        FROM public.alerts AS al
        LEFT JOIN public.profiles AS p ON p.id = al.assigned_to
        ORDER BY al.created_at DESC
        LIMIT 500
      ) AS alert_rows
    ), '[]'::jsonb),
    'commercial_records', COALESCE((
      SELECT jsonb_agg(to_jsonb(commercial_record_rows))
      FROM (
        SELECT cr.name, cr.residency_renewal_monthly_cost, cr.residency_renewal_cost_period
        FROM public.commercial_records AS cr
      ) AS commercial_record_rows
    ), '[]'::jsonb),
    'rental_vehicles', COALESCE((
      SELECT jsonb_agg(to_jsonb(rental_vehicle_rows))
      FROM (
        SELECT v.id, v.plate_number, v.rental_start_date, v.rental_monthly_amount, v.status
        FROM public.vehicles AS v
        WHERE v.status = 'rental'
          AND v.rental_start_date IS NOT NULL
      ) AS rental_vehicle_rows
    ), '[]'::jsonb)
  );
$$;

REVOKE ALL ON FUNCTION public.alerts_page_data_rpc(date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.alerts_page_data_rpc(date) TO authenticated, service_role;

COMMENT ON FUNCTION public.alerts_page_data_rpc(date) IS
  'Returns all alert-page source rows in one RLS-respecting request.';
