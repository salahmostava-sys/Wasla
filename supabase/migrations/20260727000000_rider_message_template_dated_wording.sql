BEGIN;

-- Sending is on demand: an admin presses the button once the orders are entered,
-- which can be the same evening or the next day. "في حسابك اليوم" is therefore
-- only sometimes true. The new wording states the date the figures belong to, so
-- the message is unambiguous whenever it goes out.
--
-- Second fix: the original DEFAULT wrote \n inside a standard-conforming string
-- literal, which stores a literal backslash-n rather than a line break. Any row
-- created from that default rendered "\n" in the rider's message. E'' makes them
-- real newlines.
ALTER TABLE public.telegram_settings
  ALTER COLUMN rider_message_template
  SET DEFAULT E'📦 *تحديث الطلبات — يوم {DATE}*\nتم تسجيل *{DAILY_ORDERS} طلب* في حسابك.\n📈 إجمالي طلبات الشهر: *{MONTH_TOTAL} طلب*\n🎯 التارجت: *{TARGET} طلب*\n⏳ المتبقي للوصول للتارجت: *{REMAINING} طلب*';

-- Only rows still holding a known default are rewritten. A template someone
-- customised is left untouched — it belongs to whoever wrote it, even if the
-- wording now needs a manual review.
UPDATE public.telegram_settings
SET
  rider_message_template = E'📦 *تحديث الطلبات — يوم {DATE}*\nتم تسجيل *{DAILY_ORDERS} طلب* في حسابك.\n📈 إجمالي طلبات الشهر: *{MONTH_TOTAL} طلب*\n🎯 التارجت: *{TARGET} طلب*\n⏳ المتبقي للوصول للتارجت: *{REMAINING} طلب*',
  updated_at = now()
WHERE rider_message_template IN (
  -- the column default exactly as originally written, backslash-n and all
  '📦 *تحديث الطلبات ({DATE})*:\nتم تسجيل *{DAILY_ORDERS} طلب* في حسابك اليوم.\n📈 إجمالي طلبات الشهر: *{MONTH_TOTAL} طلب*\n🎯 التارجت: *{TARGET} طلب*\n⏳ المتبقي: *{REMAINING} طلب*',
  -- the same text with real line breaks, as the app default would have saved it
  E'📦 *تحديث الطلبات ({DATE})*:\nتم تسجيل *{DAILY_ORDERS} طلب* في حسابك اليوم.\n📈 إجمالي طلبات الشهر: *{MONTH_TOTAL} طلب*\n🎯 التارجت: *{TARGET} طلب*\n⏳ المتبقي: *{REMAINING} طلب*',
  -- the application constant, which spelled the last line out in full
  E'📦 *تحديث الطلبات ({DATE})*:\nتم تسجيل *{DAILY_ORDERS} طلب* في حسابك اليوم.\n📈 إجمالي طلبات الشهر: *{MONTH_TOTAL} طلب*\n🎯 التارجت: *{TARGET} طلب*\n⏳ المتبقي للوصول للتارجت: *{REMAINING} طلب*'
);

COMMIT;
