import { format } from 'date-fns';
import { describe, expect, it } from 'vitest';
import {
  type AuditLog,
  allChangedEntries,
  avatarChar,
  buildChangeSummary,
  changedEntries,
  collectAuditReferenceIds,
  displayName,
  fieldLabel,
  getActionColor,
  hasPayload,
  isAuditActionFilter,
  isAuditTableFilter,
  isRecordValue,
  payloadEntries,
  resolveUserLabel,
  toReadableValue,
  toShortText,
  visibleEntries,
} from './activityLog';

const log = (overrides: Partial<AuditLog> = {}): AuditLog => ({
  id: 'l1',
  table_name: 'employees',
  action: 'UPDATE',
  user_id: 'u1',
  record_id: 'r1',
  old_value: null,
  new_value: null,
  created_at: '2026-03-01T10:00:00Z',
  ...overrides,
});

describe('getActionColor', () => {
  it('uses the exact color for a known action', () => {
    expect(getActionColor('INSERT')).toContain('success');
    expect(getActionColor('DELETE')).toContain('destructive');
  });

  it('infers delete/create colors from a dotted action suffix', () => {
    expect(getActionColor('vehicles.delete')).toContain('destructive');
    expect(getActionColor('vehicles.create')).toContain('success');
  });

  it('infers the update color from update/change/reset substrings', () => {
    expect(getActionColor('users.role_change')).toContain('warning');
    expect(getActionColor('permissions.reset_to_role_defaults')).toContain('warning');
  });

  it('falls back to the primary color for an unrecognised action', () => {
    expect(getActionColor('something.unknown')).toContain('primary');
  });
});

describe('isAuditActionFilter / isAuditTableFilter', () => {
  it('accepts "all" and any known key', () => {
    expect(isAuditActionFilter('all')).toBe(true);
    expect(isAuditActionFilter('INSERT')).toBe(true);
    expect(isAuditTableFilter('all')).toBe(true);
    expect(isAuditTableFilter('employees')).toBe(true);
  });

  it('rejects an unknown key or a non-string, so a stale persisted filter cannot slip through', () => {
    expect(isAuditActionFilter('not_a_real_action')).toBe(false);
    expect(isAuditActionFilter(42)).toBe(false);
    expect(isAuditTableFilter('not_a_real_table')).toBe(false);
  });
});

describe('toShortText', () => {
  it('renders null/undefined as an em dash', () => {
    expect(toShortText(null)).toBe('—');
    expect(toShortText(undefined)).toBe('—');
  });

  it('passes a short string through unchanged', () => {
    expect(toShortText('hello')).toBe('hello');
  });

  it('truncates a string past 60 characters with an ellipsis', () => {
    const long = 'x'.repeat(80);
    const result = toShortText(long);
    expect(result).toHaveLength(61); // 60 chars + ellipsis
    expect(result.endsWith('…')).toBe(true);
  });

  it('stringifies a non-string value', () => {
    expect(toShortText(42)).toBe('42');
    expect(toShortText({ a: 1 })).toBe('{"a":1}');
  });
});

describe('isRecordValue', () => {
  it('accepts a plain object', () => {
    expect(isRecordValue({ a: 1 })).toBe(true);
  });

  it('rejects an array, null, and primitives', () => {
    expect(isRecordValue([1, 2])).toBe(false);
    expect(isRecordValue(null)).toBe(false);
    expect(isRecordValue('x')).toBe(false);
    expect(isRecordValue(42)).toBe(false);
  });
});

describe('toReadableValue', () => {
  it('renders an empty value as "غير محدد"', () => {
    expect(toReadableValue('any_key', null)).toBe('غير محدد');
    expect(toReadableValue('any_key', undefined)).toBe('غير محدد');
    expect(toReadableValue('any_key', '')).toBe('غير محدد');
  });

  it('renders a boolean as نعم/لا', () => {
    expect(toReadableValue('is_active', true)).toBe('نعم');
    expect(toReadableValue('is_active', false)).toBe('لا');
  });

  it('formats a number with thousands separators', () => {
    expect(toReadableValue('amount', 1234)).toBe('1,234');
  });

  it('resolves an *_id field through referenceLabels when a match exists', () => {
    const result = toReadableValue('employee_id', 'emp-1', { 'emp-1': 'Ahmed Ali' });
    expect(result).toBe('Ahmed Ali');
  });

  it('falls back to the raw id string when no reference label matches', () => {
    expect(toReadableValue('employee_id', 'emp-unknown', {})).toBe('emp-unknown');
  });

  it('formats an ISO timestamp string as a readable date/time in local time', () => {
    const iso = '2026-03-01T10:30:00Z';
    expect(toReadableValue('created_at', iso)).toBe(format(new Date(iso), 'yyyy-MM-dd HH:mm'));
  });

  it('passes a plain non-timestamp string through unchanged', () => {
    expect(toReadableValue('name', 'Ahmed')).toBe('Ahmed');
  });

  it('pretty-prints an object value as JSON', () => {
    expect(toReadableValue('meta', { a: 1 })).toBe(JSON.stringify({ a: 1 }, null, 2));
  });
});

describe('visibleEntries', () => {
  it('drops technical fields but keeps everything else', () => {
    const entries = visibleEntries({ id: '1', created_at: 'x', name: 'Ahmed', salary: 5000 });
    expect(entries).toEqual([['name', 'Ahmed'], ['salary', 5000]]);
  });
});

describe('fieldLabel', () => {
  it('returns the Arabic label for a known field', () => {
    expect(fieldLabel('employee_id')).toBe('اسم الموظف');
  });

  it('falls back to a humanised key (underscores to spaces) for an unknown field', () => {
    expect(fieldLabel('some_unmapped_field')).toBe('some unmapped field');
  });
});

describe('collectAuditReferenceIds', () => {
  const validUuid = '11111111-1111-1111-1111-111111111111';

  it('collects UUID-shaped employee_id and app_id from both old and new values', () => {
    const logs: AuditLog[] = [
      log({ old_value: { employee_id: validUuid }, new_value: { app_id: validUuid } }),
    ];
    const { employeeIds, appIds } = collectAuditReferenceIds(logs);
    expect(employeeIds).toEqual([validUuid]);
    expect(appIds).toEqual([validUuid]);
  });

  it('ignores a non-UUID value even if the key looks right, so a human-typed name never gets a fake lookup', () => {
    const logs: AuditLog[] = [log({ new_value: { employee_id: 'not-a-uuid' } })];
    expect(collectAuditReferenceIds(logs).employeeIds).toEqual([]);
  });

  it('de-duplicates the same id seen across multiple logs', () => {
    const logs: AuditLog[] = [
      log({ new_value: { employee_id: validUuid } }),
      log({ old_value: { employee_id: validUuid } }),
    ];
    expect(collectAuditReferenceIds(logs).employeeIds).toEqual([validUuid]);
  });

  it('returns empty arrays when no log carries a payload', () => {
    expect(collectAuditReferenceIds([log()])).toEqual({ employeeIds: [], appIds: [] });
  });
});

describe('changedEntries / allChangedEntries', () => {
  it('changedEntries reports only fields that actually differ between old and new', () => {
    const entry = log({ old_value: { name: 'Ahmed', salary: 5000 }, new_value: { name: 'Ahmed', salary: 6000 } });
    const changes = changedEntries(entry);
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({ key: 'salary', before: '5,000', after: '6,000' });
  });

  it('changedEntries excludes technical fields even when they differ', () => {
    const entry = log({ old_value: { id: 'a', updated_at: 't1' }, new_value: { id: 'a', updated_at: 't2' } });
    expect(changedEntries(entry)).toEqual([]);
  });

  it('allChangedEntries includes a differing technical field that changedEntries would hide', () => {
    const entry = log({ old_value: { updated_at: 't1' }, new_value: { updated_at: 't2' } });
    expect(changedEntries(entry)).toEqual([]);
    expect(allChangedEntries(entry)).toHaveLength(1);
  });

  it('treats a value present only on one side as a change', () => {
    const entry = log({ old_value: {}, new_value: { name: 'Ahmed' } });
    expect(changedEntries(entry)).toHaveLength(1);
  });
});

describe('payloadEntries', () => {
  it('reads from new_value for an INSERT/UPDATE-shaped log', () => {
    const entry = log({ action: 'INSERT', new_value: { name: 'Ahmed' } });
    expect(payloadEntries(entry)).toEqual([{ key: 'name', label: 'الاسم', value: 'Ahmed' }]);
  });

  it('reads from old_value for a DELETE log, never new_value', () => {
    const entry = log({ action: 'DELETE', old_value: { name: 'Ahmed' }, new_value: { name: 'Should Not Appear' } });
    expect(payloadEntries(entry)).toEqual([{ key: 'name', label: 'الاسم', value: 'Ahmed' }]);
  });

  it('flattens a meta envelope into individual meta.<field> entries', () => {
    const entry = log({ action: 'INSERT', new_value: { meta: { new_role: 'admin', previous_role: 'viewer' } } });
    const entries = payloadEntries(entry);
    expect(entries.map((e) => e.key)).toEqual(['meta.new_role', 'meta.previous_role']);
    expect(entries[0].value).toBe('admin');
  });

  it('falls back to old_value when new_value is absent on a non-DELETE log', () => {
    const entry = log({ action: 'UPDATE', old_value: { name: 'Ahmed' }, new_value: null });
    expect(payloadEntries(entry)).toEqual([{ key: 'name', label: 'الاسم', value: 'Ahmed' }]);
  });
});

describe('buildChangeSummary', () => {
  it('keeps long update values out of the compact summary', () => {
    const entry = log({ action: 'UPDATE', old_value: { notes: 'a'.repeat(200) }, new_value: { notes: 'b'.repeat(200) } });
    expect(buildChangeSummary(entry).length).toBeLessThan(160);
  });

  it('reports additional changes instead of silently dropping them', () => {
    const entry = log({ action: 'UPDATE', old_value: {}, new_value: { name: 'أحمد', phone: '050', email: 'A@EXAMPLE.COM', city: 'jeddah' } });
    expect(buildChangeSummary(entry)).toContain('وتغيير آخر');
  });

  it('redacts credentials in nested historical audit metadata', () => {
    const entry = log({ action: 'permissions.update', new_value: { meta: { bot_token: 'private-token', config: { api_key: 'private-key', name: 'اختبار' } } } });
    const values = payloadEntries(entry).map(item => item.value).join(' ');
    expect(values).not.toContain('private-token');
    expect(values).not.toContain('private-key');
    expect(values).toContain('محمي');
  });

  it('describes protected field changes using captured field names', () => {
    const entry = log({ action: 'UPDATE', old_value: { bot_token: '[REDACTED]' }, new_value: { bot_token: '[REDACTED]', __audit_changed_fields: ['bot_token'] } });
    expect(changedEntries(entry)).toEqual([expect.objectContaining({ key: 'bot_token', before: 'محمي', after: 'محمي' })]);
  });
  it('redacts historical key/value settings in update details and summaries', () => {
    const entry = log({ action: 'UPDATE', old_value: { key: 'telegram_bot_token', value: 'old-secret' }, new_value: { key: 'telegram_bot_token', value: 'new-secret' } });
    expect(changedEntries(entry)).toEqual([expect.objectContaining({ key: 'value', before: 'محمي', after: 'محمي' })]);
    expect(buildChangeSummary(entry)).not.toContain('secret');
  });
  it('summarises the first 3 inserted fields and indicates the remaining field', () => {
    const entry = log({ action: 'INSERT', new_value: { name: 'Ahmed', salary: 5000, phone: '0500000000', notes: 'x' } });
    const summary = buildChangeSummary(entry);
    expect(summary.split(' | ')).toHaveLength(4);
    expect(summary).toContain('الاسم: Ahmed');
  });

  it('summarises deleted fields from old_value', () => {
    const entry = log({ action: 'DELETE', old_value: { name: 'Ahmed' } });
    expect(buildChangeSummary(entry)).toBe('الاسم: Ahmed');
  });

  it('summarises an update as before ← after', () => {
    const entry = log({ action: 'UPDATE', old_value: { name: 'Ahmed' }, new_value: { name: 'Sara' } });
    expect(buildChangeSummary(entry)).toBe('الاسم: Ahmed ← Sara');
  });

  it('falls back to payloadEntries for an application-level action like auth.login', () => {
    const entry = log({ action: 'auth.login', new_value: { meta: { ip: '1.2.3.4' } } });
    expect(buildChangeSummary(entry)).toBe('ip: 1.2.3.4');
  });

  it('returns an empty string when there is nothing to summarise', () => {
    const entry = log({ action: 'UPDATE', old_value: {}, new_value: {} });
    expect(buildChangeSummary(entry)).toBe('');
  });
});

describe('hasPayload', () => {
  it('is true when either old_value or new_value carries at least one key', () => {
    expect(hasPayload(log({ new_value: { name: 'Ahmed' } }))).toBe(true);
    expect(hasPayload(log({ old_value: { name: 'Ahmed' } }))).toBe(true);
  });

  it('is false for a log with no payload at all, including an empty object', () => {
    expect(hasPayload(log())).toBe(false);
    expect(hasPayload(log({ old_value: {}, new_value: {} }))).toBe(false);
  });
});

describe('avatarChar', () => {
  it('uses the first letter of the name, uppercased', () => {
    expect(avatarChar({ name: 'ahmed', email: null })).toBe('A');
  });

  it('falls back to the email when there is no name', () => {
    expect(avatarChar({ name: null, email: 'sara@example.com' })).toBe('S');
  });

  it('falls back to "?" when both are missing', () => {
    expect(avatarChar({ name: null, email: null })).toBe('?');
  });
});

describe('displayName', () => {
  it('prefers the name over the email', () => {
    expect(displayName({ name: 'Ahmed', email: 'a@b.com' })).toBe('Ahmed');
  });

  it('falls back to the local part of the email when there is no name', () => {
    expect(displayName({ name: null, email: 'sara@example.com' })).toBe('sara');
  });

  it('falls back to a generic label when neither is present', () => {
    expect(displayName({ name: null, email: null })).toBe('مستخدم');
  });

  it('returns null for a null profile, distinct from an empty-but-present profile', () => {
    expect(displayName(null)).toBeNull();
  });
});

describe('resolveUserLabel', () => {
  it('prefers the resolved profile display name', () => {
    expect(resolveUserLabel({ name: 'Ahmed', email: null }, 'u1')).toBe('Ahmed');
  });

  it('reports a deleted user when user_id exists but no profile was resolved', () => {
    expect(resolveUserLabel(null, 'u1')).toBe('مستخدم محذوف');
  });

  it('reports the system when there is no user_id at all', () => {
    expect(resolveUserLabel(null, null)).toBe('النظام');
  });
});
