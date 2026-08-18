/**
 * Every string the Rider Bot says, in Arabic and English.
 *
 * ── Why this is a separate file from i18n.js ─────────────────────────────────
 *
 * i18n.js owns the MECHANISM — lookup, fallback, interpolation, group rendering — and
 * the handful of cross-role strings the foundation itself needs. This file is rider
 * FEATURE copy, which is a different thing to review: a reviewer checking that the
 * Arabic and English of an attendance summary say the same thing does not need the
 * lookup logic in front of them, and vice versa. They merge into one runtime catalog in
 * i18n.js, so there is still exactly one `telegramT` and one lookup path.
 *
 * ── Plain text, no Markdown ─────────────────────────────────────────────────
 *
 * Not one entry here contains `*`, `_` or backticks, and that is deliberate rather than
 * a style preference. Rider replies go out through `sendTelegramMessage`, which sets no
 * `parse_mode` — so Telegram renders the text verbatim. The copy this replaces DID
 * carry `*bold*` markers, which meant riders were reading literal asterisks.
 *
 * Keeping parse_mode off is also the strongest available answer to markup injection:
 * these messages interpolate rider- and operator-controlled values (employee name,
 * violation notes, vehicle data, platform names), and with no parse mode there is no
 * markup for those values to break out of. Turning Markdown on later would mean
 * escaping every interpolated value at every site — so it is off, on purpose.
 *
 * ── Digits and dates ────────────────────────────────────────────────────────
 *
 * Numbers stay Latin (`toLocaleString('en-US')`) and dates stay DD-MM-YYYY in BOTH
 * locales, because that is what this repository already does everywhere — payslips,
 * exports, the web UI. Arabic-Indic digits in the bot alone would make a rider's
 * Telegram figures look unlike the same figures anywhere else in Wasla. Localizing the
 * digits is a product decision for the whole app, not something for the bot to do
 * unilaterally.
 */

/**
 * Rider copy: flat dotted keys → { ar, en }.
 *
 * `{placeholder}` interpolation is i18n.js's, and an unknown placeholder survives
 * verbatim rather than becoming "undefined" — which for a rider reading a figure is the
 * difference between a visible bug and a plausible wrong number.
 */
export const TELEGRAM_RIDER_MESSAGES = Object.freeze({
  // ── Menu labels ────────────────────────────────────────────────────────────
  //
  // These are matched back to actions by riderMenu.js, so every one must be unique
  // across BOTH locales — a collision throws at module load rather than routing a tap
  // to the wrong handler.
  'rider.menu.check_in': { ar: '🟢 تسجيل حضور', en: '🟢 Check In' },
  'rider.menu.check_out': { ar: '🔴 تسجيل انصراف', en: '🔴 Check Out' },
  'rider.menu.orders_latest': { ar: '📦 طلباتي', en: '📦 My Orders' },
  'rider.menu.orders_month': { ar: '📈 طلبات الشهر', en: '📈 Monthly Orders' },
  'rider.menu.orders_target': { ar: '🎯 التارجت والمتبقي', en: '🎯 Target & Remaining' },
  'rider.menu.orders_date': { ar: '📅 طلبات تاريخ محدد', en: '📅 Orders by Date' },
  'rider.menu.attendance': { ar: '🕒 الحضور', en: '🕒 Attendance' },
  'rider.menu.attendance_fix': { ar: '✍️ تصحيح الحضور', en: '✍️ Attendance Correction' },
  'rider.menu.vehicle': { ar: '🚗 المركبة والصيانة', en: '🚗 Vehicle & Maintenance' },
  'rider.menu.fault': { ar: '📷 بلاغ عطل', en: '📷 Report a Fault' },
  'rider.menu.documents': { ar: '📄 مستنداتي', en: '📄 My Documents' },
  'rider.menu.violations': { ar: '⚠️ مخالفاتي', en: '⚠️ My Violations' },
  'rider.menu.performance': { ar: '📊 أدائي', en: '📊 Performance' },
  'rider.menu.review': { ar: '📋 تقييمي', en: '📋 Performance Review' },
  'rider.menu.ranking': { ar: '🏆 ترتيبي', en: '🏆 Ranking' },
  'rider.menu.iban': { ar: '🏦 تحديث الآيبان', en: '🏦 Update IBAN' },

  // ── Command descriptions ───────────────────────────────────────────────────
  //
  // Telegram shows these in the command menu. The command NAMES stay ASCII in every
  // locale; only these descriptions are translated.
  'rider.command.start': { ar: 'بدء استخدام قائمة المندوب', en: 'Start the rider menu' },
  'rider.command.menu': { ar: 'عرض قائمة الخدمات', en: 'Show the services menu' },
  'rider.command.checkin': { ar: 'تسجيل حضور اليوم مع صورة', en: 'Check in for today with a photo' },
  'rider.command.checkout': { ar: 'تسجيل انصراف اليوم', en: 'Check out for today' },
  'rider.command.orders': { ar: 'طلبات آخر يوم أو تاريخ YYYY-MM-DD', en: 'Orders for the latest day, or YYYY-MM-DD' },
  'rider.command.month': { ar: 'إجمالي طلبات الشهر', en: 'Total orders this month' },
  'rider.command.target': { ar: 'التارجت والمتبقي لهذا الشهر', en: 'Target and remaining for this month' },
  'rider.command.attendance': { ar: 'حضور اليوم وملخص الشهر', en: 'Today attendance and the monthly summary' },
  'rider.command.attendance_fix': { ar: 'طلب تصحيح حضور YYYY-MM-DD السبب', en: 'Request an attendance correction: YYYY-MM-DD reason' },
  'rider.command.vehicle': { ar: 'المركبة المسندة وآخر صيانة', en: 'Assigned vehicle and last maintenance' },
  'rider.command.fault': { ar: 'إرسال بلاغ عطل بصورة', en: 'Report a vehicle fault with a photo' },
  'rider.command.documents': { ar: 'حالة المستندات ومواعيد الانتهاء', en: 'Document status and expiry dates' },
  'rider.command.violations': { ar: 'المخالفات المسجلة والإقرار بالاطلاع', en: 'Recorded violations and acknowledgement' },
  'rider.command.performance': { ar: 'نسبة التارجت ومتوسط الأسبوع', en: 'Target achievement and weekly average' },
  'rider.command.review': { ar: 'آخر تقييم رسمي لأدائك', en: 'Your latest official performance review' },
  'rider.command.ranking': { ar: 'ترتيبك بين المندوبين هذا الشهر', en: 'Your ranking among riders this month' },
  'rider.command.iban': { ar: 'تحديث رقم آيبان حسابك البنكي', en: 'Update your bank account IBAN' },

  // ── Main menu ──────────────────────────────────────────────────────────────
  'rider.main_menu.greeting': {
    ar: 'أهلاً بك يا {name} في بوت وصلة 🛵',
    en: 'Welcome to the Wasla bot, {name} 🛵',
  },
  'rider.main_menu.intro': {
    ar: 'القائمة التفاعلية لجميع الخدمات متاحة بالأسفل 👇',
    en: 'The full services menu is available below 👇',
  },
  'rider.main_menu.hint': {
    ar: 'لا تحتاج لفتح قائمة تيليجرام الجانبية — اضغط أي زر بالأسفل مباشرة.',
    en: 'No need to open the Telegram side menu — just tap any button below.',
  },

  // ── Account gates ──────────────────────────────────────────────────────────
  'rider.gate.notifications_disabled': {
    ar: 'خدمة تيليجرام غير مفعّلة لحسابك. تواصل مع الإدارة.',
    en: 'The Telegram service is not enabled for your account. Contact administration.',
  },

  // ── Shared value words ─────────────────────────────────────────────────────
  'rider.value.not_recorded': { ar: 'غير مسجل', en: 'Not recorded' },
  'rider.value.none': { ar: 'لا يوجد', en: 'None' },
  'rider.value.days': { ar: 'يوم', en: 'day(s)' },
  'rider.value.orders': { ar: 'طلب', en: 'order(s)' },
  'rider.value.currency_sar': { ar: 'ر.س', en: 'SAR' },
  // Arabic uses U+060C, English a comma. A catalog entry rather than a comparison in
  // code, so an unsupported locale falls back the same way as every other line.
  'rider.value.list_separator': { ar: '، ', en: ', ' },

  // ── Expiry lines ───────────────────────────────────────────────────────────
  'rider.expiry.unknown': { ar: '• {label}: غير مسجل', en: '• {label}: not recorded' },
  'rider.expiry.expired': {
    ar: '🔴 {label}: انتهى منذ {days} يوم ({date})',
    en: '🔴 {label}: expired {days} day(s) ago ({date})',
  },
  'rider.expiry.today': { ar: '🔴 {label}: ينتهي اليوم ({date})', en: '🔴 {label}: expires today ({date})' },
  'rider.expiry.remaining': {
    ar: '{marker} {label}: {date} — متبقي {days} يوم',
    en: '{marker} {label}: {date} — {days} day(s) remaining',
  },

  // ── Document labels ────────────────────────────────────────────────────────
  'rider.doc.residency': { ar: 'الإقامة', en: 'Residency' },
  'rider.doc.license': { ar: 'رخصة القيادة', en: 'Driving licence' },
  'rider.doc.health_insurance': { ar: 'التأمين الصحي', en: 'Health insurance' },
  'rider.doc.vehicle_registration': { ar: 'الاستمارة', en: 'Registration' },
  'rider.doc.vehicle_insurance': { ar: 'التأمين', en: 'Insurance' },
  'rider.doc.vehicle_authorization': { ar: 'التفويض', en: 'Authorization' },
  'rider.doc.vehicle_registration_named': { ar: 'استمارة المركبة', en: 'Vehicle registration' },
  'rider.doc.vehicle_insurance_named': { ar: 'تأمين المركبة', en: 'Vehicle insurance' },
  'rider.doc.vehicle_authorization_named': { ar: 'تفويض المركبة', en: 'Vehicle authorization' },
  'rider.documents.title': { ar: '📄 حالة المستندات', en: '📄 Document status' },
  'rider.documents.vehicle_title': { ar: '🚗 مستندات المركبة {plate}', en: '🚗 Vehicle documents {plate}' },

  // ── Orders ─────────────────────────────────────────────────────────────────
  'rider.orders.none': {
    ar: 'لا توجد طلبات مسجّلة لحسابك حتى الآن.',
    en: 'No orders have been recorded for your account yet.',
  },
  'rider.orders.day': {
    ar: '📦 طلبات يوم {date}: {daily} طلب\n📈 إجمالي الشهر: {monthTotal} طلب',
    en: '📦 Orders on {date}: {daily}\n📈 Month to date: {monthTotal}',
  },
  'rider.orders.month': {
    ar: '📈 إجمالي طلبات شهر {month}\n{monthTotal} طلب',
    en: '📈 Total orders for {month}\n{monthTotal} order(s)',
  },
  'rider.orders.target': {
    ar: '🎯 التارجت لشهر {month}: {target} طلب\n⏳ المتبقي: {remaining} طلب',
    en: '🎯 Target for {month}: {target} order(s)\n⏳ Remaining: {remaining} order(s)',
  },
  'rider.orders.no_target': {
    ar: '🎯 لا يوجد تارجت مسجّل لشهر {month}.',
    en: '🎯 No target has been set for {month}.',
  },
  'rider.orders.date_help': {
    ar: 'أرسل التاريخ بهذه الصيغة:\n/orders 2026-07-31',
    en: 'Send the date in this format:\n/orders 2026-07-31',
  },

  // ── Attendance ─────────────────────────────────────────────────────────────
  'rider.attendance.status.present': { ar: 'حاضر', en: 'Present' },
  'rider.attendance.status.absent': { ar: 'غائب', en: 'Absent' },
  'rider.attendance.status.leave': { ar: 'إجازة', en: 'Leave' },
  'rider.attendance.status.sick': { ar: 'مرضي', en: 'Sick leave' },
  'rider.attendance.status.late': { ar: 'متأخر', en: 'Late' },
  'rider.attendance.title': { ar: '🕒 حضور اليوم {date}', en: '🕒 Attendance for {date}' },
  'rider.attendance.no_record': { ar: 'الحالة: لا يوجد سجل حضور لليوم', en: 'Status: no attendance record for today' },
  'rider.attendance.state': { ar: 'الحالة: {status}', en: 'Status: {status}' },
  'rider.attendance.times': {
    ar: 'الحضور: {checkIn} — الانصراف: {checkOut}',
    en: 'Check in: {checkIn} — Check out: {checkOut}',
  },
  'rider.attendance.month_title': { ar: '📅 ملخص شهر {month}', en: '📅 Summary for {month}' },
  'rider.attendance.month_present': {
    ar: 'حضور: {present} — تأخير: {late}',
    en: 'Present: {present} — Late: {late}',
  },
  'rider.attendance.month_absent': {
    ar: 'غياب: {absent} — إجازة/مرضي: {leave}',
    en: 'Absent: {absent} — Leave/sick: {leave}',
  },
  'rider.attendance.fix_hint': {
    ar: 'لطلب تصحيح استخدم: /attendance_fix YYYY-MM-DD السبب',
    en: 'To request a correction use: /attendance_fix YYYY-MM-DD reason',
  },

  // ── Vehicle & maintenance ──────────────────────────────────────────────────
  'rider.vehicle.none': {
    ar: '🚗 لا توجد مركبة مسندة إليك حاليًا.',
    en: '🚗 No vehicle is currently assigned to you.',
  },
  'rider.vehicle.title': { ar: '🚗 المركبة المسندة', en: '🚗 Assigned vehicle' },
  'rider.vehicle.plate': { ar: 'اللوحة: {plate}', en: 'Plate: {plate}' },
  'rider.vehicle.name': { ar: 'المركبة: {vehicle}', en: 'Vehicle: {vehicle}' },
  'rider.vehicle.received_on': { ar: 'تاريخ الاستلام: {date}', en: 'Received on: {date}' },
  'rider.vehicle.maintenance_none': {
    ar: '🔧 لا توجد صيانة مسجلة لهذه المركبة.',
    en: '🔧 No maintenance has been recorded for this vehicle.',
  },
  'rider.vehicle.maintenance_last': { ar: '🔧 آخر صيانة: {date}', en: '🔧 Last maintenance: {date}' },
  'rider.vehicle.maintenance_detail': {
    ar: 'النوع: {type} — الحالة: {status}',
    en: 'Type: {type} — Status: {status}',
  },
  'rider.vehicle.fault_hint': {
    ar: 'للإبلاغ عن عطل بصورة اضغط «{label}».',
    en: 'To report a fault with a photo, tap "{label}".',
  },

  // ── Violations ─────────────────────────────────────────────────────────────
  'rider.violations.none': {
    ar: '✅ لا توجد مخالفات مسجلة على حسابك.',
    en: '✅ There are no violations recorded against your account.',
  },
  'rider.violations.title': { ar: '⚠️ المخالفات المسجلة', en: '⚠️ Recorded violations' },
  'rider.violations.entry': {
    ar: '{index}) {amount} {currency} — {date}',
    en: '{index}) {amount} {currency} — {date}',
  },
  'rider.violations.state': { ar: 'الحالة: {status}', en: 'Status: {status}' },
  'rider.violations.detail': { ar: 'التفاصيل: {note}', en: 'Details: {note}' },
  'rider.violations.seen': { ar: '✅ تم الاطلاع', en: '✅ Acknowledged' },
  'rider.violations.unseen': { ar: '🆕 لم يتم الاطلاع', en: '🆕 Not acknowledged' },
  'rider.violations.ack_button': {
    ar: 'تم الاطلاع على المخالفة {index}',
    en: 'Acknowledge violation {index}',
  },
  'rider.violations.ack_recorded': {
    ar: 'تم تسجيل اطلاعك على المخالفة.',
    en: 'Your acknowledgement has been recorded.',
  },
  'rider.violations.not_yours': {
    ar: 'المخالفة غير متاحة لهذا الحساب.',
    en: 'This violation is not available for this account.',
  },
  // Deduction approval states. Falls back to the stored value when a state is not
  // listed, rather than inventing a translation for a status nobody has seen.
  'rider.violations.status.pending': { ar: 'بانتظار المراجعة', en: 'Pending review' },
  'rider.violations.status.approved': { ar: 'معتمدة', en: 'Approved' },
  'rider.violations.status.rejected': { ar: 'مرفوضة', en: 'Rejected' },

  // ── Performance ────────────────────────────────────────────────────────────
  'rider.performance.none': {
    ar: '📊 لا توجد طلبات مسجلة لحسابك حتى الآن.',
    en: '📊 No orders have been recorded for your account yet.',
  },
  'rider.performance.title': { ar: '📊 الأداء حتى {date}', en: '📊 Performance up to {date}' },
  'rider.performance.achievement': {
    ar: 'تحقيق التارجت: {percent}% ({monthTotal} من {target})',
    en: 'Target achievement: {percent}% ({monthTotal} of {target})',
  },
  'rider.performance.month_orders': { ar: 'طلبات الشهر: {monthTotal}', en: 'Orders this month: {monthTotal}' },
  'rider.performance.weekly_average': {
    ar: 'متوسط آخر 7 أيام: {average} طلب/يوم',
    en: 'Last 7 days average: {average} orders/day',
  },
  'rider.performance.best_days': { ar: 'أفضل الأيام: {days}', en: 'Best days: {days}' },
  'rider.performance.advice_no_target': {
    ar: '💡 لا يوجد تارجت مسجل؛ راجع الإدارة لتحديد هدف الشهر.',
    en: '💡 No target is set; contact administration to agree this month goal.',
  },
  'rider.performance.advice_low': {
    ar: '💡 ركّز على رفع المتوسط اليومي وتقليل الأيام منخفضة الطلبات.',
    en: '💡 Focus on raising your daily average and reducing low-order days.',
  },
  'rider.performance.advice_close': {
    ar: '💡 متبقي {remaining} طلب؛ حافظ على متوسط أعلى خلال الأيام القادمة.',
    en: '💡 {remaining} order(s) to go; keep a higher average over the coming days.',
  },
  'rider.performance.advice_achieved': {
    ar: '💡 أحسنت، حققت التارجت. حافظ على الجودة والاستمرارية.',
    en: '💡 Well done, you hit the target. Keep up the quality and consistency.',
  },

  // ── Performance review ─────────────────────────────────────────────────────
  'rider.review.none': {
    ar: '📋 لا يوجد تقييم رسمي مسجل لك حتى الآن.',
    en: '📋 No official review has been recorded for you yet.',
  },
  'rider.review.title': { ar: '📋 تقييم الأداء — {month}', en: '📋 Performance review — {month}' },
  'rider.review.attendance': { ar: 'الحضور', en: 'Attendance' },
  'rider.review.performance': { ar: 'الأداء', en: 'Performance' },
  'rider.review.behavior': { ar: 'السلوك', en: 'Behaviour' },
  'rider.review.commitment': { ar: 'الالتزام', en: 'Commitment' },
  'rider.review.score_line': { ar: '{label}: {bar} ({score}/10)', en: '{label}: {bar} ({score}/10)' },
  'rider.review.average': { ar: 'المتوسط: {average}/10', en: 'Average: {average}/10' },
  'rider.review.notes_title': { ar: '💬 ملاحظات المشرف:', en: '💬 Supervisor notes:' },

  // ── Ranking ────────────────────────────────────────────────────────────────
  'rider.ranking.none': {
    ar: '🏆 لا توجد بيانات كافية لحساب ترتيبك هذا الشهر.',
    en: '🏆 There is not enough data to calculate your ranking this month.',
  },
  'rider.ranking.title': { ar: '🏆 الترتيب — شهر {month}', en: '🏆 Ranking — {month}' },
  'rider.ranking.position': {
    ar: '{medal} أنت في المركز {rank} من {total} مندوب',
    en: '{medal} You are ranked {rank} of {total} riders',
  },
  'rider.ranking.my_orders': { ar: 'طلباتك هذا الشهر: {orders} طلب', en: 'Your orders this month: {orders}' },
  'rider.ranking.top_title': { ar: 'أفضل 3 مناديب:', en: 'Top 3 riders:' },
  'rider.ranking.top_entry': {
    ar: '{medal} المركز {position}: {orders} طلب',
    en: '{medal} Rank {position}: {orders} order(s)',
  },

  // ── Fault report ───────────────────────────────────────────────────────────
  'rider.fault.help': {
    ar: 'أرسل صورة العطل، واكتب في وصف الصورة:\n/fault وصف العطل بالتفصيل',
    en: 'Send a photo of the fault, and put this in the photo caption:\n/fault a detailed description',
  },
  'rider.fault.no_vehicle': {
    ar: 'لا توجد مركبة مسندة إليك حاليًا، لذلك لم يتم إنشاء البلاغ.',
    en: 'No vehicle is currently assigned to you, so no report was created.',
  },
  'rider.fault.duplicate': { ar: '✅ هذا البلاغ مسجل بالفعل.', en: '✅ This report has already been recorded.' },
  'rider.fault.saved_no_group': {
    ar: '✅ تم تسجيل بلاغ العطل ({id}). مجموعة الإدارة غير مربوطة بالبوت؛ تواصل مع الإدارة.',
    en: '✅ Your fault report was recorded ({id}). The admin group is not linked to the bot; contact administration.',
  },
  'rider.fault.saved_notify_failed': {
    ar: '✅ تم تسجيل بلاغ العطل ({id})، لكن تعذر إرسال التنبيه الفوري للإدارة.',
    en: '✅ Your fault report was recorded ({id}), but the immediate notification to administration failed.',
  },
  'rider.fault.saved': {
    ar: '✅ تم تسجيل بلاغ العطل وإرساله للإدارة.',
    en: '✅ Your fault report has been recorded and sent to administration.',
  },

  // ── Attendance correction ──────────────────────────────────────────────────
  'rider.attendance_fix.help': {
    ar: 'اكتب الطلب بهذه الصيغة:\n/attendance_fix 2026-08-01 سبب التصحيح',
    en: 'Write your request in this format:\n/attendance_fix 2026-08-01 reason for the correction',
  },
  'rider.attendance_fix.future_date': {
    ar: 'لا يمكن طلب تصحيح حضور لتاريخ مستقبلي.',
    en: 'An attendance correction cannot be requested for a future date.',
  },
  'rider.attendance_fix.duplicate': { ar: '✅ هذا الطلب مسجل بالفعل.', en: '✅ This request has already been recorded.' },
  'rider.attendance_fix.saved_no_group': {
    ar: '✅ تم تسجيل طلب التصحيح ({id}). مجموعة الإدارة غير مربوطة بالبوت؛ تواصل مع الإدارة.',
    en: '✅ Your correction request was recorded ({id}). The admin group is not linked to the bot; contact administration.',
  },
  'rider.attendance_fix.saved_notify_failed': {
    ar: '✅ تم تسجيل طلب التصحيح ({id})، لكن تعذر إرسال التنبيه الفوري للإدارة.',
    en: '✅ Your correction request was recorded ({id}), but the immediate notification to administration failed.',
  },
  'rider.attendance_fix.saved': {
    ar: '✅ تم تسجيل طلب تصحيح الحضور وإرساله للإدارة.',
    en: '✅ Your attendance correction request has been recorded and sent to administration.',
  },

  // ── IBAN ───────────────────────────────────────────────────────────────────
  'rider.iban.help': {
    ar: 'أرسل الآيبان بهذه الصيغة:\n/iban SA1234567890123456789012\n\nتأكد أن الرقم يبدأ بـ SA ويتكون من 24 خانة.',
    en: 'Send your IBAN in this format:\n/iban SA1234567890123456789012\n\nMake sure it starts with SA and is 24 characters long.',
  },
  'rider.iban.duplicate': { ar: '✅ هذا الطلب مسجل بالفعل.', en: '✅ This request has already been recorded.' },
  'rider.iban.saved_no_group': {
    ar: '✅ تم تسجيل طلب تحديث الآيبان ({id}). مجموعة الإدارة غير مربوطة بالبوت؛ تواصل مع الإدارة.',
    en: '✅ Your IBAN update request was recorded ({id}). The admin group is not linked to the bot; contact administration.',
  },
  'rider.iban.saved_notify_failed': {
    ar: '✅ تم تسجيل طلب التحديث ({id})، لكن تعذر إرسال التنبيه الفوري للإدارة.',
    en: '✅ Your update request was recorded ({id}), but the immediate notification to administration failed.',
  },
  'rider.iban.saved': {
    ar: '✅ تم إرسال طلب تحديث الآيبان للإدارة. سيتم تطبيق التغيير بعد مراجعتها.',
    en: '✅ Your IBAN update request has been sent to administration. The change applies once they review it.',
  },

  // ── Check in / out ─────────────────────────────────────────────────────────
  'rider.check_in.prompt': {
    ar: '📸 لتسجيل الحضور:\nيرجى التقاط وإرسال صورتك الآن (سيلفي أو بمقر العمل).\n\n💡 يمكنك إرسال صورتك مباشرة في أي وقت وسيقوم البوت بتسجيل حضورك فوراً.',
    en: '📸 To check in:\nplease take and send your photo now (a selfie, or one at your work site).\n\n💡 You can send a photo at any time and the bot records your check-in straight away.',
  },
  'rider.check_in.duplicate': {
    ar: '✅ طلب حضورك لهذا اليوم مسجل بالفعل وقيد المراجعة.',
    en: '✅ Your check-in for today has already been recorded and is under review.',
  },
  'rider.check_in.saved': {
    ar: '✅ تم استلام صورة وإثبات حضورك بنجاح ({time}).\nطلبك الآن قيد الاعتماد من الإدارة.',
    en: '✅ Your photo and check-in were received successfully ({time}).\nYour request is now awaiting approval.',
  },
  'rider.check_out.duplicate': {
    ar: '✅ طلب انصرافك لهذا اليوم مسجل بالفعل وقيد المراجعة.',
    en: '✅ Your check-out for today has already been recorded and is under review.',
  },
  'rider.check_out.saved': {
    ar: '✅ تم تسجيل طلب انصرافك بنجاح ({time}).\nشكراً لجهودك اليوم!',
    en: '✅ Your check-out was recorded successfully ({time}).\nThank you for your work today!',
  },
  // Stored on the request row, so it is what an administrator reads in the dashboard —
  // localized to the rider's language because the rider is who submitted it.
  'rider.check_in.description': { ar: 'تسجيل حضور عبر تليجرام', en: 'Check-in via Telegram' },
  'rider.check_in.photo_description': { ar: 'تسجيل حضور بالصورة عبر تليجرام', en: 'Photo check-in via Telegram' },
  'rider.check_out.description': { ar: 'تسجيل انصراف عبر تليجرام', en: 'Check-out via Telegram' },
  'rider.iban.request_description': {
    ar: 'طلب تحديث الآيبان إلى {iban}',
    en: 'Request to update the IBAN to {iban}',
  },

  // ── Proactive alerts ───────────────────────────────────────────────────────
  'rider.alert.documents_title': { ar: '⏰ تنبيه انتهاء مستندات', en: '⏰ Document expiry alert' },
  'rider.alert.documents_footer': {
    ar: 'راجع الإدارة لتحديث المستندات.',
    en: 'Contact administration to renew your documents.',
  },
  'rider.alert.violations_title': {
    ar: '⚠️ لديك مخالفات لم تسجل الاطلاع عليها:',
    en: '⚠️ You have violations you have not acknowledged:',
  },
});
