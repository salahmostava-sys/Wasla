/**
 * Salary engine: wraps the three salary RPCs behind one authenticated handler.
 */

import { createRequire } from 'node:module';
import { validateSalaryRequest } from '../requestValidation.js';
import { checkRateLimit } from '../rateLimit.js';
import { beginRequest, requireRecordArray } from './shared.js';
import { callerHasPayrollRole } from './payrollRole.js';

const require = createRequire(import.meta.url);

const {
  requireAuth, getAdminClient, getErrorMessage, logInfo, logError,
} = require('../../../api/_lib.js');

// ─── Salary engine error classifier ──────────────────────────────────────────

const INTENDED_SALARY_FORBIDDEN = new Set([
  'Only admin/finance can run salary engine',
  'Only admin/finance with the salaries permission can run salary engine',
]);

const INTENDED_SALARY_BAD_REQUEST = new Set([
  'Invalid month_year',
  'Invalid employee_id',
  'Invalid mode',
]);

function classifySalaryError(message) {
  if (INTENDED_SALARY_FORBIDDEN.has(message)) return { status: 403, safeMessage: message };
  if (INTENDED_SALARY_BAD_REQUEST.has(message)) return { status: 400, safeMessage: message };
  return { status: 500, safeMessage: 'Internal server error' };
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

function executeSalaryEngineMode(adminClient, payload) {
  if (payload.mode === 'employee') return executeEmployeeMode(adminClient, payload);
  if (payload.mode === 'month') return executeMonthMode(adminClient, payload);
  return executeMonthPreviewMode(adminClient, payload);
}

async function canRunSalaryMode(callerClient, payload) {
  const { data: allowed, error: permError } = await callerClient.rpc('has_permission', {
    p_resource: 'salaries',
    p_action: payload.mode === 'month_preview' ? 'view' : 'edit',
  });
  if (permError) throw new Error(permError.message);
  return allowed;
}

async function runSalaryRequest(res, user, payload, requestId) {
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
}

async function authorizeSalaryRequest(req, res, user, callerClient, requestId) {
  if (!await callerHasPayrollRole(callerClient, user.id)) {
    return res.status(403).json({ error: 'Only admin/finance can run salary engine' });
  }

  // The role is only the first gate: the engine writes with the service role, so
  // the explicit salaries permission (preview = view, calculation = edit) has to be
  // checked here, as the database policies do for direct access.
  const validation = validateSalaryRequest(req.body);
  if (!validation.ok) return res.status(400).json({ error: validation.error });
  const payload = validation.value;

  const allowed = await canRunSalaryMode(callerClient, payload);
  if (allowed !== true) {
    return res.status(403).json({ error: 'Only admin/finance with the salaries permission can run salary engine' });
  }

  return await runSalaryRequest(res, user, payload, requestId);
}

export async function salaryEngineHandler(req, res) {
  const requestId = beginRequest(res);
  try {
    const auth = await requireAuth(req, res);
    if (!auth) return undefined;
    const { user, callerClient } = auth;

    return await authorizeSalaryRequest(req, res, user, callerClient, requestId);
  } catch (err) {
    const message = getErrorMessage(err);
    logError('Salary engine failed', { request_id: requestId, error: message });
    const { status, safeMessage } = classifySalaryError(message);
    return res.status(status).json({ error: safeMessage });
  }
}

