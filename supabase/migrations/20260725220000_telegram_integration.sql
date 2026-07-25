-- Migration: Telegram Integration for Wasla
-- Date: 2026-07-25

-- 1. Add Telegram columns to employees table
ALTER TABLE public.employees
ADD COLUMN IF NOT EXISTS telegram_chat_id BIGINT,
ADD COLUMN IF NOT EXISTS telegram_username TEXT,
ADD COLUMN IF NOT EXISTS telegram_notifications_enabled BOOLEAN DEFAULT true;

CREATE INDEX IF NOT EXISTS idx_employees_telegram_chat_id ON public.employees(telegram_chat_id);

-- 2. Create telegram_settings table for customizable templates and configuration
CREATE TABLE IF NOT EXISTS public.telegram_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bot_token TEXT DEFAULT '',
  admin_group_id BIGINT DEFAULT NULL,
  rider_message_template TEXT DEFAULT '📦 *تحديث الطلبات ({DATE})*:\nتم تسجيل *{DAILY_ORDERS} طلب* في حسابك اليوم.\n📈 إجمالي طلبات الشهر: *{MONTH_TOTAL} طلب*\n🎯 التارجت: *{TARGET} طلب*\n⏳ المتبقي: *{REMAINING} طلب*',
  enabled BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- RLS for telegram_settings
ALTER TABLE public.telegram_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow authenticated users to read telegram_settings"
  ON public.telegram_settings
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Allow authenticated users to update telegram_settings"
  ON public.telegram_settings
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- 3. Create telegram_notification_logs table
CREATE TABLE IF NOT EXISTS public.telegram_notification_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  chat_id BIGINT NOT NULL,
  message_type TEXT NOT NULL DEFAULT 'daily_orders',
  message_text TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'sent',
  error_message TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_telegram_notification_logs_emp ON public.telegram_notification_logs(employee_id);

ALTER TABLE public.telegram_notification_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow authenticated users to read telegram_notification_logs"
  ON public.telegram_notification_logs
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Allow authenticated users to insert telegram_notification_logs"
  ON public.telegram_notification_logs
  FOR INSERT
  TO authenticated
  WITH CHECK (true);
