/** Admin-group notices raised when a rider submits a request. */

import { formatDate } from '../rider/common.js';
import { encodeReviewCallback } from './catalog.js';

export async function notifyIbanAdmin(context, employee, action, requestId) {
  const replyMarkup = requestId ? {
    inline_keyboard: [
      [
        { text: '✅ موافقة', callback_data: encodeReviewCallback('approve', requestId) },
        { text: '❌ رفض', callback_data: encodeReviewCallback('reject', requestId) },
      ],
    ],
  } : undefined;

  await context.sendMessage(context.settings.admin_group_id, [
    '🏦 طلب تحديث آيبان جديد',
    `المندوب: ${employee.name}`,
    `الآيبان الجديد: ${action.newIban}`,
    `رقم الطلب: ${requestId ?? 'مسجل'}`,
    '',
    '⚠️ يُرجى مراجعة الطلب والموافقة من لوحة الإدارة أو اتخاذ القرار من الأزرار أدناه.',
  ].join('\n'), replyMarkup ? { replyMarkup } : {});
}

/** Shared admin-group notice for the 3 profile-field request types. */
export async function notifyProfileFieldAdmin(context, employee, requestId, titleAr, detailAr) {
  const replyMarkup = requestId ? {
    inline_keyboard: [[
      { text: '✅ موافقة', callback_data: encodeReviewCallback('approve', requestId) },
      { text: '❌ رفض', callback_data: encodeReviewCallback('reject', requestId) },
    ]],
  } : undefined;

  await context.sendMessage(context.settings.admin_group_id, [
    titleAr,
    `المندوب: ${employee.name}`,
    detailAr,
    `رقم الطلب: ${requestId ?? 'مسجل'}`,
    '',
    '⚠️ يُرجى مراجعة الطلب والموافقة من لوحة الإدارة أو اتخاذ القرار من الأزرار أدناه.',
  ].join('\n'), replyMarkup ? { replyMarkup } : {});
}

/** Admin-group notice for a document-renewal submission. PDF goes as a document, everything else as a photo. */
export async function notifyDocumentUpdateAdmin(context, employee, requestId, meta, action) {
  if (!context.settings.admin_group_id) return;
  const replyMarkup = requestId ? {
    inline_keyboard: [[
      { text: '✅ موافقة', callback_data: encodeReviewCallback('approve', requestId) },
      { text: '❌ رفض', callback_data: encodeReviewCallback('reject', requestId) },
    ]],
  } : undefined;
  const caption = [meta.adminTitleAr, `المندوب: ${employee.name}`, `رقم الطلب: ${requestId ?? 'مسجل'}`].join('\n');
  const isPdf = action.mimeType === 'application/pdf';

  await context.callBot(isPdf ? 'sendDocument' : 'sendPhoto', {
    chat_id: context.settings.admin_group_id,
    [isPdf ? 'document' : 'photo']: action.fileId,
    caption,
    ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
  });
}

export async function adminNotificationFailed(context, requestId, notifyAdmin) {
  try {
    await notifyAdmin();
    return false;
  } catch (error) {
    context.onAdminNotificationError?.(error, requestId);
    return true;
  }
}

export async function notifyFaultAdmin(context, notification) {
  if (!context.settings.admin_group_id) return;
  const { employee, assignment, action, requestId } = notification;
  const plate = assignment.vehicles?.plate_number_en || assignment.vehicles?.plate_number;
  const replyMarkup = requestId ? {
    inline_keyboard: [
      [
        { text: '✅ تم المعالجة', callback_data: encodeReviewCallback('approve', requestId) },
        { text: '❌ رفض/تجاهل', callback_data: encodeReviewCallback('reject', requestId) },
      ],
    ],
  } : undefined;

  await context.callBot('sendPhoto', {
    chat_id: context.settings.admin_group_id,
    photo: action.photoFileId,
    caption: [
      '🚨 بلاغ عطل مركبة جديد',
      `المندوب: ${employee.name}`,
      `المركبة: ${plate}`,
      `الوصف: ${action.description.slice(0, 700)}`,
      `رقم الطلب: ${requestId ?? 'مسجل'}`,
    ].join('\n'),
    ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
  });
}

export async function notifyAttendanceCorrectionAdmin(context, employee, action, requestId) {
  const replyMarkup = requestId ? {
    inline_keyboard: [
      [
        { text: '✅ موافقة (تعديل الحضور)', callback_data: encodeReviewCallback('approve', requestId) },
        { text: '❌ رفض الطلب', callback_data: encodeReviewCallback('reject', requestId) },
      ],
    ],
  } : undefined;

  await context.sendMessage(context.settings.admin_group_id, [
    '✍️ طلب تصحيح حضور جديد',
    `المندوب: ${employee.name}`,
    `التاريخ: ${formatDate(action.requestedDate)}`,
    `السبب: ${action.description}`,
    `رقم الطلب: ${requestId ?? 'مسجل'}`,
  ].join('\n'), replyMarkup ? { replyMarkup } : {});
}

export async function notifyCheckInAdmin(context, { employee, action, requestId }) {
  const timeFormatted = action.timeStr || new Date().toLocaleTimeString('ar-SA', { timeZone: 'Asia/Riyadh' });
  const captionText = [
    '🟢 إثبات حضور جديد (بالصورة)',
    `المندوب: ${employee.name}`,
    `التاريخ: ${formatDate(action.requestedDate)}`,
    `الوقت: ${timeFormatted}`,
    `رقم الطلب: ${requestId ?? 'مسجل'}`,
  ].join('\n');

  const replyMarkup = requestId ? {
    inline_keyboard: [
      [
        { text: '✅ اعتماد الحضور', callback_data: encodeReviewCallback('approve', requestId) },
        { text: '❌ رفض', callback_data: encodeReviewCallback('reject', requestId) },
      ],
    ],
  } : undefined;

  const targets = new Set();
  if (context.settings.admin_group_id) targets.add(String(context.settings.admin_group_id));
  if (context.settings.admin_personal_chat_id) targets.add(String(context.settings.admin_personal_chat_id));

  let delivered = 0;
  let lastError = null;
  for (const targetChatId of targets) {
    try {
      if (action.photoFileId) {
        await context.callBot('sendPhoto', {
          chat_id: targetChatId,
          photo: action.photoFileId,
          caption: captionText,
          ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
        });
      } else {
        await context.sendMessage(targetChatId, captionText, replyMarkup ? { replyMarkup } : {});
      }
      delivered += 1;
    } catch (err) {
      lastError = err;
    }
  }
  if (targets.size > 0 && delivered === 0 && lastError) throw lastError;
}

export async function notifyCheckOutAdmin(context, { employee, action, requestId }) {
  const timeFormatted = action.timeStr || new Date().toLocaleTimeString('ar-SA', { timeZone: 'Asia/Riyadh' });
  const textMsg = [
    '🔴 تسجيل انصراف جديد',
    `المندوب: ${employee.name}`,
    `التاريخ: ${formatDate(action.requestedDate)}`,
    `الوقت: ${timeFormatted}`,
    `رقم الطلب: ${requestId ?? 'مسجل'}`,
  ].join('\n');

  const replyMarkup = requestId ? {
    inline_keyboard: [
      [
        { text: '✅ اعتماد الانصراف', callback_data: encodeReviewCallback('approve', requestId) },
        { text: '❌ رفض', callback_data: encodeReviewCallback('reject', requestId) },
      ],
    ],
  } : undefined;

  const targets = new Set();
  if (context.settings.admin_group_id) targets.add(String(context.settings.admin_group_id));
  if (context.settings.admin_personal_chat_id) targets.add(String(context.settings.admin_personal_chat_id));

  let delivered = 0;
  let lastError = null;
  for (const targetChatId of targets) {
    try {
      await context.sendMessage(targetChatId, textMsg, replyMarkup ? { replyMarkup } : {});
      delivered += 1;
    } catch (err) {
      lastError = err;
    }
  }
  if (targets.size > 0 && delivered === 0 && lastError) throw lastError;
}
