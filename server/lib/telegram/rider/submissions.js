/** Rider self-service request submissions: each writes a telegram_rider_requests row and notifies the admin group. */

import { telegramT } from '../core/i18n.js';
import { riyadhToday as riyadhDate } from '../core/time.js';
import {
  findMatchingCampaignRecipient,
  markCampaignRecipientResponded,
} from '../../domains/telegramCampaigns.js';
import { readCurrentVehicle, throwIfError } from './common.js';
import { DOCUMENT_SLOT_META, telegramMessageInstant } from './parse.js';
import { adminNotificationFailed, notifyAttendanceCorrectionAdmin, notifyCheckInAdmin, notifyCheckOutAdmin, notifyDocumentUpdateAdmin, notifyFaultAdmin, notifyIbanAdmin, notifyProfileFieldAdmin } from '../requests/notices.js';

function matchedCampaignId(match) {
  return match?.campaignId ?? null;
}

export async function submitIban(context, employee, action, message) {
  const locale = context.locale;
  const campaignMatch = await findMatchingCampaignRecipient(context.adminClient, employee.id, 'iban_update');
  const saved = await insertRiderRequest(context.adminClient, {
    employee_id: employee.id,
    request_type: 'iban_update',
    // Stored on the row and read by whoever reviews it. Written in the rider's language
    // because the rider is the author of the request.
    description: telegramT(locale, 'rider.iban.request_description', { iban: action.newIban }),
    new_iban: action.newIban,
    campaign_id: matchedCampaignId(campaignMatch),
    telegram_chat_id: String(context.chatId),
    telegram_message_id: message.message_id,
  });
  if (saved.duplicate) return telegramT(locale, 'rider.iban.duplicate');
  if (campaignMatch) await markCampaignRecipientResponded(context.adminClient, campaignMatch.recipientId);
  if (!context.settings.admin_group_id) {
    return telegramT(locale, 'rider.iban.saved_no_group', { id: saved.id });
  }
  const notificationFailed = await adminNotificationFailed(
    context,
    saved.id,
    () => notifyIbanAdmin(context, employee, action, saved.id),
  );
  return notificationFailed
    ? telegramT(locale, 'rider.iban.saved_notify_failed', { id: saved.id })
    : telegramT(locale, 'rider.iban.saved');
}

export async function submitNameChange(context, employee, action, message) {
  const locale = context.locale;
  const campaignMatch = await findMatchingCampaignRecipient(context.adminClient, employee.id, 'name_change');
  const saved = await insertRiderRequest(context.adminClient, {
    employee_id: employee.id,
    request_type: 'name_change',
    description: telegramT(locale, 'rider.name.request_description', { name: action.proposedName }),
    proposed_name: action.proposedName,
    campaign_id: matchedCampaignId(campaignMatch),
    telegram_chat_id: String(context.chatId),
    telegram_message_id: message.message_id,
  });
  if (saved.duplicate) return telegramT(locale, 'rider.request.duplicate_pending');
  if (campaignMatch) await markCampaignRecipientResponded(context.adminClient, campaignMatch.recipientId);
  if (!context.settings.admin_group_id) return telegramT(locale, 'rider.name.saved_no_group', { id: saved.id });
  const notificationFailed = await adminNotificationFailed(
    context,
    saved.id,
    () => notifyProfileFieldAdmin(context, employee, saved.id, '✏️ طلب تغيير اسم جديد', `الاسم الجديد: ${action.proposedName}`),
  );
  return notificationFailed
    ? telegramT(locale, 'rider.name.saved_notify_failed', { id: saved.id })
    : telegramT(locale, 'rider.name.saved');
}

export async function submitPhoneChange(context, employee, action, message) {
  const locale = context.locale;
  const campaignMatch = await findMatchingCampaignRecipient(context.adminClient, employee.id, 'phone_change');
  const saved = await insertRiderRequest(context.adminClient, {
    employee_id: employee.id,
    request_type: 'phone_change',
    description: telegramT(locale, 'rider.phone.request_description', { phone: action.proposedPhone }),
    proposed_phone: action.proposedPhone,
    campaign_id: matchedCampaignId(campaignMatch),
    telegram_chat_id: String(context.chatId),
    telegram_message_id: message.message_id,
  });
  if (saved.duplicate) return telegramT(locale, 'rider.request.duplicate_pending');
  if (campaignMatch) await markCampaignRecipientResponded(context.adminClient, campaignMatch.recipientId);
  if (!context.settings.admin_group_id) return telegramT(locale, 'rider.phone.saved_no_group', { id: saved.id });
  const notificationFailed = await adminNotificationFailed(
    context,
    saved.id,
    () => notifyProfileFieldAdmin(context, employee, saved.id, '📱 طلب تغيير جوال جديد', `الجوال الجديد: ${action.proposedPhone}`),
  );
  return notificationFailed
    ? telegramT(locale, 'rider.phone.saved_notify_failed', { id: saved.id })
    : telegramT(locale, 'rider.phone.saved');
}

export async function submitLanguageChange(context, employee, action, message) {
  const locale = context.locale;
  const campaignMatch = await findMatchingCampaignRecipient(context.adminClient, employee.id, 'language_change');
  const saved = await insertRiderRequest(context.adminClient, {
    employee_id: employee.id,
    request_type: 'language_change',
    description: telegramT(locale, 'rider.language.request_description', { language: action.proposedLanguage }),
    proposed_language: action.proposedLanguage,
    campaign_id: matchedCampaignId(campaignMatch),
    telegram_chat_id: String(context.chatId),
    telegram_message_id: message.message_id,
  });
  if (saved.duplicate) return telegramT(locale, 'rider.request.duplicate_pending');
  if (campaignMatch) await markCampaignRecipientResponded(context.adminClient, campaignMatch.recipientId);
  if (!context.settings.admin_group_id) return telegramT(locale, 'rider.language.saved_no_group', { id: saved.id });
  const notificationFailed = await adminNotificationFailed(
    context,
    saved.id,
    () => notifyProfileFieldAdmin(context, employee, saved.id, '🌐 طلب تغيير لغة جديد', `اللغة الجديدة: ${action.proposedLanguage}`),
  );
  return notificationFailed
    ? telegramT(locale, 'rider.language.saved_notify_failed', { id: saved.id })
    : telegramT(locale, 'rider.language.saved');
}

function documentSize(action) {
  return action.fileSize ?? null;
}

export async function submitDocumentUpdate(context, employee, action, message, requestType) {
  const locale = context.locale;
  const meta = DOCUMENT_SLOT_META[requestType];
  const documentLabel = telegramT(locale, meta.labelKey);
  const campaignMatch = await findMatchingCampaignRecipient(context.adminClient, employee.id, requestType);
  const saved = await insertRiderRequest(context.adminClient, {
    employee_id: employee.id,
    request_type: requestType,
    description: telegramT(locale, 'rider.document.request_description', { document: documentLabel }),
    campaign_id: matchedCampaignId(campaignMatch),
    telegram_chat_id: String(context.chatId),
    telegram_message_id: message.message_id,
    telegram_photo_file_id: action.fileId,
    telegram_document_mime_type: action.mimeType,
    telegram_document_file_size: documentSize(action),
  });
  if (saved.duplicate) return telegramT(locale, 'rider.request.duplicate_pending');
  if (campaignMatch) await markCampaignRecipientResponded(context.adminClient, campaignMatch.recipientId);
  if (!context.settings.admin_group_id) {
    return telegramT(locale, 'rider.document.saved_no_group', { document: documentLabel, id: saved.id });
  }
  const notificationFailed = await adminNotificationFailed(
    context,
    saved.id,
    () => notifyDocumentUpdateAdmin(context, employee, saved.id, meta, action),
  );
  return notificationFailed
    ? telegramT(locale, 'rider.document.saved_notify_failed', { document: documentLabel, id: saved.id })
    : telegramT(locale, 'rider.document.saved', { document: documentLabel });
}

export function documentHelpText(locale, requestType) {
  const meta = DOCUMENT_SLOT_META[requestType];
  return telegramT(locale, 'rider.document.help', {
    document: telegramT(locale, meta.labelKey),
    command: meta.command.slice(1),
  });
}

async function insertRiderRequest(adminClient, requestPayload) {
  const requestResponse = await adminClient.from('telegram_rider_requests').insert(requestPayload).select('id').maybeSingle();
  if (requestResponse.error?.code === '23505') return { duplicate: true, id: null };
  return { duplicate: false, id: throwIfError(requestResponse)?.id ?? null };
}

export async function submitFault(context, employee, action, message) {
  const locale = context.locale;
  const assignment = await readCurrentVehicle(context.adminClient, employee.id);
  if (!assignment?.vehicles) return telegramT(locale, 'rider.fault.no_vehicle');
  const saved = await insertRiderRequest(context.adminClient, {
    employee_id: employee.id,
    vehicle_id: assignment.vehicle_id,
    request_type: 'vehicle_fault',
    description: action.description,
    telegram_chat_id: String(context.chatId),
    telegram_message_id: message.message_id,
    telegram_photo_file_id: action.photoFileId,
  });
  if (saved.duplicate) return telegramT(locale, 'rider.fault.duplicate');
  if (!context.settings.admin_group_id) {
    return telegramT(locale, 'rider.fault.saved_no_group', { id: saved.id });
  }
  const notificationFailed = await adminNotificationFailed(
    context,
    saved.id,
    () => notifyFaultAdmin(context, { employee, assignment, action, requestId: saved.id }),
  );
  return notificationFailed
    ? telegramT(locale, 'rider.fault.saved_notify_failed', { id: saved.id })
    : telegramT(locale, 'rider.fault.saved');
}

export async function submitAttendanceFix(context, employee, action, message) {
  const locale = context.locale;
  if (action.requestedDate > context.today) return telegramT(locale, 'rider.attendance_fix.future_date');
  const saved = await insertRiderRequest(context.adminClient, {
    employee_id: employee.id,
    request_type: 'attendance_correction',
    requested_date: action.requestedDate,
    description: action.description,
    telegram_chat_id: String(context.chatId),
    telegram_message_id: message.message_id,
  });
  if (saved.duplicate) return telegramT(locale, 'rider.attendance_fix.duplicate');
  if (!context.settings.admin_group_id) {
    return telegramT(locale, 'rider.attendance_fix.saved_no_group', { id: saved.id });
  }
  const notificationFailed = await adminNotificationFailed(
    context,
    saved.id,
    () => notifyAttendanceCorrectionAdmin(context, employee, action, saved.id),
  );
  return notificationFailed
    ? telegramT(locale, 'rider.attendance_fix.saved_notify_failed', { id: saved.id })
    : telegramT(locale, 'rider.attendance_fix.saved');
}

export async function submitCheckIn(context, employee, action, message) {
  const locale = context.locale;
  const now = new Date();
  // 24-hour Riyadh wall clock in both locales. `en-GB` is the formatter, not a language
  // choice: it is what produces HH:MM:SS, and the rider is reading digits and colons.
  const timeStr = now.toLocaleTimeString('en-GB', { timeZone: 'Asia/Riyadh', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const requestedDate = action.requestedDate || riyadhDate(now);

  const saved = await insertRiderRequest(context.adminClient, {
    employee_id: employee.id,
    request_type: 'check_in',
    requested_date: requestedDate,
    description: action.description
      ?? telegramT(locale, action.descriptionKey ?? 'rider.check_in.description'),
    telegram_photo_file_id: action.photoFileId || null,
    telegram_chat_id: String(context.chatId),
    telegram_message_id: message?.message_id || 0,
    submitted_at: telegramMessageInstant(message, now),
  });

  if (saved.duplicate) return telegramT(locale, 'rider.check_in.duplicate');

  await adminNotificationFailed(
    context,
    saved.id,
    () => notifyCheckInAdmin(context, { employee, action: { ...action, timeStr, requestedDate }, requestId: saved.id }),
  );

  return telegramT(locale, 'rider.check_in.saved', { time: timeStr });
}

export async function submitCheckOut(context, employee, action, message) {
  const locale = context.locale;
  const now = new Date();
  const timeStr = now.toLocaleTimeString('en-GB', { timeZone: 'Asia/Riyadh', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const requestedDate = action.requestedDate || riyadhDate(now);

  const saved = await insertRiderRequest(context.adminClient, {
    employee_id: employee.id,
    request_type: 'check_out',
    requested_date: requestedDate,
    description: action.description
      ?? telegramT(locale, action.descriptionKey ?? 'rider.check_out.description'),
    telegram_chat_id: String(context.chatId),
    telegram_message_id: message?.message_id || 0,
    submitted_at: telegramMessageInstant(message, now),
  });

  if (saved.duplicate) return telegramT(locale, 'rider.check_out.duplicate');

  await adminNotificationFailed(
    context,
    saved.id,
    () => notifyCheckOutAdmin(context, { employee, action: { ...action, timeStr, requestedDate }, requestId: saved.id }),
  );

  return telegramT(locale, 'rider.check_out.saved', { time: timeStr });
}
