-- Telegram T4: canonical delivery history, verified Wasla-user actor mapping,
-- operations alert configuration/dedupe, and explicit executive access.
-- Forward-only and additive. Existing T1/T2/T3 tables remain authoritative for
-- their business workflows and are mirrored into the canonical delivery log.

BEGIN;

CREATE TABLE public.telegram_delivery_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bot_role TEXT NOT NULL CHECK (bot_role IN ('rider', 'operations', 'executive')),
  recipient_type TEXT NOT NULL CHECK (recipient_type IN ('rider', 'operations_group', 'wasla_user')),
  telegram_chat_id BIGINT,
  employee_id UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  campaign_id UUID REFERENCES public.telegram_data_campaigns(id) ON DELETE SET NULL,
  salary_slip_delivery_id UUID REFERENCES public.telegram_salary_slip_deliveries(id) ON DELETE SET NULL,
  request_id UUID REFERENCES public.telegram_rider_requests(id) ON DELETE SET NULL,
  message_category TEXT NOT NULL CHECK (char_length(message_category) BETWEEN 1 AND 80),
  delivery_source TEXT NOT NULL CHECK (char_length(delivery_source) BETWEEN 1 AND 80),
  locale TEXT NOT NULL DEFAULT 'ar' CHECK (locale IN ('ar', 'en', 'bilingual')),
  safe_preview_text TEXT NOT NULL DEFAULT '' CHECK (char_length(safe_preview_text) <= 500),
  document_type TEXT,
  telegram_message_id BIGINT,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sending', 'sent', 'failed', 'cancelled', 'skipped')),
  attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  last_error_code TEXT CHECK (last_error_code IS NULL OR last_error_code ~ '^[a-z0-9_]{1,80}$'),
  idempotency_key TEXT NOT NULL UNIQUE CHECK (char_length(idempotency_key) BETWEEN 1 AND 300),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  sent_at TIMESTAMPTZ,
  failed_at TIMESTAMPTZ
);

COMMENT ON TABLE public.telegram_delivery_log IS
  'Canonical, sanitized Telegram outbound history for every bot role. Never stores credentials, salary contents, or document bytes.';
COMMENT ON COLUMN public.telegram_delivery_log.safe_preview_text IS
  'Bounded safe preview. Salary rows contain only a document label and payroll period.';

CREATE INDEX idx_telegram_delivery_log_created ON public.telegram_delivery_log (created_at DESC, id DESC);
CREATE INDEX idx_telegram_delivery_log_filters ON public.telegram_delivery_log (bot_role, status, message_category, locale, created_at DESC);
CREATE INDEX idx_telegram_delivery_log_employee ON public.telegram_delivery_log (employee_id, created_at DESC) WHERE employee_id IS NOT NULL;
CREATE INDEX idx_telegram_delivery_log_campaign ON public.telegram_delivery_log (campaign_id) WHERE campaign_id IS NOT NULL;

CREATE TABLE public.telegram_delivery_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  delivery_id UUID NOT NULL REFERENCES public.telegram_delivery_log(id) ON DELETE CASCADE,
  attempt_no INTEGER NOT NULL CHECK (attempt_no > 0),
  status TEXT NOT NULL CHECK (status IN ('sending', 'sent', 'failed')),
  telegram_message_id BIGINT,
  error_code TEXT CHECK (error_code IS NULL OR error_code ~ '^[a-z0-9_]{1,80}$'),
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ,
  UNIQUE (delivery_id, attempt_no)
);

CREATE INDEX idx_telegram_delivery_attempts_delivery ON public.telegram_delivery_attempts (delivery_id, attempt_no DESC);

CREATE OR REPLACE FUNCTION public.begin_telegram_delivery_attempt(p_delivery_id UUID)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_delivery public.telegram_delivery_log%ROWTYPE;
  v_attempt INTEGER;
BEGIN
  SELECT * INTO v_delivery
  FROM public.telegram_delivery_log
  WHERE id = p_delivery_id
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'telegram delivery not found' USING ERRCODE = 'P0002'; END IF;
  IF v_delivery.status NOT IN ('queued', 'failed') THEN
    RAISE EXCEPTION 'telegram delivery is not sendable' USING ERRCODE = '55000';
  END IF;
  IF v_delivery.status = 'failed' AND (
    v_delivery.delivery_source NOT IN ('test', 'operations_alert', 'executive_summary', 'generic')
    OR v_delivery.message_category IN ('salary_slip', 'payroll', 'payroll_summary', 'callback')
  ) THEN
    RAISE EXCEPTION 'telegram delivery is not retryable' USING ERRCODE = '42501';
  END IF;

  v_attempt := v_delivery.attempt_count + 1;
  INSERT INTO public.telegram_delivery_attempts (delivery_id, attempt_no, status)
  VALUES (p_delivery_id, v_attempt, 'sending');

  UPDATE public.telegram_delivery_log
  SET status = 'sending', attempt_count = v_attempt, last_error_code = NULL,
      failed_at = NULL
  WHERE id = p_delivery_id;
  RETURN v_attempt;
END;
$$;

CREATE OR REPLACE FUNCTION public.settle_telegram_delivery_attempt(
  p_delivery_id UUID,
  p_attempt_no INTEGER,
  p_status TEXT,
  p_telegram_message_id BIGINT DEFAULT NULL,
  p_error_code TEXT DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF p_status NOT IN ('sent', 'failed') THEN
    RAISE EXCEPTION 'invalid Telegram attempt status' USING ERRCODE = '22023';
  END IF;
  IF p_error_code IS NOT NULL AND p_error_code !~ '^[a-z0-9_]{1,80}$' THEN
    RAISE EXCEPTION 'invalid Telegram error code' USING ERRCODE = '22023';
  END IF;

  UPDATE public.telegram_delivery_attempts
  SET status = p_status,
      telegram_message_id = CASE WHEN p_status = 'sent' THEN p_telegram_message_id ELSE NULL END,
      error_code = CASE WHEN p_status = 'failed' THEN COALESCE(p_error_code, 'unknown_error') ELSE NULL END,
      completed_at = now()
  WHERE delivery_id = p_delivery_id AND attempt_no = p_attempt_no AND status = 'sending';
  IF NOT FOUND THEN RAISE EXCEPTION 'Telegram attempt is not active' USING ERRCODE = '55000'; END IF;

  UPDATE public.telegram_delivery_log
  SET status = p_status,
      telegram_message_id = CASE WHEN p_status = 'sent' THEN p_telegram_message_id ELSE telegram_message_id END,
      last_error_code = CASE WHEN p_status = 'failed' THEN COALESCE(p_error_code, 'unknown_error') ELSE NULL END,
      sent_at = CASE WHEN p_status = 'sent' THEN now() ELSE sent_at END,
      failed_at = CASE WHEN p_status = 'failed' THEN now() ELSE NULL END
  WHERE id = p_delivery_id AND attempt_count = p_attempt_no;
  RETURN FOUND;
END;
$$;

-- One transaction owns resend supersession + the replacement claim. If the
-- insert fails, PostgreSQL rolls the supersession back, so a prior successful
-- delivery can never be accidentally unblocked by a half-finished resend.
CREATE OR REPLACE FUNCTION public.claim_telegram_salary_slip_delivery(
  p_employee_id UUID,
  p_month_year TEXT,
  p_storage_path TEXT,
  p_sent_by UUID DEFAULT NULL,
  p_resend BOOLEAN DEFAULT false
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_claim_id UUID;
BEGIN
  IF p_resend THEN
    UPDATE public.telegram_salary_slip_deliveries
    SET status = 'superseded'
    WHERE employee_id = p_employee_id AND month_year = p_month_year AND status = 'sent';
    IF NOT FOUND THEN
      RAISE EXCEPTION 'No successful salary-slip delivery exists to resend' USING ERRCODE = '55000';
    END IF;
  END IF;

  INSERT INTO public.telegram_salary_slip_deliveries (
    employee_id, month_year, storage_path, status, sent_by
  ) VALUES (
    p_employee_id, p_month_year, p_storage_path, 'pending', p_sent_by
  ) RETURNING id INTO v_claim_id;
  RETURN v_claim_id;
END;
$$;

CREATE TABLE public.telegram_actor_mappings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  telegram_user_id BIGINT NOT NULL UNIQUE CHECK (telegram_user_id > 0),
  operations_enabled BOOLEAN NOT NULL DEFAULT false,
  executive_enabled BOOLEAN NOT NULL DEFAULT false,
  executive_domains TEXT[] NOT NULL DEFAULT '{}',
  is_active BOOLEAN NOT NULL DEFAULT true,
  verified_at TIMESTAMPTZ NOT NULL,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT telegram_actor_mappings_domains_allowlist CHECK (
    executive_domains <@ ARRAY[
      'executive.workforce', 'executive.operations', 'executive.fleet',
      'executive.compliance', 'executive.requests', 'executive.summary',
      'executive.finance', 'executive.finance.payroll'
    ]::TEXT[]
    AND NOT (executive_domains && ARRAY['*', 'all', 'full_access']::TEXT[])
  ),
  CONSTRAINT telegram_actor_mappings_enabled_role CHECK (operations_enabled OR executive_enabled)
);

COMMENT ON TABLE public.telegram_actor_mappings IS
  'Verified Telegram sender identity to one active Wasla user. Group membership is never authorization.';

CREATE TABLE public.telegram_link_challenges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL UNIQUE CHECK (code_hash ~ '^[a-f0-9]{64}$'),
  requested_roles TEXT[] NOT NULL CHECK (
    requested_roles <@ ARRAY['operations', 'executive']::TEXT[]
    AND cardinality(requested_roles) > 0
  ),
  executive_domains TEXT[] NOT NULL DEFAULT '{}',
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_by UUID NOT NULL REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT telegram_link_challenges_short_lived CHECK (expires_at > created_at AND expires_at <= created_at + interval '15 minutes'),
  CONSTRAINT telegram_link_challenges_domains_allowlist CHECK (
    executive_domains <@ ARRAY[
      'executive.workforce', 'executive.operations', 'executive.fleet',
      'executive.compliance', 'executive.requests', 'executive.summary',
      'executive.finance', 'executive.finance.payroll'
    ]::TEXT[]
    AND NOT (executive_domains && ARRAY['*', 'all', 'full_access']::TEXT[])
  )
);

CREATE UNIQUE INDEX telegram_link_challenges_one_open_per_user
  ON public.telegram_link_challenges (user_id) WHERE used_at IS NULL;
CREATE INDEX idx_telegram_link_challenges_expiry ON public.telegram_link_challenges (expires_at) WHERE used_at IS NULL;

-- Consume a verification code before actor mapping. The conditional UPDATE is
-- the concurrency boundary: at most one Telegram sender can claim a valid,
-- unexpired code, even when two webhook deliveries arrive simultaneously.
CREATE OR REPLACE FUNCTION public.claim_telegram_link_challenge(
  p_code_hash TEXT,
  p_bot_role TEXT,
  p_used_at TIMESTAMPTZ
)
RETURNS TABLE (
  id UUID,
  user_id UUID,
  requested_roles TEXT[],
  executive_domains TEXT[],
  created_by UUID
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF p_bot_role NOT IN ('operations', 'executive') THEN
    RAISE EXCEPTION 'invalid Telegram bot role' USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  UPDATE public.telegram_link_challenges AS challenge
  SET used_at = p_used_at
  WHERE challenge.code_hash = p_code_hash
    AND challenge.used_at IS NULL
    AND challenge.expires_at > p_used_at
    AND challenge.requested_roles @> ARRAY[p_bot_role]::TEXT[]
  RETURNING challenge.id, challenge.user_id, challenge.requested_roles,
    challenge.executive_domains, challenge.created_by;
END;
$$;

CREATE TABLE public.telegram_operations_alert_config (
  id BOOLEAN PRIMARY KEY DEFAULT true CHECK (id),
  is_enabled BOOLEAN NOT NULL DEFAULT false,
  thresholds INTEGER[] NOT NULL DEFAULT ARRAY[60,30,15,7,0,-1],
  updated_by UUID REFERENCES auth.users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT telegram_operations_alert_thresholds CHECK (
    cardinality(thresholds) BETWEEN 1 AND 10
    AND thresholds <@ ARRAY[120,90,60,45,30,21,15,14,7,3,1,0,-1]::INTEGER[]
  )
);

INSERT INTO public.telegram_operations_alert_config (id) VALUES (true) ON CONFLICT (id) DO NOTHING;

CREATE TABLE public.telegram_alert_deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  alert_key TEXT NOT NULL UNIQUE CHECK (char_length(alert_key) BETWEEN 1 AND 300),
  alert_category TEXT NOT NULL CHECK (char_length(alert_category) BETWEEN 1 AND 80),
  subject_type TEXT NOT NULL CHECK (subject_type IN ('employee', 'vehicle', 'platform_account', 'request', 'campaign')),
  subject_id TEXT NOT NULL CHECK (char_length(subject_id) BETWEEN 1 AND 100),
  threshold_key TEXT NOT NULL CHECK (threshold_key ~ '^(expired|[0-9]{1,3})$'),
  delivery_id UUID NOT NULL REFERENCES public.telegram_delivery_log(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Browser access is intentionally absent. The server returns sanitized DTOs only.
ALTER TABLE public.telegram_delivery_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.telegram_delivery_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.telegram_actor_mappings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.telegram_link_challenges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.telegram_operations_alert_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.telegram_alert_deliveries ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.telegram_delivery_log, public.telegram_delivery_attempts,
  public.telegram_actor_mappings, public.telegram_link_challenges,
  public.telegram_operations_alert_config, public.telegram_alert_deliveries
  FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.telegram_delivery_log, public.telegram_delivery_attempts,
  public.telegram_actor_mappings, public.telegram_link_challenges,
  public.telegram_operations_alert_config, public.telegram_alert_deliveries
  TO service_role;
REVOKE ALL ON FUNCTION public.begin_telegram_delivery_attempt(UUID),
  public.settle_telegram_delivery_attempt(UUID, INTEGER, TEXT, BIGINT, TEXT),
  public.claim_telegram_salary_slip_delivery(UUID, TEXT, TEXT, UUID, BOOLEAN),
  public.claim_telegram_link_challenge(TEXT, TEXT, TIMESTAMPTZ)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.begin_telegram_delivery_attempt(UUID),
  public.settle_telegram_delivery_attempt(UUID, INTEGER, TEXT, BIGINT, TEXT),
  public.claim_telegram_salary_slip_delivery(UUID, TEXT, TEXT, UUID, BOOLEAN),
  public.claim_telegram_link_challenge(TEXT, TEXT, TIMESTAMPTZ)
  TO service_role;

-- Mirror T1-T3 delivery models into the canonical history without changing their
-- working claim/settle semantics. These triggers contain only sanitized previews.
CREATE OR REPLACE FUNCTION public.mirror_telegram_notification_delivery()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_status TEXT;
  v_delivery_id UUID;
BEGIN
  v_status := CASE NEW.status
    WHEN 'pending' THEN 'sending' WHEN 'sent' THEN 'sent' WHEN 'failed' THEN 'failed'
    WHEN 'superseded' THEN 'cancelled' WHEN 'skipped' THEN 'skipped' ELSE 'queued' END;
  INSERT INTO public.telegram_delivery_log (
    bot_role, recipient_type, telegram_chat_id, employee_id, message_category,
    delivery_source, locale, safe_preview_text, status, attempt_count,
    last_error_code, idempotency_key, created_at, sent_at, failed_at
  ) VALUES (
    'rider', 'rider', NEW.chat_id, NEW.employee_id, NEW.message_type,
    CASE WHEN NEW.message_type = 'settings_test' THEN 'test' ELSE 'rider_notification' END,
    'ar', left(regexp_replace(NEW.message_text, '[0-9]{6,12}:[A-Za-z0-9_-]{20,}', '[REDACTED_BOT_TOKEN]', 'g'), 500),
    v_status, CASE WHEN v_status = 'queued' THEN 0 ELSE 1 END,
    CASE WHEN v_status = 'failed' THEN 'delivery_failed' ELSE NULL END,
    'legacy:notification:' || NEW.id, NEW.created_at,
    CASE WHEN v_status = 'sent' THEN NEW.created_at ELSE NULL END,
    CASE WHEN v_status = 'failed' THEN now() ELSE NULL END
  )
  ON CONFLICT (idempotency_key) DO UPDATE SET
    status = EXCLUDED.status, attempt_count = GREATEST(telegram_delivery_log.attempt_count, EXCLUDED.attempt_count),
    last_error_code = EXCLUDED.last_error_code, sent_at = EXCLUDED.sent_at, failed_at = EXCLUDED.failed_at
  RETURNING id INTO v_delivery_id;

  IF v_status IN ('sending', 'sent', 'failed') THEN
    INSERT INTO public.telegram_delivery_attempts (delivery_id, attempt_no, status, completed_at, error_code)
    VALUES (v_delivery_id, 1, CASE WHEN v_status = 'sending' THEN 'sending' ELSE v_status END,
      CASE WHEN v_status IN ('sent', 'failed') THEN now() ELSE NULL END,
      CASE WHEN v_status = 'failed' THEN 'delivery_failed' ELSE NULL END)
    ON CONFLICT (delivery_id, attempt_no) DO UPDATE SET
      status = EXCLUDED.status, completed_at = EXCLUDED.completed_at, error_code = EXCLUDED.error_code;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER mirror_telegram_notification_delivery_trigger
AFTER INSERT OR UPDATE OF status ON public.telegram_notification_logs
FOR EACH ROW EXECUTE FUNCTION public.mirror_telegram_notification_delivery();

CREATE OR REPLACE FUNCTION public.mirror_telegram_campaign_delivery()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_status TEXT;
  v_chat BIGINT;
  v_title TEXT;
  v_delivery_id UUID;
BEGIN
  SELECT telegram_chat_id INTO v_chat FROM public.employees WHERE id = NEW.employee_id;
  SELECT title INTO v_title FROM public.telegram_data_campaigns WHERE id = NEW.campaign_id;
  v_status := CASE NEW.delivery_status WHEN 'pending' THEN 'queued' WHEN 'sending' THEN 'sending'
    WHEN 'sent' THEN 'sent' WHEN 'failed' THEN 'failed' WHEN 'skipped' THEN 'skipped' ELSE 'queued' END;
  INSERT INTO public.telegram_delivery_log (
    bot_role, recipient_type, telegram_chat_id, employee_id, campaign_id,
    message_category, delivery_source, locale, safe_preview_text, status,
    attempt_count, last_error_code, idempotency_key, created_at, sent_at, failed_at
  ) VALUES (
    'rider', 'rider', v_chat, NEW.employee_id, NEW.campaign_id,
    'data_update_campaign', 'campaign', 'ar', left(COALESCE(v_title, 'Data update campaign'), 500),
    v_status, CASE WHEN v_status IN ('sending','sent','failed') THEN 1 ELSE 0 END,
    CASE WHEN v_status = 'failed' THEN 'campaign_delivery_failed' ELSE NULL END,
    'legacy:campaign-recipient:' || NEW.id, NEW.created_at, NEW.delivered_at,
    CASE WHEN v_status = 'failed' THEN now() ELSE NULL END
  ) ON CONFLICT (idempotency_key) DO UPDATE SET
    telegram_chat_id = EXCLUDED.telegram_chat_id, status = EXCLUDED.status,
    attempt_count = GREATEST(telegram_delivery_log.attempt_count, EXCLUDED.attempt_count),
    last_error_code = EXCLUDED.last_error_code, sent_at = EXCLUDED.sent_at, failed_at = EXCLUDED.failed_at
  RETURNING id INTO v_delivery_id;
  IF v_status IN ('sending','sent','failed') THEN
    INSERT INTO public.telegram_delivery_attempts (delivery_id, attempt_no, status, completed_at, error_code)
    VALUES (v_delivery_id, 1, v_status, CASE WHEN v_status IN ('sent','failed') THEN now() ELSE NULL END,
      CASE WHEN v_status = 'failed' THEN 'campaign_delivery_failed' ELSE NULL END)
    ON CONFLICT (delivery_id, attempt_no) DO UPDATE SET status = EXCLUDED.status,
      completed_at = EXCLUDED.completed_at, error_code = EXCLUDED.error_code;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER mirror_telegram_campaign_delivery_trigger
AFTER INSERT OR UPDATE OF delivery_status ON public.telegram_campaign_recipients
FOR EACH ROW EXECUTE FUNCTION public.mirror_telegram_campaign_delivery();

CREATE OR REPLACE FUNCTION public.mirror_telegram_salary_delivery()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_status TEXT;
  v_chat BIGINT;
  v_delivery_id UUID;
BEGIN
  SELECT telegram_chat_id INTO v_chat FROM public.employees WHERE id = NEW.employee_id;
  v_status := CASE NEW.status WHEN 'pending' THEN 'sending' WHEN 'sent' THEN 'sent'
    WHEN 'failed' THEN 'failed' WHEN 'superseded' THEN 'cancelled' ELSE 'queued' END;
  INSERT INTO public.telegram_delivery_log (
    bot_role, recipient_type, telegram_chat_id, employee_id, salary_slip_delivery_id,
    message_category, delivery_source, locale, safe_preview_text, document_type,
    telegram_message_id, status, attempt_count, last_error_code, idempotency_key,
    created_at, sent_at, failed_at, metadata
  ) VALUES (
    'rider', 'rider', v_chat, NEW.employee_id, NEW.id,
    'salary_slip', 'salary_slip', 'ar', 'Salary slip — ' || NEW.month_year, 'salary_slip',
    NEW.telegram_message_id, v_status, CASE WHEN v_status IN ('sending','sent','failed') THEN 1 ELSE 0 END,
    CASE WHEN v_status = 'failed' THEN COALESCE(NEW.error_code, 'salary_slip_failed') ELSE NULL END,
    'legacy:salary-slip:' || NEW.id, NEW.created_at, NEW.sent_at,
    CASE WHEN v_status = 'failed' THEN now() ELSE NULL END, jsonb_build_object('period', NEW.month_year)
  ) ON CONFLICT (idempotency_key) DO UPDATE SET
    telegram_chat_id = EXCLUDED.telegram_chat_id, telegram_message_id = EXCLUDED.telegram_message_id,
    status = EXCLUDED.status, attempt_count = GREATEST(telegram_delivery_log.attempt_count, EXCLUDED.attempt_count),
    last_error_code = EXCLUDED.last_error_code, sent_at = EXCLUDED.sent_at, failed_at = EXCLUDED.failed_at
  RETURNING id INTO v_delivery_id;
  IF v_status IN ('sending','sent','failed') THEN
    INSERT INTO public.telegram_delivery_attempts (delivery_id, attempt_no, status, telegram_message_id, completed_at, error_code)
    VALUES (v_delivery_id, 1, v_status, NEW.telegram_message_id,
      CASE WHEN v_status IN ('sent','failed') THEN now() ELSE NULL END,
      CASE WHEN v_status = 'failed' THEN COALESCE(NEW.error_code, 'salary_slip_failed') ELSE NULL END)
    ON CONFLICT (delivery_id, attempt_no) DO UPDATE SET status = EXCLUDED.status,
      telegram_message_id = EXCLUDED.telegram_message_id, completed_at = EXCLUDED.completed_at,
      error_code = EXCLUDED.error_code;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER mirror_telegram_salary_delivery_trigger
AFTER INSERT OR UPDATE OF status ON public.telegram_salary_slip_deliveries
FOR EACH ROW EXECUTE FUNCTION public.mirror_telegram_salary_delivery();

COMMIT;
