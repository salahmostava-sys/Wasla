import { createHash, randomBytes } from 'node:crypto';

export const EXECUTIVE_DOMAINS = Object.freeze([
  'executive.workforce',
  'executive.operations',
  'executive.fleet',
  'executive.compliance',
  'executive.requests',
  'executive.summary',
  'executive.finance',
  'executive.finance.payroll',
]);

const EXECUTIVE_DOMAIN_SET = new Set(EXECUTIVE_DOMAINS);
const LINK_ROLES = new Set(['operations', 'executive']);

const CAPABILITY_PERMISSIONS = Object.freeze([
  ['operations.requests.iban.review', { key: 'settings', field: 'can_edit' }],
  ['operations.riders', { key: 'employees', field: 'can_view' }],
  ['operations.attendance', { key: 'attendance', field: 'can_view' }],
  ['operations.orders', { key: 'orders', field: 'can_view' }],
  ['operations.vehicles', { key: 'vehicles', field: 'can_view' }],
  ['operations.maintenance', { key: 'maintenance', field: 'can_view' }],
  ['operations.violations', { key: 'violation_resolver', field: 'can_view' }],
  ['operations.documents', { key: 'employees', field: 'can_view' }],
  ['operations.expiries', { key: 'alerts', field: 'can_view' }],
  ['operations.requests', { key: 'settings', field: 'can_view' }],
  ['operations.summary', { key: 'dashboard', field: 'can_view' }],
  ['operations.alerts', { key: 'alerts', field: 'can_view' }],
  ['executive.finance.payroll', { key: 'salaries', field: 'can_view' }],
  ['executive.workforce', { key: 'employees', field: 'can_view' }],
  ['executive.operations', { key: 'dashboard', field: 'can_view' }],
  ['executive.fleet', { key: 'vehicle_report', field: 'can_view' }],
  ['executive.compliance', { key: 'alerts', field: 'can_view' }],
  ['executive.requests', { key: 'settings', field: 'can_view' }],
  ['executive.summary', { key: 'dashboard', field: 'can_view' }],
  ['executive.finance', { key: 'finance', field: 'can_view' }],
]);

export function hashTelegramLinkCode(code) {
  return createHash('sha256').update(String(code).trim().toUpperCase(), 'utf8').digest('hex');
}

export function validateExecutiveDomains(domains = []) {
  if (!Array.isArray(domains)) throw new TypeError('Invalid executive domain list');
  const normalized = [...new Set(domains.map((domain) => String(domain).trim().toLowerCase()))];
  if (normalized.some((domain) => !EXECUTIVE_DOMAIN_SET.has(domain))) {
    throw new TypeError('Invalid executive domain');
  }
  return normalized;
}

export function permissionForTelegramCapability(capability) {
  const normalized = String(capability ?? '').trim().toLowerCase();
  const match = CAPABILITY_PERMISSIONS.find(([prefix]) => (
    normalized === prefix || normalized.startsWith(`${prefix}.`)
  ));
  return match ? { ...match[1] } : null;
}

function validateRoles(roles) {
  if (!Array.isArray(roles) || roles.length === 0 || roles.some((role) => !LINK_ROLES.has(role))) {
    throw new TypeError('Invalid Telegram actor roles');
  }
  return [...new Set(roles)];
}

export async function createTelegramLinkChallenge(adminClient, {
  userId, roles, executiveDomains = [], createdBy, now = new Date(), randomBytesImpl = randomBytes,
}) {
  const requestedRoles = validateRoles(roles);
  const domains = requestedRoles.includes('executive')
    ? validateExecutiveDomains(executiveDomains)
    : [];
  const code = randomBytesImpl(5).toString('hex').toUpperCase();
  const codeHash = hashTelegramLinkCode(code);
  const createdAt = now.toISOString();
  const expiresAt = new Date(now.getTime() + 10 * 60 * 1000).toISOString();

  const retired = await adminClient
    .from('telegram_link_challenges')
    .update({ used_at: createdAt })
    .eq('user_id', userId)
    .is('used_at', null);
  if (retired.error) throw new Error(retired.error.message);

  const { data, error } = await adminClient.from('telegram_link_challenges').insert({
    user_id: userId,
    code_hash: codeHash,
    requested_roles: requestedRoles,
    executive_domains: domains,
    expires_at: expiresAt,
    created_by: createdBy,
    created_at: createdAt,
  }).select('id, expires_at').single();
  if (error) throw new Error(error.message);
  const audit = await adminClient.from('admin_action_log').insert({
    user_id: createdBy,
    action: 'telegram_actor_link_created',
    table_name: 'telegram_link_challenges',
    record_id: data.id,
    meta: { target_user_id: userId, roles: requestedRoles, executive_domains: domains, expires_at: data.expires_at },
  });
  if (audit.error) throw new Error(audit.error.message);
  return { challenge_id: data.id, code, expires_at: data.expires_at };
}

export async function verifyTelegramLinkChallenge(adminClient, {
  code, telegramUserId, now = new Date(), botRole,
}) {
  const codeHash = hashTelegramLinkCode(code);
  const { data: claimed, error } = await adminClient.rpc('claim_telegram_link_challenge', {
    p_code_hash: codeHash,
    p_bot_role: botRole,
    p_used_at: now.toISOString(),
  });
  if (error) throw new Error(error.message);
  const challenge = Array.isArray(claimed) ? claimed[0] : claimed;
  if (!challenge) return { verified: false, reason: 'invalid_expired_or_wrong_role' };

  const mapping = {
    user_id: challenge.user_id,
    telegram_user_id: String(telegramUserId),
    operations_enabled: challenge.requested_roles.includes('operations'),
    executive_enabled: challenge.requested_roles.includes('executive'),
    executive_domains: validateExecutiveDomains(challenge.executive_domains),
    is_active: true,
    verified_at: now.toISOString(),
    created_by: challenge.created_by,
    updated_at: now.toISOString(),
  };
  const mapped = await adminClient
    .from('telegram_actor_mappings')
    .upsert(mapping, { onConflict: 'user_id' })
    .select('id, user_id, operations_enabled, executive_enabled, executive_domains, verified_at')
    .single();
  if (mapped.error) {
    if (mapped.error.code === '23505') return { verified: false, reason: 'telegram_account_already_linked' };
    throw new Error(mapped.error.message);
  }
  const audit = await adminClient.from('admin_action_log').insert({
    user_id: challenge.created_by,
    action: 'telegram_actor_link_verified',
    table_name: 'telegram_actor_mappings',
    record_id: mapped.data.id,
    meta: { target_user_id: challenge.user_id, roles: challenge.requested_roles },
  });
  if (audit.error) throw new Error(audit.error.message);
  return { verified: true, mapping: mapped.data };
}

export function telegramLinkCodeFromText(text) {
  const match = /^\/link(?:@\w+)?\s+([A-F0-9-]{6,24})$/iu.exec(String(text ?? '').trim());
  return match?.[1]?.replaceAll('-', '').toUpperCase() ?? null;
}

export async function resolveTelegramActor(adminClient, telegramUserId, { role, capability } = {}) {
  const { data: mapping, error: mappingError } = await adminClient
    .from('telegram_actor_mappings')
    .select('id, user_id, telegram_user_id, operations_enabled, executive_enabled, executive_domains, is_active, verified_at')
    .eq('telegram_user_id', String(telegramUserId))
    .eq('is_active', true)
    .maybeSingle();
  if (mappingError) throw new Error(mappingError.message);
  if (!mapping?.verified_at) return null;
  if (role === 'operations' && !mapping.operations_enabled) return null;
  if (role === 'executive' && !mapping.executive_enabled) return null;

  const { data: profile, error: profileError } = await adminClient
    .from('profiles')
    .select('id, name, is_active')
    .eq('id', mapping.user_id)
    .maybeSingle();
  if (profileError) throw new Error(profileError.message);
  if (!profile) return null;

  const permissionSpec = permissionForTelegramCapability(capability);
  let permitted = false;
  if (permissionSpec) {
    const permissionResult = await adminClient
      .from('user_permissions')
      .select('can_view, can_edit')
      .eq('user_id', mapping.user_id)
      .eq('permission_key', permissionSpec.key)
      .maybeSingle();
    if (permissionResult.error) throw new Error(permissionResult.error.message);
    permitted = permissionResult.data?.[permissionSpec.field] === true;
  }

  return {
    userId: mapping.user_id,
    name: profile.name ?? null,
    isActive: profile.is_active === true && mapping.is_active === true,
    capabilities: permitted ? [capability] : [],
    executiveAccessEnabled: mapping.executive_enabled === true,
    allowedDomains: mapping.executive_domains ?? [],
    telegramUserId: String(mapping.telegram_user_id),
  };
}
