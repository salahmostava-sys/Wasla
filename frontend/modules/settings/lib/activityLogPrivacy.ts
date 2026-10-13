/** Credential values must stay hidden, including in older audit records. */
const CREDENTIAL_KEY = /password|secret|token|api[_-]?key|authorization|credential|challenge_code|otp|session_id/i;

export const isProtectedAuditKey = (key: string): boolean => CREDENTIAL_KEY.test(key);

/** Redact nested settings and metadata without hiding ordinary business fields. */
export function redactAuditValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactAuditValue);
  if (typeof value !== 'object' || value === null) return value;
  return redactAuditRecord(value as Record<string, unknown>);
}

/** Some settings store the credential name in `key` and its contents in `value`. */
function isProtectedSetting(record: Record<string, unknown>): boolean {
  return typeof record.key === 'string' && isProtectedAuditKey(record.key);
}

/** Preserve field names so protected changes remain explainable. */
function redactAuditRecord(record: Record<string, unknown>): Record<string, unknown> {
  const protectedSetting = isProtectedSetting(record);
  return Object.fromEntries(Object.entries(record).map(([key, value]) => [
    key,
    isProtectedAuditKey(key) || (key === 'value' && protectedSetting) ? '[REDACTED]' : redactAuditValue(value),
  ]));
}
