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
  // Answers to the acknowledgement button when the rider cannot be served at all.
  'rider.violations.account_unresolved': {
    ar: 'تعذر تحديد حساب المندوب.',
    en: 'Your rider account could not be identified.',
  },
  'rider.violations.account_inactive': {
    ar: 'حساب المندوب غير نشط.',
    en: 'Your rider account is not active.',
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

  // ── T3: profile / request-update / my-requests menu ────────────────────────
  'rider.menu.profile': { ar: '👤 بياناتي', en: '👤 My Profile' },
  'rider.menu.request_update': { ar: '📝 طلب تعديل البيانات', en: '📝 Request Data Update' },
  'rider.menu.my_requests': { ar: '📋 طلباتي', en: '📋 My Requests' },
  // Not keyboard buttons (command-only — see riderMenu.js), but every entry in
  // RIDER_MENU_ACTIONS needs a real label: the label→action index is built
  // once over the whole list at module load.
  'rider.menu.name_change': { ar: '✏️ تغيير الاسم', en: '✏️ Change Name' },
  'rider.menu.phone_change': { ar: '📱 تغيير رقم الجوال', en: '📱 Change Phone Number' },
  'rider.menu.language_change': { ar: '🌐 تغيير اللغة', en: '🌐 Change Language' },
  'rider.menu.document_update_id': { ar: '🪪 تحديث الهوية', en: '🪪 Update ID' },
  'rider.menu.document_update_iqama': { ar: '🛂 تحديث الإقامة', en: '🛂 Update Residency (Iqama)' },
  'rider.menu.document_update_license': { ar: '🚙 تحديث رخصة القيادة', en: '🚙 Update Driving Licence' },
  'rider.menu.document_update_personal': { ar: '🖼️ تحديث الصورة الشخصية', en: '🖼️ Update Personal Photo' },

  'rider.command.profile': { ar: 'عرض بياناتك الأساسية', en: 'Show your basic profile' },
  'rider.command.requestupdate': { ar: 'قائمة طلبات تعديل البيانات المتاحة', en: 'List the available data-update requests' },
  'rider.command.myrequests': { ar: 'حالة طلباتك السابقة', en: 'The status of your past requests' },
  'rider.command.name': { ar: 'طلب تغيير الاسم: الاسم الجديد', en: 'Request a name change: the new name' },
  'rider.command.phone': { ar: 'طلب تغيير رقم الجوال', en: 'Request a phone number change' },
  'rider.command.language': { ar: 'طلب تغيير اللغة: ar أو en', en: 'Request a language change: ar or en' },
  'rider.command.idphoto': { ar: 'إرسال صورة الهوية الجديدة', en: 'Send your renewed ID photo' },
  'rider.command.iqama': { ar: 'إرسال صورة الإقامة الجديدة', en: 'Send your renewed residency document' },
  'rider.command.license': { ar: 'إرسال صورة رخصة القيادة الجديدة', en: 'Send your renewed driving licence' },
  'rider.command.personalphoto': { ar: 'إرسال صورتك الشخصية الجديدة', en: 'Send your new personal photo' },

  // ── My Profile (read-only) ──────────────────────────────────────────────────
  'rider.profile.title': { ar: '👤 بياناتي', en: '👤 My Profile' },
  'rider.profile.field_name': { ar: 'الاسم: {value}', en: 'Name: {value}' },
  'rider.profile.field_phone': { ar: 'الجوال: {value}', en: 'Phone: {value}' },
  'rider.profile.field_nationality': { ar: 'الجنسية: {value}', en: 'Nationality: {value}' },
  'rider.profile.field_job_title': { ar: 'المسمى الوظيفي: {value}', en: 'Job title: {value}' },
  'rider.profile.field_language': { ar: 'لغة البوت: {value}', en: 'Bot language: {value}' },
  'rider.profile.field_sponsorship_status': { ar: 'حالة الكفالة: {value}', en: 'Sponsorship status: {value}' },
  'rider.profile.field_license_status': { ar: 'حالة الرخصة: {value}', en: 'Licence status: {value}' },
  'rider.profile.field_residency_expiry': { ar: 'انتهاء الإقامة: {value}', en: 'Residency expiry: {value}' },
  'rider.profile.field_health_insurance_expiry': { ar: 'انتهاء التأمين الصحي: {value}', en: 'Health insurance expiry: {value}' },
  'rider.profile.field_license_expiry': { ar: 'انتهاء رخصة القيادة: {value}', en: 'Driving licence expiry: {value}' },
  'rider.profile.field_iban': { ar: 'الآيبان: {value}', en: 'IBAN: {value}' },
  'rider.profile.documents_title': { ar: 'حالة المستندات:', en: 'Document status:' },
  'rider.profile.doc_on_file': { ar: '• {label}: مسجّلة ✅', en: '• {label}: on file ✅' },
  'rider.profile.doc_missing': { ar: '• {label}: غير مسجّلة ❌', en: '• {label}: missing ❌' },
  'rider.profile.footer_hint': {
    ar: 'لتعديل أي بيانات استخدم «📝 طلب تعديل البيانات».',
    en: 'To change any of this, use "📝 Request Data Update".',
  },
  'rider.profile.language.ar': { ar: 'العربية', en: 'Arabic' },
  'rider.profile.language.en': { ar: 'الإنجليزية', en: 'English' },
  'rider.profile.sponsorship.sponsored': { ar: 'مكفول', en: 'Sponsored' },
  'rider.profile.sponsorship.not_sponsored': { ar: 'غير مكفول', en: 'Not sponsored' },
  'rider.profile.sponsorship.absconded': { ar: 'هارب', en: 'Absconded' },
  'rider.profile.sponsorship.terminated': { ar: 'منتهي الكفالة', en: 'Sponsorship terminated' },
  'rider.profile.license_status.has_license': { ar: 'يمتلك رخصة', en: 'Holds a licence' },
  'rider.profile.license_status.no_license': { ar: 'لا يمتلك رخصة', en: 'No licence' },
  'rider.profile.license_status.applied': { ar: 'تقدم بطلب', en: 'Applied' },

  // ── Request Data Update (menu) ──────────────────────────────────────────────
  'rider.request_update.title': { ar: '📝 طلب تعديل البيانات', en: '📝 Request Data Update' },
  'rider.request_update.body': {
    ar: 'اختر ما تريد تحديثه بإرسال الأمر المناسب:\n\n✏️ /name الاسم الجديد\n📱 /phone رقم الجوال الجديد\n🌐 /language ar أو en\n🏦 /iban رقم الآيبان الجديد\n🪪 /idphoto (أرفق صورة الهوية)\n🛂 /iqama (أرفق صورة الإقامة)\n🚙 /license (أرفق صورة رخصة القيادة)\n🖼️ /personalphoto (أرفق صورتك الشخصية)\n\nكل طلب يُرسل للإدارة للمراجعة ولا يُطبّق إلا بعد الموافقة.',
    en: 'Choose what to update by sending the matching command:\n\n✏️ /name the new name\n📱 /phone the new phone number\n🌐 /language ar or en\n🏦 /iban the new IBAN\n🪪 /idphoto (attach your ID photo)\n🛂 /iqama (attach your residency document)\n🚙 /license (attach your driving licence)\n🖼️ /personalphoto (attach your personal photo)\n\nEvery request is sent to administration for review and only applies once approved.',
  },

  // ── Name / phone / language change ──────────────────────────────────────────
  'rider.name.help': {
    ar: 'أرسل الاسم الجديد بهذه الصيغة:\n/name الاسم الكامل الجديد',
    en: 'Send the new name in this format:\n/name The New Full Name',
  },
  'rider.name.saved': {
    ar: '✅ تم إرسال طلب تغيير الاسم للإدارة. سيتم تطبيقه بعد المراجعة.',
    en: '✅ Your name change request has been sent to administration. It applies once reviewed.',
  },
  'rider.name.saved_no_group': {
    ar: '✅ تم تسجيل طلب تغيير الاسم ({id}). مجموعة الإدارة غير مربوطة بالبوت؛ تواصل مع الإدارة.',
    en: '✅ Your name change request was recorded ({id}). The admin group is not linked to the bot; contact administration.',
  },
  'rider.name.saved_notify_failed': {
    ar: '✅ تم تسجيل طلب تغيير الاسم ({id})، لكن تعذر إرسال التنبيه الفوري للإدارة.',
    en: '✅ Your name change request was recorded ({id}), but the immediate notification to administration failed.',
  },
  'rider.name.request_description': { ar: 'طلب تغيير الاسم إلى {name}', en: 'Request to change the name to {name}' },

  'rider.phone.help': {
    ar: 'أرسل رقم الجوال الجديد بهذه الصيغة:\n/phone 05xxxxxxxx',
    en: 'Send the new phone number in this format:\n/phone 05xxxxxxxx',
  },
  'rider.phone.saved': {
    ar: '✅ تم إرسال طلب تغيير رقم الجوال للإدارة. سيتم تطبيقه بعد المراجعة.',
    en: '✅ Your phone number change request has been sent to administration. It applies once reviewed.',
  },
  'rider.phone.saved_no_group': {
    ar: '✅ تم تسجيل طلب تغيير الجوال ({id}). مجموعة الإدارة غير مربوطة بالبوت؛ تواصل مع الإدارة.',
    en: '✅ Your phone change request was recorded ({id}). The admin group is not linked to the bot; contact administration.',
  },
  'rider.phone.saved_notify_failed': {
    ar: '✅ تم تسجيل طلب تغيير الجوال ({id})، لكن تعذر إرسال التنبيه الفوري للإدارة.',
    en: '✅ Your phone change request was recorded ({id}), but the immediate notification to administration failed.',
  },
  'rider.phone.request_description': { ar: 'طلب تغيير الجوال إلى {phone}', en: 'Request to change the phone number to {phone}' },

  'rider.language.help': {
    ar: 'أرسل اللغة المطلوبة بهذه الصيغة:\n/language ar (العربية) أو /language en (الإنجليزية)',
    en: 'Send the requested language in this format:\n/language ar (Arabic) or /language en (English)',
  },
  'rider.language.saved': {
    ar: '✅ تم إرسال طلب تغيير اللغة للإدارة. سيتم تطبيقه بعد المراجعة.',
    en: '✅ Your language change request has been sent to administration. It applies once reviewed.',
  },
  'rider.language.saved_no_group': {
    ar: '✅ تم تسجيل طلب تغيير اللغة ({id}). مجموعة الإدارة غير مربوطة بالبوت؛ تواصل مع الإدارة.',
    en: '✅ Your language change request was recorded ({id}). The admin group is not linked to the bot; contact administration.',
  },
  'rider.language.saved_notify_failed': {
    ar: '✅ تم تسجيل طلب تغيير اللغة ({id})، لكن تعذر إرسال التنبيه الفوري للإدارة.',
    en: '✅ Your language change request was recorded ({id}), but the immediate notification to administration failed.',
  },
  'rider.language.request_description': { ar: 'طلب تغيير لغة البوت إلى {language}', en: 'Request to change the bot language to {language}' },

  // Shared across the 4 document-renewal slots. {document} is the slot's own
  // label (rider.doc.id_document / residency / license / personal).
  'rider.document.help': {
    ar: 'أرسل {document} كصورة أو ملف PDF مع الأمر /{command} في نفس الرسالة.',
    en: 'Send your {document} as a photo or PDF file, with the /{command} command in the same message.',
  },
  'rider.document.duplicate': {
    ar: 'لديك بالفعل طلب قيد المراجعة لهذا العنصر.',
    en: 'You already have a pending request for this item.',
  },
  'rider.document.saved': {
    ar: '✅ تم إرسال {document} للإدارة للمراجعة. سيتم تحديثها بعد الموافقة.',
    en: '✅ Your {document} has been sent to administration for review. It updates once approved.',
  },
  'rider.document.saved_no_group': {
    ar: '✅ تم تسجيل طلب تحديث {document} ({id}). مجموعة الإدارة غير مربوطة بالبوت؛ تواصل مع الإدارة.',
    en: '✅ Your {document} update request was recorded ({id}). The admin group is not linked to the bot; contact administration.',
  },
  'rider.document.saved_notify_failed': {
    ar: '✅ تم تسجيل طلب تحديث {document} ({id})، لكن تعذر إرسال التنبيه الفوري للإدارة.',
    en: '✅ Your {document} update request was recorded ({id}), but the immediate notification to administration failed.',
  },
  'rider.document.request_description': { ar: 'طلب تحديث {document}', en: 'Request to update the {document}' },
  'rider.doc.id_document': { ar: 'صورة الهوية', en: 'ID photo' },
  'rider.doc.personal': { ar: 'الصورة الشخصية', en: 'Personal photo' },

  // ── Shared: duplicate pending request (section 22) ──────────────────────────
  'rider.request.duplicate_pending': {
    ar: 'لديك بالفعل طلب قيد المراجعة لهذا العنصر.',
    en: 'You already have a pending request for this item.',
  },

  // ── My Requests ──────────────────────────────────────────────────────────────
  'rider.my_requests.title': { ar: '📋 طلباتي', en: '📋 My Requests' },
  'rider.my_requests.empty': {
    ar: 'لا توجد لديك طلبات مسجّلة حتى الآن.',
    en: 'You have no requests recorded yet.',
  },
  'rider.my_requests.status.pending': { ar: '🟡 قيد المراجعة', en: '🟡 Pending' },
  'rider.my_requests.status.resolved': { ar: '🟢 تمت الموافقة', en: '🟢 Approved' },
  'rider.my_requests.status.rejected': { ar: '🔴 مرفوض', en: '🔴 Rejected' },
  'rider.my_requests.entry': {
    ar: '{status} — {type} ({date})',
    en: '{status} — {type} ({date})',
  },
  'rider.my_requests.note': { ar: '  ملاحظة: {note}', en: '  Note: {note}' },

  // ── Data-update campaigns ────────────────────────────────────────────────────
  'rider.campaign.title': { ar: '🔔 مطلوب تحديث بياناتك', en: '🔔 Data Update Required' },
  'rider.campaign.intro': { ar: 'يرجى تحديث:', en: 'Please update:' },
  'rider.campaign.field.name': { ar: 'الاسم', en: 'Name' },
  'rider.campaign.field.phone': { ar: 'رقم الجوال', en: 'Phone number' },
  'rider.campaign.field.language': { ar: 'لغة البوت', en: 'Bot language' },
  'rider.campaign.field.iban': { ar: 'رقم الآيبان', en: 'IBAN' },
  'rider.campaign.cta': {
    ar: 'استخدم الأمر المناسب من «📝 طلب تعديل البيانات» لبدء التحديث.',
    en: 'Use the matching command under "📝 Request Data Update" to start.',
  },

  // ── Private salary slip delivery ────────────────────────────────────────────
  'rider.salary_slip.caption': {
    ar: '📄 قسيمة الراتب\n\nالموظف: {name}\nالشهر: {month}\n\nمرفق قسيمة راتبك الخاصة بالشهر المحدد.',
    en: '📄 Salary Slip\n\nEmployee: {name}\nMonth: {month}\n\nYour salary slip for the selected month is attached.',
  },

  // ── Shared approval / rejection notice (applies to every request type) ─────
  'rider.notice.request_approved': {
    ar: '🎉 تمت الموافقة على طلبك.',
    en: '🎉 Your request has been approved.',
  },
  'rider.notice.request_rejected': {
    ar: '❌ تم رفض طلبك.',
    en: '❌ Your request was rejected.',
  },
});
