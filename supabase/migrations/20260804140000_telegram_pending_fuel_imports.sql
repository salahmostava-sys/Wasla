-- Short-lived per-chat state bridging the Telegram admin-group /import_km and
-- /import_fuel commands to the Excel document uploaded right after them. Each
-- webhook call is a stateless HTTP request, so "what did the preceding
-- command say" has to be persisted here rather than kept in memory. One row
-- per chat; a new command simply overwrites the pending row (the most recent
-- command wins), and the document handler deletes the row once consumed
-- (success or failure alike) so a stale command never applies to a later,
-- unrelated upload.
CREATE TABLE public.telegram_pending_fuel_imports (
  telegram_chat_id bigint PRIMARY KEY,
  metric text NOT NULL,
  year int NOT NULL,
  month int NOT NULL,
  day int,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  CONSTRAINT telegram_pending_fuel_imports_metric_check
    CHECK (metric IN ('km', 'fuel')),
  CONSTRAINT telegram_pending_fuel_imports_month_check
    CHECK (month BETWEEN 1 AND 12),
  CONSTRAINT telegram_pending_fuel_imports_day_check
    CHECK (day IS NULL OR day BETWEEN 1 AND 31)
);

ALTER TABLE public.telegram_pending_fuel_imports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.telegram_pending_fuel_imports FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.telegram_pending_fuel_imports TO service_role;
