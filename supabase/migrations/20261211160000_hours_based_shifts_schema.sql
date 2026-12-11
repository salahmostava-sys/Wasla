-- Hours-based shifts: a shift app can track worked hours against a monthly
-- target, and the hours_target salary scheme prices those hours.
-- Schema only; the pay routine ships separately (20261211160100).
BEGIN;

ALTER TABLE public.apps
  ADD COLUMN track_hours BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN monthly_hours_target NUMERIC(6, 2),
  ADD COLUMN default_shift_hours NUMERIC(4, 2),
  -- COALESCE: a NULL comparison must fail the check, not pass it.
  ADD CONSTRAINT apps_hours_tracking_check CHECK (COALESCE(
    (NOT track_hours AND monthly_hours_target IS NULL AND default_shift_hours IS NULL)
    OR (
      track_hours
      AND work_type = 'shift'
      AND monthly_hours_target > 0 AND monthly_hours_target <= 744
      AND (default_shift_hours IS NULL OR (default_shift_hours > 0 AND default_shift_hours <= 24))
    ),
    false
  ));

ALTER TABLE public.salary_schemes
  DROP CONSTRAINT IF EXISTS salary_schemes_scheme_type_check,
  ADD CONSTRAINT salary_schemes_scheme_type_check
    CHECK (scheme_type IN ('fixed_monthly', 'order_based', 'target_salary', 'revenue_share', 'hours_target')),
  DROP CONSTRAINT IF EXISTS salary_schemes_contract_rule_check,
  ADD CONSTRAINT salary_schemes_contract_rule_check CHECK (COALESCE(
    CASE scheme_type
      WHEN 'target_salary' THEN
        jsonb_typeof(contract_rule) = 'object'
        AND monthly_amount IS NULL
        AND target_orders > 0 AND target_bonus IS NULL
        AND CASE WHEN jsonb_typeof(contract_rule -> 'targetSalary') = 'number'
          THEN (contract_rule ->> 'targetSalary')::NUMERIC > 0 ELSE false END
        AND CASE WHEN jsonb_typeof(contract_rule -> 'extraRate') = 'number'
          THEN (contract_rule ->> 'extraRate')::NUMERIC >= 0 ELSE false END
        AND CASE contract_rule ->> 'shortfallMode'
          WHEN 'prorate' THEN
            contract_rule - ARRAY['targetSalary', 'extraRate', 'shortfallMode'] = '{}'::JSONB
          WHEN 'deduct' THEN
            contract_rule - ARRAY['targetSalary', 'extraRate', 'shortfallMode', 'shortfallRate'] = '{}'::JSONB
            AND CASE WHEN jsonb_typeof(contract_rule -> 'shortfallRate') = 'number'
              THEN (contract_rule ->> 'shortfallRate')::NUMERIC > 0 ELSE false END
          ELSE false
        END
      WHEN 'revenue_share' THEN
        jsonb_typeof(contract_rule) = 'object'
        AND monthly_amount IS NULL
        AND target_orders IS NULL AND target_bonus IS NULL
        AND contract_rule - ARRAY['platformRate', 'shareMode', 'companyShare'] = '{}'::JSONB
        AND CASE WHEN jsonb_typeof(contract_rule -> 'platformRate') = 'number'
          THEN (contract_rule ->> 'platformRate')::NUMERIC > 0 ELSE false END
        AND CASE WHEN jsonb_typeof(contract_rule -> 'companyShare') = 'number'
          THEN (contract_rule ->> 'companyShare')::NUMERIC >= 0 ELSE false END
        AND CASE contract_rule ->> 'shareMode'
          WHEN 'percentage' THEN
            CASE WHEN jsonb_typeof(contract_rule -> 'companyShare') = 'number'
              THEN (contract_rule ->> 'companyShare')::NUMERIC <= 100 ELSE false END
          WHEN 'fixed' THEN true
          ELSE false
        END
      WHEN 'hours_target' THEN
        jsonb_typeof(contract_rule) = 'object'
        AND monthly_amount IS NULL
        AND target_orders IS NULL AND target_bonus IS NULL
        AND CASE WHEN jsonb_typeof(contract_rule -> 'targetSalary') = 'number'
          THEN (contract_rule ->> 'targetSalary')::NUMERIC > 0 ELSE false END
        AND CASE WHEN jsonb_typeof(contract_rule -> 'extraRate') = 'number'
          THEN (contract_rule ->> 'extraRate')::NUMERIC >= 0 ELSE false END
        AND CASE
          WHEN contract_rule ->> 'shortfallMode' IN ('prorate', 'none') THEN
            contract_rule - ARRAY['targetSalary', 'extraRate', 'shortfallMode'] = '{}'::JSONB
          WHEN contract_rule ->> 'shortfallMode' IN ('deduct', 'hourly') THEN
            contract_rule - ARRAY['targetSalary', 'extraRate', 'shortfallMode', 'shortfallRate'] = '{}'::JSONB
            AND CASE WHEN jsonb_typeof(contract_rule -> 'shortfallRate') = 'number'
              THEN (contract_rule ->> 'shortfallRate')::NUMERIC > 0 ELSE false END
          ELSE false
        END
      ELSE contract_rule IS NULL
    END, false)
  );

COMMIT;
