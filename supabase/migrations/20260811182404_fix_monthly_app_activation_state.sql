-- Each row is an explicit monthly override. Existing rows represented enabled apps.
ALTER TABLE public.app_monthly_activations
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;

COMMENT ON COLUMN public.app_monthly_activations.is_active IS
  'Explicit active state for this app in month_year; null row means use apps.is_active.';
