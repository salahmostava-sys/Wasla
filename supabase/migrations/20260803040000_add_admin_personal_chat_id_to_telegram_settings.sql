-- Add admin_personal_chat_id column to telegram_settings table if it doesn't exist
ALTER TABLE public.telegram_settings 
ADD COLUMN IF NOT EXISTS admin_personal_chat_id BIGINT DEFAULT NULL;
