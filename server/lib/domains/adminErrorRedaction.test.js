import assert from 'node:assert/strict';
import test from 'node:test';
import { classifyAdminError } from './admin.js';

test('database errors that merely contain "invalid" or "required" are not echoed', () => {
  for (const message of [
    'invalid input syntax for type uuid: "abc"',
    'null value in column "role" of relation "user_roles" violates not-null constraint; value required',
    'new row for relation "profiles" violates check constraint: name must be unique',
  ]) {
    assert.deepEqual(classifyAdminError(message), { status: 500, safeMessage: 'Internal server error' }, message);
  }
});

test('the handler\'s own refusals keep their message and status', () => {
  for (const message of [
    'Only admins can assign privileged roles',
    'Only admins can modify their own account',
    'Only admins can modify a privileged account',
    'Only Super Admin can modify a Super Admin account',
  ]) {
    assert.deepEqual(classifyAdminError(message), { status: 403, safeMessage: message });
  }
  assert.deepEqual(classifyAdminError('You cannot delete your own account'), {
    status: 400, safeMessage: 'You cannot delete your own account',
  });
  assert.deepEqual(classifyAdminError('Unsupported action'), { status: 400, safeMessage: 'Unsupported action' });
});
