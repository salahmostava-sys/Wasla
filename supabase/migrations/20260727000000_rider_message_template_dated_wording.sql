BEGIN;

-- The scheduled run reports the PREVIOUS day: order entry is manual and finishes
-- at no fixed hour, so reading the current day would regularly tell riders they
-- did zero. A template saying "في حسابك اليوم" is therefore wrong for every
-- scheduled message. The new wording states the date instead, which is correct
-- for the scheduled run and for the manual button alike.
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
