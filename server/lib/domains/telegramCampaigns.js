/**
 * T3: data-update campaigns.
 *
 * A campaign is a targeting/tracking layer over the existing rider-request
 * pipeline (telegram_rider_requests + resolve_telegram_rider_request), not a
 * second approval engine. Creating and sending a campaign never touches
 * employees directly — it only decides who gets asked and delivers the ask;
 * every response is an ordinary request a human still has to approve.
 */

import { createRequire } from 'node:module';
import { telegramT } from '../telegram/core/i18n.js';
import { resolveTelegramLocale } from '../telegram/core/locale.js';
import { writeTelegramAdminAudit } from '../telegram/audit.js';
import { isAmbiguousTelegramError } from '../telegram/core/client.js';
import {
  BATCH_SEND_CONCURRENCY,
  isTelegramAudienceEligible,
  mapWithConcurrency,
  readTelegramAudienceRows,
  uniqueEmployeeIds,
} from '../telegram/outbound/audience.js';
import { postTelegramMessage } from '../telegram/outbound/notificationLog.js';
import { TelegramRequestError } from '../telegram/outbound/requestError.js';

const require = createRequire(import.meta.url);
const { logError } = require('../../../api/_lib.js');

// Mirrors the CHECK constraints on telegram_data_campaigns — validated again
// here so a bad request never reaches the database expecting the constraint
// alone to catch it.
const ALLOWED_CAMPAIGN_FIELDS = ['name', 'phone', 'language', 'iban'];
const ALLOWED_CAMPAIGN_DOCUMENTS = ['id', 'iqama', 'license', 'personal'];

const CAMPAIGN_FIELD_KEYS = {
  name: 'rider.campaign.field.name',
  phone: 'rider.campaign.field.phone',
  language: 'rider.campaign.field.language',
  iban: 'rider.campaign.field.iban',
};
const CAMPAIGN_DOCUMENT_KEYS = {
  id: 'rider.doc.id_document',
  iqama: 'rider.doc.residency',
  license: 'rider.doc.license',
  personal: 'rider.doc.personal',
};

const FIELD_KEY_BY_REQUEST_TYPE = {
  name_change: 'name', phone_change: 'phone', language_change: 'language', iban_update: 'iban',
};
const DOCUMENT_KEY_BY_REQUEST_TYPE = {
  document_update_id: 'id',
  document_update_iqama: 'iqama',
  document_update_license: 'license',
  document_update_personal: 'personal',
};

function sanitizeAllowlist(values, allowed) {
  if (!Array.isArray(values)) return [];
  const allowedSet = new Set(allowed);
  return [...new Set(values.filter((value) => allowedSet.has(value)))];
}

async function listCampaigns(adminClient) {
  const { data, error } = await adminClient
    .from('telegram_data_campaigns')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) throw new Error(error.message);
  return data ?? [];
}

/** Best-effort removal of a campaign whose recipients could not be created. */
async function deleteOrphanCampaign(adminClient, campaignId) {
  try {
    // Query builders only run when awaited; supabase reports failures in { error }.
    const { error } = await adminClient.from('telegram_data_campaigns').delete().eq('id', campaignId);
    if (error) logError('Campaign orphan cleanup failed', { campaign_id: campaignId, error: error.message });
  } catch (error) {
    // The original failure is the one worth reporting; keep the cleanup failure traceable.
    logError('Campaign orphan cleanup failed', { campaign_id: campaignId, error: error instanceof Error ? error.message : String(error) });
  }
}

function campaignRequirements(request) {
  const requestedFields = sanitizeAllowlist(request.requested_fields, ALLOWED_CAMPAIGN_FIELDS);
  const requestedDocuments = sanitizeAllowlist(request.requested_documents, ALLOWED_CAMPAIGN_DOCUMENTS);
  if (requestedFields.length === 0 && requestedDocuments.length === 0) {
    throw new TelegramRequestError('Select at least one field or document to request', 400);
  }
  return { requestedFields, requestedDocuments };
}

function campaignAudience(request) {
  if (request.target_mode !== 'selected') return { targetMode: 'all', requestedEmployeeIds: null };
  const requestedEmployeeIds = uniqueEmployeeIds(request.employee_ids ?? []);
  if (!requestedEmployeeIds?.length) {
    throw new TelegramRequestError('Select at least one rider to target', 400);
  }
  return { targetMode: 'selected', requestedEmployeeIds };
}

async function insertRecipients(adminClient, campaign, eligible) {
  if (eligible.length > 0) {
    const { error: recipientsError } = await adminClient
      .from('telegram_campaign_recipients')
      .insert(eligible.map((employee) => ({ campaign_id: campaign.id, employee_id: employee.id })));
    if (recipientsError) throw new Error(recipientsError.message);
  }
}

/**
 * Creates a campaign and its recipient rows.
 *
 * Targeting is resolved and stored NOW, not re-evaluated at send time: the
 * admin previewed a specific audience, and eligibility can change between
 * creation and sending (a rider goes inactive, unlinks). `sendCampaign` still
 * re-checks eligibility per recipient before sending, so a since-ineligible
 * rider is skipped, not silently sent to.
 */
async function createCampaign(adminClient, request, context) {
  const { requestedFields, requestedDocuments } = campaignRequirements(request);

  const { targetMode, requestedEmployeeIds } = campaignAudience(request);

  const { data: campaign, error: insertError } = await adminClient
    .from('telegram_data_campaigns')
    .insert({
      title: request.title,
      requested_fields: requestedFields,
      requested_documents: requestedDocuments,
      target_mode: targetMode,
      created_by: context.actorUserId,
    })
    .select('*')
    .single();
  if (insertError) throw new Error(insertError.message);

  let rows = [];
  let eligible = [];
  try {
    rows = await readTelegramAudienceRows(adminClient, requestedEmployeeIds);
    eligible = rows.filter(isTelegramAudienceEligible);

    await insertRecipients(adminClient, campaign, eligible);
  } catch (error) {
    await deleteOrphanCampaign(adminClient, campaign.id);
    throw error;
  }

  return { campaign, targeted: rows.length, eligible: eligible.length };
}

function campaignMessageFor(campaign, locale) {
  const lines = [telegramT(locale, 'rider.campaign.title'), '', telegramT(locale, 'rider.campaign.intro')];
  for (const field of campaign.requested_fields ?? []) {
    const key = CAMPAIGN_FIELD_KEYS[field];
    if (key) lines.push(`• ${telegramT(locale, key)}`);
  }
  for (const doc of campaign.requested_documents ?? []) {
    const key = CAMPAIGN_DOCUMENT_KEYS[doc];
    if (key) lines.push(`• ${telegramT(locale, key)}`);
  }
  lines.push('', telegramT(locale, 'rider.campaign.cta'));
  return lines.join('\n');
}

/**
 * Atomically claims one recipient row before any Telegram call is made.
 *
 * The row already exists (created at campaign_create time), so the claim is a
 * conditional UPDATE rather than the insert-into-unique-index pattern used by
 * telegram_notification_logs / telegram_salary_slip_deliveries — but it is the
 * same principle: the database, not application code, decides who wins. Two
 * concurrent `campaign_send` calls can both read this recipient while it is
 * still 'pending', but only one UPDATE ... WHERE delivery_status = 'pending'
 * can actually move it to 'sending' — Postgres serializes the two statements
 * on the row lock, and the loser's WHERE clause no longer matches once the
 * winner has committed. The loser gets `null` back and never calls Telegram.
 */
async function claimCampaignRecipient(adminClient, recipientId) {
  const { data, error } = await adminClient
    .from('telegram_campaign_recipients')
    .update({ delivery_status: 'sending' })
    .eq('id', recipientId)
    .eq('delivery_status', 'pending')
    .select('id')
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data?.id ?? null;
}

async function updateCampaignRow(adminClient, campaignId, values) {
  const { error } = await adminClient.from('telegram_data_campaigns').update(values).eq('id', campaignId);
  if (error) throw new Error(error.message);
}

async function updateCampaignRecipientRow(adminClient, recipientId, values) {
  const { error } = await adminClient.from('telegram_campaign_recipients').update(values).eq('id', recipientId);
  if (error) throw new Error(error.message);
}

async function sendCampaignToRecipient(adminClient, settings, campaign, recipient, employee) {
  const claimedId = await claimCampaignRecipient(adminClient, recipient.id);
  if (claimedId === null) {
    // Lost the race to another concurrent campaign_send call (or the recipient
    // is no longer pending for some other reason) — never call Telegram for it.
    return { outcome: 'skipped', reason: 'claimed_elsewhere' };
  }

  const locale = resolveTelegramLocale({ employeePreferredLanguage: employee.preferred_language });
  const delivery = {
    chatId: employee.telegram_chat_id,
    text: campaignMessageFor(campaign, locale),
    employeeId: employee.id,
    messageType: 'data_update_campaign',
    notificationDate: null,
  };
  try {
    const result = await postTelegramMessage(settings.bot_token, delivery);
    await updateCampaignRecipientRow(adminClient, recipient.id, {
      delivery_status: 'sent', delivered_at: new Date().toISOString(),
    });
    return { outcome: 'sent', unformatted: result.unformatted === true };
  } catch (error) {
    if (isAmbiguousTelegramError(error)) {
      // Keep `sending`: campaign_send only claims `pending`, so neither a later
      // batch invocation nor a concurrent worker can duplicate this send.
      await updateCampaignRecipientRow(adminClient, recipient.id, {
        error_message: 'delivery_state_unknown',
      });
      logError('Campaign delivery outcome is ambiguous', {
        campaign_id: campaign.id,
        employee_id: employee.id,
      });
      return { outcome: 'failed' };
    }
    const message = error?.message ?? String(error);
    // 'failed' drops the recipient out of 'sending', so it never gets stuck
    // claimed-forever over an ordinary send failure. A future campaign_send
    // call only ever re-selects 'pending' rows, so retrying a failure is a
    // deliberate, explicit action (not automatic) — same as salary-slip resend.
    await updateCampaignRecipientRow(adminClient, recipient.id, {
      delivery_status: 'failed', error_message: message.slice(0, 300),
    });
    logError('Campaign send failed', { campaign_id: campaign.id, employee_id: employee.id, error: message });
    return { outcome: 'failed' };
  }
}

/**
 * Delivers a campaign to every still-pending recipient, bounded exactly like
 * every other Telegram batch send in this codebase (mapWithConcurrency /
 * BATCH_SEND_CONCURRENCY). No fake 100% — every recipient ends in sent, failed
 * or skipped, and the counts always add up to how many were pending.
 */
async function sendCampaign(adminClient, settings, request, context) {
  if (!settings?.bot_token) throw new TelegramRequestError('Telegram bot token is not configured', 503);
  if (!settings.enabled) throw new TelegramRequestError('Telegram notifications are disabled', 409);

  const { data: campaign, error: campaignError } = await adminClient
    .from('telegram_data_campaigns')
    .select('*')
    .eq('id', request.campaign_id)
    .maybeSingle();
  if (campaignError) throw new Error(campaignError.message);
  if (!campaign) throw new TelegramRequestError('Campaign not found', 404);
  if (campaign.status === 'completed' || campaign.status === 'cancelled') {
    throw new TelegramRequestError('This campaign has already finished', 409);
  }

  const { data: recipients, error: recipientsError } = await adminClient
    .from('telegram_campaign_recipients')
    .select('id, employee_id')
    .eq('campaign_id', campaign.id)
    .eq('delivery_status', 'pending');
  if (recipientsError) throw new Error(recipientsError.message);

  await updateCampaignRow(adminClient, campaign.id, {
    status: 'sending', started_at: campaign.started_at ?? new Date().toISOString(),
  });

  const employeeIds = (recipients ?? []).map((row) => row.employee_id);
  const employees = employeeIds.length ? await readTelegramAudienceRows(adminClient, employeeIds) : [];
  const employeeById = new Map(employees.map((employee) => [employee.id, employee]));

  const outcomes = await mapWithConcurrency(recipients ?? [], BATCH_SEND_CONCURRENCY, async (recipient) => {
    const employee = employeeById.get(recipient.employee_id);
    if (!employee || !isTelegramAudienceEligible(employee)) {
      const skipRes = await adminClient
        .from('telegram_campaign_recipients')
        .update({ delivery_status: 'skipped', skip_reason: !employee ? 'unknown_employee' : 'not_eligible' })
        .eq('id', recipient.id)
        .eq('delivery_status', 'pending');
      if (skipRes.error) throw new Error(skipRes.error.message);
      return { outcome: 'skipped' };
    }
    return sendCampaignToRecipient(adminClient, settings, campaign, recipient, employee);
  });

  await updateCampaignRow(adminClient, campaign.id, {
    status: 'completed', completed_at: new Date().toISOString(),
  });

  const summary = {
    campaign_id: campaign.id,
    sent: outcomes.filter((outcome) => outcome?.outcome === 'sent').length,
    failed: outcomes.filter((outcome) => outcome?.outcome === 'failed').length,
    skipped: outcomes.filter((outcome) => outcome?.outcome === 'skipped').length,
  };
  await writeTelegramAdminAudit(adminClient, {
    actorUserId: context.actorUserId,
    action: 'telegram_campaign_delivery_completed',
    tableName: 'telegram_data_campaigns',
    recordId: campaign.id,
    meta: { sent: summary.sent, failed: summary.failed, skipped: summary.skipped },
  });
  return summary;
}

function countBy(rows, field) {
  return (rows ?? []).reduce((counts, row) => {
    counts[row[field]] = (counts[row[field]] ?? 0) + 1;
    return counts;
  }, {});
}

/** targeted / delivered / failed / pending-response / submitted / approved / rejected. */
async function readCampaignProgress(adminClient, request) {
  const { data: campaign, error: campaignError } = await adminClient
    .from('telegram_data_campaigns')
    .select('*')
    .eq('id', request.campaign_id)
    .maybeSingle();
  if (campaignError) throw new Error(campaignError.message);
  if (!campaign) throw new TelegramRequestError('Campaign not found', 404);

  const { data: recipients, error: recipientsError } = await adminClient
    .from('telegram_campaign_recipients')
    .select('delivery_status, responded_at')
    .eq('campaign_id', campaign.id);
  if (recipientsError) throw new Error(recipientsError.message);

  const { data: responses, error: responsesError } = await adminClient
    .from('telegram_rider_requests')
    .select('status')
    .eq('campaign_id', campaign.id);
  if (responsesError) throw new Error(responsesError.message);

  return {
    campaign,
    targeted: recipients?.length ?? 0,
    delivery: countBy(recipients, 'delivery_status'),
    responded: (recipients ?? []).filter((row) => row.responded_at).length,
    responses: countBy(responses, 'status'),
  };
}

export async function executeTelegramCampaignAction(adminClient, settings, request, context) {
  if (request.action === 'campaign_list') return listCampaigns(adminClient);
  if (request.action === 'campaign_create') return createCampaign(adminClient, request, context);
  if (request.action === 'campaign_send') return sendCampaign(adminClient, settings, request, context);
  if (request.action === 'campaign_progress') return readCampaignProgress(adminClient, request);
  throw new TelegramRequestError('Unknown campaign action', 400);
}

function campaignReference(match) {
  return match ? { recipientId: match.id, campaignId: match.campaign_id } : null;
}

function campaignRequests(campaign, fieldKey, documentKey) {
  if (fieldKey) return (campaign.requested_fields ?? []).includes(fieldKey);
  return (campaign.requested_documents ?? []).includes(documentKey);
}

/**
 * Best-effort campaign attribution for a rider's own submission.
 *
 * No conversation state exists in this bot (see telegram/rider/conversation.js) —
 * every rider flow is one stateless message — so there is no session to
 * remember "this rider is mid-campaign-response". Instead: if this rider has an
 * un-responded recipient row for an active campaign that actually asked for
 * this exact field/document, the new request is tagged with that campaign and
 * the recipient row is marked responded. A rider who submits the same field
 * unprompted (no matching campaign) simply gets campaign_id = null, exactly as
 * before T3 — this never blocks or changes the approval pipeline, it only
 * improves the campaign progress view. Any failure here is swallowed: a
 * tracking miss must never block a rider's real request.
 */
/** Read-only lookup for an active campaign recipient matching this rider submission. */
export async function findMatchingCampaignRecipient(adminClient, employeeId, requestType) {
  const fieldKey = FIELD_KEY_BY_REQUEST_TYPE[requestType];
  const documentKey = DOCUMENT_KEY_BY_REQUEST_TYPE[requestType];
  if (![fieldKey, documentKey].some(Boolean)) return null;

  try {
    const { data: recipients, error } = await adminClient
      .from('telegram_campaign_recipients')
      .select('id, campaign_id, telegram_data_campaigns(requested_fields, requested_documents, status)')
      .eq('employee_id', employeeId)
      .is('responded_at', null)
      .order('created_at', { ascending: false });
    if (error || !recipients) return null;

    const match = recipients.find((recipient) => {
      const campaign = recipient.telegram_data_campaigns;
      if (!campaign || !['sending', 'completed'].includes(campaign.status)) return false;
      return campaignRequests(campaign, fieldKey, documentKey);
    });
    return campaignReference(match);
  } catch {
    return null;
  }
}

/** Marks a matched campaign recipient as responded AFTER the rider request is persisted. */
export async function markCampaignRecipientResponded(adminClient, recipientId) {
  if (!recipientId) return;
  try {
    await adminClient
      .from('telegram_campaign_recipients')
      .update({ responded_at: new Date().toISOString() })
      .eq('id', recipientId)
      .is('responded_at', null);
  } catch {
    // Best-effort tracking must never fail an already-saved rider request.
  }
}

export async function attributeCampaignResponse(adminClient, employeeId, requestType) {
  const match = await findMatchingCampaignRecipient(adminClient, employeeId, requestType);
  if (!match) return null;
  await markCampaignRecipientResponded(adminClient, match.recipientId);
  return match.campaignId;
}
