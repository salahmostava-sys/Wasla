/**
 * Admin user management: create / update / delete users and their roles.
 */

import { createRequire } from 'node:module';
import { validateAdminRequest } from '../requestValidation.js';
import { checkRateLimit } from '../rateLimit.js';
import { beginRequest } from './shared.js';

const require = createRequire(import.meta.url);

const {
  requireAuth, getAdminClient, getErrorMessage, logInfo, logError,
} = require('../../../api/_lib.js');

// ─── Admin Update User ────────────────────────────────────────────────────────

async function initializeUserProfile(supabaseAdmin, createdUserId, normalizedEmail, normalizedName, role) {
  const { error: profileError } = await supabaseAdmin.from('profiles')
    .update({ email: normalizedEmail, name: normalizedName, is_active: true })
    .eq('id', createdUserId);
  if (profileError) throw profileError;

  const { error: deleteRoleError } = await supabaseAdmin.from('user_roles').delete().eq('user_id', createdUserId);
  if (deleteRoleError) throw deleteRoleError;
  const { error: insertRoleError } = await supabaseAdmin.from('user_roles')
    .insert({ user_id: createdUserId, role });
  if (insertRoleError) throw insertRoleError;
}

async function createAuthUser(supabaseAdmin, normalizedEmail, normalizedName, password) {
  const { data: createdUser, error: createError } = await supabaseAdmin.auth.admin.createUser({
    email: normalizedEmail, password, email_confirm: true,
    user_metadata: { name: normalizedName },
  });
  if (createError) throw createError;
  const createdUserId = createdUser.user?.id ?? null;
  if (!createdUserId) throw new Error('User creation returned no user id');
  return createdUserId;
}

async function handleCreateUser(supabaseAdmin, { email, password, name, role }) {
  const normalizedEmail = String(email ?? '').trim().toLowerCase();
  const normalizedName = String(name ?? '').trim();

  let createdUserId = null;
  try {
    createdUserId = await createAuthUser(supabaseAdmin, normalizedEmail, normalizedName, password);

    await initializeUserProfile(supabaseAdmin, createdUserId, normalizedEmail, normalizedName, role);
  } catch (err) {
    if (createdUserId) {
      await supabaseAdmin.auth.admin.deleteUser(createdUserId)
        .catch(e => logError('Failed to cleanup partially created user', { error: e.message }));
    }
    throw err;
  }
  return { success: true, user_id: createdUserId };
}

async function handleDeleteUser(supabaseAdmin, user_id, callerId) {
  if (user_id === callerId) throw new Error('You cannot delete your own account');
  const { error } = await supabaseAdmin.auth.admin.deleteUser(user_id);
  if (error) throw error;
  return { success: true };
}

async function handleRevokeSession(supabaseAdmin, user_id) {
  // Auth's signOut takes a logged-in JWT, never a target user UUID.
  const { error } = await supabaseAdmin.rpc('admin_revoke_user_sessions', { p_user_id: user_id });
  if (error) throw error;
  return { success: true };
}

async function handleUpdatePassword(supabaseAdmin, user_id, password) {
  const { error } = await supabaseAdmin.auth.admin.updateUserById(user_id, { password });
  if (error) throw error;
  return { success: true };
}

async function updateAuthLayer(supabaseAdmin, user_id, { email, password }) {
  const authUpdates = {};
  if (email !== undefined) authUpdates.email = email.toLowerCase().trim();
  // '' means "leave the password unchanged"; whitespace-only passwords are
  // rejected by the request schema rather than silently dropped here.
  if (password !== undefined && password !== '') authUpdates.password = password;
  
  if (Object.keys(authUpdates).length === 0) return;

  if (authUpdates.email) authUpdates.email_confirm = true;
  const { error: authError } = await supabaseAdmin.auth.admin.updateUserById(user_id, authUpdates);
  if (authError) throw authError;
}

async function updateProfileLayer(supabaseAdmin, user_id, { email, name, is_active }) {
  const profileUpdates = {};
  if (name !== undefined) profileUpdates.name = name.trim();
  if (email !== undefined) profileUpdates.email = email.toLowerCase().trim();
  if (is_active !== undefined) profileUpdates.is_active = is_active;

  if (Object.keys(profileUpdates).length === 0) return;

  const { error: profileError } = await supabaseAdmin.from('profiles')
    .update(profileUpdates)
    .eq('id', user_id);
  if (profileError) throw profileError;
}

async function updateRoleLayer(supabaseAdmin, user_id, role) {
  if (role === undefined) return;
  const { data: updatedRows, error: roleError } = await supabaseAdmin.from('user_roles')
    .update({ role })
    .eq('user_id', user_id)
    .select('id');
  if (roleError) throw roleError;
  if (updatedRows?.length) return;

  const { error: insertRoleError } = await supabaseAdmin.from('user_roles')
    .insert({ user_id, role });
  if (insertRoleError) throw insertRoleError;
}

async function handleUpdateUser(supabaseAdmin, user_id, { email, password, name, role, is_active }) {
  await updateAuthLayer(supabaseAdmin, user_id, { email, password });
  await updateProfileLayer(supabaseAdmin, user_id, { email, name, is_active });
  await updateRoleLayer(supabaseAdmin, user_id, role);
  return { success: true };
}

async function dispatchAction(supabaseAdmin, normalizedAction, { user_id, password, email, name, role, is_active }, callerId) {
  if (normalizedAction === 'create_user') return handleCreateUser(supabaseAdmin, { email, password, name, role });
  if (normalizedAction === 'update_user') return handleUpdateUser(supabaseAdmin, user_id, { email, password, name, role, is_active });
  if (normalizedAction === 'delete_user') return handleDeleteUser(supabaseAdmin, user_id, callerId);
  if (normalizedAction === 'revoke_session') return handleRevokeSession(supabaseAdmin, user_id);
  if (normalizedAction === 'update_password') return handleUpdatePassword(supabaseAdmin, user_id, password);
  throw new Error('Unsupported action');
}

// Supabase Auth's wording for an e-mail that already has an account. It matched
// none of the client phrases below, so creating a duplicate user surfaced as a
// generic 500 "Internal server error".
const DUPLICATE_EMAIL_PATTERN = /already (?:been )?registered|already exists|email_exists|user_already_exists/iu;
// Refusals this module throws on purpose (see dispatchAction / assertSuperAdminTargetProtected).
const INTENDED_FORBIDDEN_PATTERN = /^(?:Only admins can |Only Super Admin can |Not authenticated)/u;
const INTENDED_CLIENT_MESSAGES = new Set(['You cannot delete your own account', 'Unsupported action']);

export function classifyAdminError(message) {
  if (DUPLICATE_EMAIL_PATTERN.test(message)) {
    return { status: 409, safeMessage: 'A user with this email already exists' };
  }
  // Only this module's own refusals are echoed. Substring matching on words such
  // as "invalid" or "required" also matched PostgREST/Auth error text and sent
  // it to the browser verbatim; those now get the fixed message below and the
  // detail stays in the server log.
  if (INTENDED_FORBIDDEN_PATTERN.test(message)) return { status: 403, safeMessage: message };
  if (INTENDED_CLIENT_MESSAGES.has(message)) return { status: 400, safeMessage: message };
  return { status: 500, safeMessage: 'Internal server error' };
}

// Returns the caller's user-management access level: { allowed, isSuperAdmin, isAdmin }.
// Only Super Admin, or the admin role with settings management access, manages
// other users — the same rule as the user_roles / user_permissions RLS policies
// (supabase/migrations/20261028090100_admin_only_permission_management.sql).
async function resolveUserManagementAccess(callerClient, callerUserId) {
  const { data: profileRow, error: profileError } = await callerClient
    .from('profiles')
    .select('is_super_admin')
    .eq('id', callerUserId)
    .maybeSingle();
  if (profileError) throw new Error(profileError.message);
  if (profileRow?.is_super_admin === true) {
    return { allowed: true, isSuperAdmin: true, isAdmin: false };
  }

  const { data: roleRows, error: roleError } = await callerClient
    .from('user_roles')
    .select('role')
    .eq('user_id', callerUserId);
  if (roleError) throw new Error(roleError.message);
  if (!(roleRows ?? []).some(r => r.role === 'admin')) {
    return { allowed: false, isSuperAdmin: false, isAdmin: false };
  }

  // Effective settings edit, as private.has_settings_management_access decides it:
  // only an explicit row grants it; a missing row denies (no role template).
  const { data: settingsPerm, error: settingsPermError } = await callerClient
    .from('user_permissions')
    .select('can_edit')
    .eq('user_id', callerUserId)
    .eq('permission_key', 'settings')
    .maybeSingle();
  if (settingsPermError) throw new Error(settingsPermError.message);
  const canManageSettings = settingsPerm?.can_edit === true;
  return { allowed: canManageSettings, isSuperAdmin: false, isAdmin: canManageSettings };
}

async function assertSuperAdminTargetProtected(supabaseAdmin, user_id) {
  if (!user_id) return;
  const { data: targetProfile, error } = await supabaseAdmin
    .from('profiles')
    .select('is_super_admin')
    .eq('id', user_id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (targetProfile?.is_super_admin === true) {
    throw new Error('Only Super Admin can modify a Super Admin account');
  }
}

async function targetHoldsAdminRole(supabaseAdmin, user_id) {
  const { data, error } = await supabaseAdmin
    .from('user_roles')
    .select('role')
    .eq('user_id', user_id);
  if (error) throw new Error(error.message);
  return (data ?? []).some(row => row.role === 'admin');
}

// The admin role belongs to Super Admin: a non-Super-Admin caller may not hand
// it out and may not touch an account that holds it. Their own account is the
// exception for name / e-mail / password / sessions, but not for a role change
// or self-deactivation. The edit form re-sends the current role and is_active
// on every save, so an unchanged value passes.
async function assertAdminRoleProtected(supabaseAdmin, { action, user_id, role, is_active }, callerId) {
  if (role === 'admin' && user_id !== callerId) {
    throw new Error('Only Super Admin can assign the admin role');
  }
  if (action === 'create_user') return;
  if (!user_id) return;
  await assertSuperAdminTargetProtected(supabaseAdmin, user_id);

  if (user_id === callerId) {
    if ((role !== undefined && role !== 'admin') || is_active === false) {
      throw new Error('Only Super Admin can change their own role or deactivate themselves');
    }
    return;
  }
  if (await targetHoldsAdminRole(supabaseAdmin, user_id)) {
    throw new Error('Only Super Admin can modify an admin account');
  }
}

export async function adminUpdateUserHandler(req, res) {
  const requestId = beginRequest(res);
  try {
    const auth = await requireAuth(req, res);
    if (!auth) return;
    const { user: callerUser, callerClient } = auth;

    const access = await resolveUserManagementAccess(callerClient, callerUser.id);
    if (!access.allowed) {
      return res.status(403).json({ error: 'Only admins with settings management access can update users' });
    }

    const supabaseAdmin = getAdminClient();

    const rl = await checkRateLimit(supabaseAdmin, {
      subject: callerUser.id, action: 'admin_update_user', limit: 30, windowSeconds: 60,
    });
    if (!rl.allowed) {
      return res.status(429).json({ error: 'Too many requests. Please wait before trying again.' });
    }

    const validation = validateAdminRequest(req.body);
    if (!validation.ok) return res.status(400).json({ error: validation.error });
    const { user_id, password, email, name, role, is_active, action: normalizedAction } = validation.value;

    if (!access.isSuperAdmin) {
      await assertAdminRoleProtected(supabaseAdmin, { action: normalizedAction, user_id, role, is_active }, callerUser.id);
    }

    logInfo('Admin update user request', { request_id: requestId, admin_user_id: callerUser.id, action: normalizedAction });

    const result = await dispatchAction(supabaseAdmin, normalizedAction, { user_id, password, email, name, role, is_active }, callerUser.id);
    return res.json(result);
  } catch (err) {
    const message = getErrorMessage(err);
    logError('Admin update user failed', { request_id: requestId, error: message });
    const { status, safeMessage } = classifyAdminError(message);
    return res.status(status).json({ error: safeMessage });
  }
}

