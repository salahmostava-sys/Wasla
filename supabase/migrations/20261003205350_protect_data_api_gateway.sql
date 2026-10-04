-- Stage the guard without changing current callers. The first deployed gateway
-- registers its server-derived key. Activation is a separate operator action,
-- so a preview deployment cannot close the production frontend's direct access.
BEGIN;

-- Atomically reserve five admissions against the same 600/minute counter used
-- by one-at-a-time callers. Warm runtimes can then admit without another RPC;
-- reserving before use keeps the aggregate quota correct across instances.
CREATE FUNCTION public.reserve_api_ingress_permits(p_subject text)
RETURNS TABLE (allowed boolean, permits integer, reset_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  started_at timestamptz := to_timestamp(floor(extract(epoch FROM now()) / 60) * 60);
  used integer;
BEGIN
  IF p_subject IS NULL OR p_subject !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Invalid ingress subject';
  END IF;
  INSERT INTO public.edge_rate_limits AS counters(key, window_start, request_count, updated_at)
  VALUES ('api_ingress_' || p_subject, started_at, 5, now())
  ON CONFLICT (key) DO UPDATE SET
    -- A delayed transaction must not reset a counter already in a newer window.
    window_start = GREATEST(counters.window_start, EXCLUDED.window_start),
    request_count = CASE WHEN counters.window_start >= EXCLUDED.window_start THEN counters.request_count + 5 ELSE 5 END,
    updated_at = GREATEST(counters.updated_at, EXCLUDED.updated_at)
  RETURNING counters.request_count, counters.window_start INTO used, started_at;
  RETURN QUERY SELECT used <= 600, CASE WHEN used <= 600 THEN 5 ELSE 0 END, started_at + interval '60 seconds';
END;
$$;
REVOKE ALL ON FUNCTION public.reserve_api_ingress_permits(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_api_ingress_permits(text) TO service_role;
CREATE SCHEMA IF NOT EXISTS private;

CREATE TABLE private.wasla_data_gateway (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  key_hash text NOT NULL CHECK (key_hash ~ '^[0-9a-f]{64}$'),
  enabled boolean NOT NULL DEFAULT false
);
ALTER TABLE private.wasla_data_gateway ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.wasla_data_gateway FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.register_wasla_data_gateway(p_key_hash text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF p_key_hash IS NULL OR p_key_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Invalid gateway key hash';
  END IF;
  INSERT INTO private.wasla_data_gateway(singleton, key_hash) VALUES (true, p_key_hash)
  ON CONFLICT (singleton) DO NOTHING;
  IF NOT EXISTS (SELECT 1 FROM private.wasla_data_gateway WHERE key_hash = p_key_hash) THEN
    RAISE EXCEPTION 'Gateway key rotation requires an operator migration';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.register_wasla_data_gateway(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.register_wasla_data_gateway(text) TO service_role;

CREATE FUNCTION public.set_wasla_data_gateway_enabled(p_enabled boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF p_enabled IS NULL THEN RAISE EXCEPTION 'Gateway state is required'; END IF;
  UPDATE private.wasla_data_gateway SET enabled = p_enabled WHERE singleton;
  IF NOT FOUND THEN RAISE EXCEPTION 'Register the gateway before activation'; END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.set_wasla_data_gateway_enabled(boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_wasla_data_gateway_enabled(boolean) TO service_role;

CREATE FUNCTION public.check_wasla_data_gateway()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  expected_hash text;
  supplied_key text;
BEGIN
  -- The service role is checked from the verified JWT, never from a client header.
  IF (auth.jwt() ->> 'role') = 'service_role' THEN RETURN; END IF;
  SELECT key_hash INTO expected_hash FROM private.wasla_data_gateway WHERE singleton AND enabled;
  IF expected_hash IS NULL THEN RETURN; END IF;
  supplied_key := COALESCE(NULLIF(current_setting('request.headers', true), ''), '{}')::jsonb ->> 'x-wasla-data-gateway';
  IF supplied_key IS NULL OR length(supplied_key) <> 64 OR
     encode(extensions.digest(supplied_key, 'sha256'), 'hex') <> expected_hash THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Data API access requires the application gateway';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.check_wasla_data_gateway() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_wasla_data_gateway() TO anon, authenticated, service_role;

-- Ingress keys follow IPs, unlike the existing per-user keys. Expire idle ingress
-- entries so normal IP churn does not retain counters indefinitely.
CREATE INDEX wasla_ingress_expiry_idx ON public.edge_rate_limits(updated_at)
WHERE left(key, 12) = 'api_ingress_';
CREATE FUNCTION private.prune_wasla_ingress_limits()
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  DELETE FROM public.edge_rate_limits
  WHERE updated_at < now() - interval '10 minutes' AND key IN (
    SELECT key FROM public.edge_rate_limits
    WHERE left(key, 12) = 'api_ingress_' AND updated_at < now() - interval '10 minutes'
    ORDER BY updated_at LIMIT 10000
  );
$$;
REVOKE ALL ON FUNCTION private.prune_wasla_ingress_limits() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.prune_wasla_ingress_limits() TO service_role;
CREATE EXTENSION IF NOT EXISTS pg_cron;
SELECT cron.schedule('wasla-prune-ingress-limits', '* * * * *', 'SELECT private.prune_wasla_ingress_limits();');

-- Never overwrite another existing pre-request security hook silently.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_db_role_setting s
    JOIN pg_catalog.pg_roles r ON r.oid = s.setrole,
    LATERAL unnest(s.setconfig) AS setting
    WHERE r.rolname = 'authenticator' AND setting LIKE 'pgrst.db_pre_request=%'
      AND setting NOT IN ('pgrst.db_pre_request=', 'pgrst.db_pre_request=public.check_wasla_data_gateway')
  ) THEN RAISE EXCEPTION 'An existing Data API pre-request hook must be composed explicitly'; END IF;
END;
$$;
ALTER ROLE authenticator SET pgrst.db_pre_request = 'public.check_wasla_data_gateway';
NOTIFY pgrst, 'reload config';
COMMIT;
