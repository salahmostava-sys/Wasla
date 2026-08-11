BEGIN;

-- Calendar-month retention: e.g. on 11 August, entries before 11 June are removed.
CREATE OR REPLACE FUNCTION public.prune_activity_logs_two_months()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  deleted_count integer;
BEGIN
  DELETE FROM public.audit_log
  WHERE created_at < now() - interval '2 months';
  GET DIAGNOSTICS deleted_count = ROW_COUNT;

  DELETE FROM public.admin_action_log
  WHERE created_at < now() - interval '2 months';

  RETURN deleted_count;
END;
$$;

REVOKE ALL ON FUNCTION public.prune_activity_logs_two_months() FROM PUBLIC, anon, authenticated;

-- Ensure pg_cron extension exists
CREATE EXTENSION IF NOT EXISTS pg_cron;

-- Remove existing schedule if present before rescheduling
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'cron' AND p.proname = 'unschedule'
  ) THEN
    PERFORM cron.unschedule(jobid)
    FROM cron.job
    WHERE jobname = 'prune-activity-logs-two-months';
  END IF;
EXCEPTION
  WHEN OTHERS THEN NULL;
END $$;

SELECT cron.schedule(
  'prune-activity-logs-two-months',
  '15 3 * * *',
  $$SELECT public.prune_activity_logs_two_months();$$
);

COMMIT;
