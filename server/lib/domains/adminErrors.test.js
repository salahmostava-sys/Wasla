import assert from 'node:assert/strict';
import test from 'node:test';
import { classifyAdminError } from './admin.js';
import { validateAdminRequest } from '../requestValidation.js';

test('a duplicate e-mail is a 409 with a clear message, not a generic 500', () => {
  for (const message of [
    'A user with this email address has already been registered',
    'User already registered',
    'email_exists',
  ]) {
    assert.deepEqual(classifyAdminError(message), { status: 409, safeMessage: 'A user with this email already exists' });
  }
  assert.equal(classifyAdminError('connection reset').status, 500);
});

test('whitespace-only passwords are rejected instead of silently ignored', () => {
  const blank = validateAdminRequest({ action: 'update_user', user_id: '7d0a9f3e-2b1c-4d5e-8f60-123456789abc', password: '        ' });
  assert.equal(blank.ok, false);
  const created = validateAdminRequest({ action: 'create_user', email: 'a@b.co', password: '         ', name: 'x' });
  assert.equal(created.ok, false);
  const kept = validateAdminRequest({ action: 'update_user', user_id: '7d0a9f3e-2b1c-4d5e-8f60-123456789abc', password: '' });
  assert.equal(kept.ok, true);
  const real = validateAdminRequest({ action: 'update_password', user_id: '7d0a9f3e-2b1c-4d5e-8f60-123456789abc', password: 'S3cure pass' });
  assert.equal(real.ok, true);
});
