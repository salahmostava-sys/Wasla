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

function linkChallengeError(message, status) {
  return Object.assign(new Error(message), { status });
}

export async function createTelegramLinkChallenge(adminClient, {
  userId, roles, executiveDomains = [], createdBy, now = new Date(), randomBytesImpl = randomBytes,
}) {
  // The code is a bearer credential for the target account: whoever redeems it
  // in Telegram acts as that Wasla user. It is therefore issued only to the
  // account owner — never minted for, and returned about, somebody else.
  if (!userId || !createdBy || String(userId) !== String(createdBy)) {
    throw linkChallengeError('A Telegram link code can only be created for your own Wasla account', 403);
  }
  const requestedRoles = validateRoles(roles);

  // A fresh code must not re-point an already verified link to whichever
  // Telegram account redeems it. An active verified link must be revoked
  // explicitly first (redemption re-checks this at write time as well).
  const existing = await adminClient
    .from('telegram_actor_mappings')
    .select('id, is_active, verified_at')
    .eq('user_id', userId)
    .eq('is_active', true)
    .maybeSingle();
  if (existing.error) throw new Error(existing.error.message);
  if (existing.data?.verified_at) {
    throw linkChallengeError('This Wasla account already has an active Telegram link. Disable it before linking again', 409);
  }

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

  const telegramId = String(telegramUserId);
  const mapping = {
    user_id: challenge.user_id,
    telegram_user_id: telegramId,
    operations_enabled: challenge.requested_roles.includes('operations'),
    executive_enabled: challenge.requested_roles.includes('executive'),
    executive_domains: validateExecutiveDomains(challenge.executive_domains),
    is_active: true,
    verified_at: now.toISOString(),
    created_by: challenge.created_by,
    updated_at: now.toISOString(),
  };

  // createTelegramLinkChallenge refuses while an active verified link exists, but
  // one can be verified between issuing this code and redeeming it. Re-check here,
  // and never upsert blindly: each write below restates its precondition in its
  // own WHERE clause (or relies on the unique constraints), so a link that changes
  // between this read and the write makes the write miss instead of replacing it.
  const current = await adminClient
    .from('telegram_actor_mappings')
    .select('id, telegram_user_id, is_active, verified_at')
    .eq('user_id', challenge.user_id)
    .maybeSingle();
  if (current.error) throw new Error(current.error.message);
  const existing = current.data;
  if (existing?.is_active === true && existing.verified_at && String(existing.telegram_user_id) !== telegramId) {
    return { verified: false, reason: 'wasla_account_already_linked' };
  }

  const columns = 'id, user_id, operations_enabled, executive_enabled, executive_domains, verified_at';
  let mapped;
  if (existing) {
    const guarded = adminClient
      .from('telegram_actor_mappings')
      .update(mapping)
      .eq('user_id', challenge.user_id);
    mapped = await (existing.is_active === true
      ? guarded.eq('telegram_user_id', telegramId) // refresh of the same account only
      : guarded.eq('is_active', false)) // a revoked link, still revoked at write time
      .select(columns)
      .maybeSingle();
  } else {
    mapped = await adminClient.from('telegram_actor_mappings').insert(mapping).select(columns).single();
  }
  if (mapped.error) {
    if (mapped.error.code === '23505') {
      // Either unique key: user_id (a link for this user appeared concurrently) or
      // telegram_user_id (this Telegram account belongs to another Wasla user).
      return {
        verified: false,
        reason: /telegram_actor_mappings_user_id_key/u.test(mapped.error.message ?? '')
          ? 'wasla_account_already_linked'
          : 'telegram_account_already_linked',
      };
    }
    throw new Error(mapped.error.message);
  }
  if (!mapped.data) return { verified: false, reason: 'wasla_account_already_linked' };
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

/**
 * Role-template defaults mirrored from private.role_permission_templates
 * (supabase/migrations/20260813140000_effective_permission_precedence.sql).
 * Only `settings` (admin) is mirrored here, although hasEffectiveWaslaPermission is
 * also asked about `attendance` (rider-request review). The database templates
 * additionally grant attendance.can_edit to admin and hr, so for a user whose only
 * grant is such a template this mirror is stricter than the dashboard database:
 * any module or field not listed falls back to deny, so a missing entry can never
 * grant (fail-closed). Explicit user_permissions rows and Super Admin do apply.
 */
const ROLE_TEMPLATE_DEFAULTS = Object.freeze({
  settings: Object.freeze({
    admin: Object.freeze({ can_view: true, can_edit: true }),
  }),
});

/** private.role_default_permission takes the highest-ranked role, viewer when none. */
const ROLE_PRECEDENCE = Object.freeze(['admin', 'finance', 'hr', 'operations', 'viewer']);
const EFFECTIVE_PERMISSION_FIELDS = new Set(['can_view', 'can_edit']);

/**
 * Effective Wasla permission for `userId`, in the precedence private.has_permission
 * applies: inactive profile → deny; Super Admin → allow; an explicit
 * user_permissions row is authoritative; otherwise the role template.
 *
 * has_permission itself cannot be called here: it evaluates auth.uid(), and a
 * Telegram webhook runs with the service role and no end-user JWT.
 */
export async function hasEffectiveWaslaPermission(adminClient, userId, { key, field } = {}) {
  if (!userId || !key || !EFFECTIVE_PERMISSION_FIELDS.has(field)) return false;

  const profile = await adminClient
    .from('profiles')
    .select('is_active, is_super_admin')
    .eq('id', userId)
    .maybeSingle();
  if (profile.error) throw new Error(profile.error.message);
  if (profile.data?.is_active !== true) return false;
  if (profile.data.is_super_admin === true) return true;

  const explicit = await adminClient
    .from('user_permissions')
    .select('can_view, can_edit')
    .eq('user_id', userId)
    .eq('permission_key', key)
    .maybeSingle();
  if (explicit.error) throw new Error(explicit.error.message);
  if (explicit.data) return explicit.data[field] === true;

  const roles = await adminClient.from('user_roles').select('role').eq('user_id', userId);
  if (roles.error) throw new Error(roles.error.message);
  const held = new Set((roles.data ?? []).map((row) => row?.role));
  const role = ROLE_PRECEDENCE.find((candidate) => held.has(candidate)) ?? 'viewer';
  return ROLE_TEMPLATE_DEFAULTS[key]?.[role]?.[field] === true;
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
