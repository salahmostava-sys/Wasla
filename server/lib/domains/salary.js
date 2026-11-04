/**
 * Salary engine: wraps the three salary RPCs behind one authenticated handler.
 */

import { createRequire } from 'node:module';
import { validateSalaryRequest } from '../requestValidation.js';
import { checkRateLimit } from '../rateLimit.js';
import { beginRequest, requireRecordArray } from './shared.js';

const require = createRequire(import.meta.url);

const {
  requireAuth, getAdminClient, getErrorMessage, logInfo, logError,
} = require('../../../api/_lib.js');

// ─── Salary engine error classifier ──────────────────────────────────────────

function classifySalaryError(message) {
  const clientPhrases = ['Invalid month_year', 'Invalid employee_id', 'Invalid mode', 'No authorization header', 'Not authenticated', 'Method not allowed', 'Only admin/finance'];
  const isAuthz = message.includes('Only admin/finance');
  const isClient = isAuthz || clientPhrases.some(p => message.includes(p));
  if (isAuthz) return 403;
  if (isClient) return 400;
  return 500;
}

// ─── Salary Engine ────────────────────────────────────────────────────────────

async function executeEmployeeMode(adminClient, payload) {
  const { month_year, payment_method, employee_id, manual_deduction, manual_deduction_note } = payload;
  const { data, error } = await adminClient.rpc('calculate_salary_for_employee_month', {
    p_employee_id: employee_id,
    p_month_year: month_year,
    p_payment_method: payment_method || 'cash',
    p_manual_deduction: Number(manual_deduction || 0),
    p_manual_deduction_note: manual_deduction_note ?? null,
  });
  if (error) throw new Error(error.message);
  return { status: 200, data: requireRecordArray(data, 'Salary employee RPC') };
}

async function executeMonthMode(adminClient, payload) {
  const { month_year, payment_method } = payload;
  const { data, error } = await adminClient.rpc('calculate_salary_for_month', {
    p_month_year: month_year,
    p_payment_method: payment_method || 'cash',
  });
  if (error) throw new Error(error.message);
  return { status: 200, data: requireRecordArray(data, 'Salary month RPC') };
}

async function executeMonthPreviewMode(adminClient, payload) {
  const { data, error } = await adminClient.rpc('preview_salary_for_month', {
    p_month_year: payload.month_year,
  });
  if (error) throw new Error(error.message);
  return { status: 200, data: requireRecordArray(data, 'Salary preview RPC') };
}

async function executeSalaryEngineMode(adminClient, payload) {
  if (payload.mode === 'employee') return executeEmployeeMode(adminClient, payload);
  if (payload.mode === 'month') return executeMonthMode(adminClient, payload);
  if (payload.mode === 'month_preview') return executeMonthPreviewMode(adminClient, payload);

  return { status: 400, error: 'Invalid mode. Use "employee", "month", or "month_preview"' };
}

export async function salaryEngineHandler(req, res) {
  const requestId = beginRequest(res);
  try {
    const auth = await requireAuth(req, res);
    if (!auth) return;
    const { user, callerClient } = auth;

    const { data: roleRows, error: roleError } = await callerClient
      .from('user_roles')
      .select('role')
      .eq('user_id', user.id);
    if (roleError) throw new Error(roleError.message);

    const roles = new Set((roleRows ?? []).map(r => r.role));
    if (!roles.has('admin') && !roles.has('finance')) {
      return res.status(403).json({ error: 'Only admin/finance can run salary engine' });
    }

    // The role is only the first gate: the engine writes with the service role, so
    // the explicit salaries permission (preview = view, calculation = edit) has to be
    // checked here, as the database policies do for direct access.
    const validation = validateSalaryRequest(req.body);
    if (!validation.ok) return res.status(400).json({ error: validation.error });
    const payload = validation.value;

    const { data: allowed, error: permError } = await callerClient.rpc('has_permission', {
      p_resource: 'salaries',
      p_action: payload.mode === 'month_preview' ? 'view' : 'edit',
    });
    if (permError) throw new Error(permError.message);
    if (allowed !== true) {
      return res.status(403).json({ error: 'Only admin/finance with the salaries permission can run salary engine' });
    }

    const adminClient = getAdminClient();

    const rl = await checkRateLimit(adminClient, {
      subject: user.id, action: 'salary_engine', limit: 30, windowSeconds: 60,
    });
    if (!rl.allowed) {
      return res.status(429).json({ error: 'Too many requests. Please wait before trying again.' });
    }

    logInfo('Salary engine request accepted', { request_id: requestId, user_id: user.id, mode: payload.mode, month_year: payload.month_year });

    const result = await executeSalaryEngineMode(adminClient, payload);
    if (result.error) return res.status(result.status).json({ error: result.error });
    return res.json({ data: result.data });
  } catch (err) {
    const message = getErrorMessage(err);
    logError('Salary engine failed', { request_id: requestId, error: message });
    const status = classifySalaryError(message);
    const safeMessage = status === 500 ? 'Internal server error' : message;
    return res.status(status).json({ error: safeMessage });
  }
}

