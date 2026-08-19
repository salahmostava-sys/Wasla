-- T3: Data-update campaigns.
--
-- A campaign is a targeting/tracking layer over the existing rider-request
-- pipeline, not a second approval engine. Admin picks which safe fields/
-- documents to ask riders to refresh and who to ask; each rider's response
-- is an ordinary telegram_rider_requests row (added in the next migration)
-- tagged with campaign_id, resolved through the same
-- resolve_telegram_rider_request RPC every other rider request already uses.
--
-- Everything here is additive. No applied migration is touched.

BEGIN;

CREATE TABLE public.telegram_data_campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),
  -- What the campaign asks for. Both are server-side allowlists, never
  -- free-typed field/document names — the CHECK below is the fail-closed
  -- backstop even if a future caller forgets to validate.
  requested_fields TEXT[] NOT NULL DEFAULT '{}',
  requested_documents TEXT[] NOT NULL DEFAULT '{}',
  target_mode TEXT NOT NULL CHECK (target_mode IN ('all', 'selected')),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'sending', 'completed', 'cancelled')),
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  CONSTRAINT telegram_data_campaigns_fields_allowlist CHECK (
    requested_fields <@ ARRAY['name', 'phone', 'language', 'iban']::TEXT[]
  ),
  CONSTRAINT telegram_data_campaigns_documents_allowlist CHECK (
    requested_documents <@ ARRAY['id', 'iqama', 'license', 'personal']::TEXT[]
  ),
  CONSTRAINT telegram_data_campaigns_asks_for_something CHECK (
    COALESCE(array_length(requested_fields, 1), 0) > 0
    OR COALESCE(array_length(requested_documents, 1), 0) > 0
  )
);

COMMENT ON TABLE public.telegram_data_campaigns IS
  'One "update your data" campaign: which safe fields/documents were requested, of whom, and its lifecycle.';

CREATE TABLE public.telegram_campaign_recipients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES public.telegram_data_campaigns(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  -- 'sending' is the atomic claim state: a recipient moves pending -> sending
  -- (via an UPDATE ... WHERE delivery_status = 'pending', which only one of two
  -- concurrent campaign_send calls can win) before the Telegram API is ever
  -- called, then settles to sent/failed. See sendCampaignToRecipient in
  -- telegramCampaigns.js.
  delivery_status TEXT NOT NULL DEFAULT 'pending' CHECK (
    delivery_status IN ('pending', 'sending', 'sent', 'failed', 'skipped')
  ),
  skip_reason TEXT,
  error_message TEXT,
  delivered_at TIMESTAMPTZ,
  -- Stamped by the app when the rider's first campaign-tagged request for this
  -- campaign lands. Nullable: most delivered recipients never respond.
  responded_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (campaign_id, employee_id)
);

COMMENT ON TABLE public.telegram_campaign_recipients IS
  'Per-rider delivery and response tracking for one data-update campaign.';

CREATE INDEX idx_telegram_campaign_recipients_campaign ON public.telegram_campaign_recipients (campaign_id);
CREATE INDEX idx_telegram_campaign_recipients_employee ON public.telegram_campaign_recipients (employee_id);

-- Same protection model as telegram_rider_requests: RLS enabled, then locked
-- to service_role only. All access is mediated by server/lib/domains/telegram.js,
-- which enforces the settings.can_edit/can_view permission per action.
ALTER TABLE public.telegram_data_campaigns ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.telegram_data_campaigns FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.telegram_data_campaigns TO service_role;

ALTER TABLE public.telegram_campaign_recipients ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.telegram_campaign_recipients FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.telegram_campaign_recipients TO service_role;

COMMIT;
