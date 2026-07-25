-- High-volume attendance and order imports can emit thousands of row events.
-- The dashboard now refreshes these aggregates every five minutes and is
-- invalidated immediately by same-session writes, so publishing every row is
-- unnecessary egress.

DO $$
DECLARE
  v_table text;
BEGIN
  FOREACH v_table IN ARRAY ARRAY['attendance', 'daily_orders']
  LOOP
    IF EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = v_table
    ) THEN
      EXECUTE format(
        'ALTER PUBLICATION supabase_realtime DROP TABLE public.%I',
        v_table
      );
    END IF;
  END LOOP;
END;
$$;
