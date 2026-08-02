/**
 * Cross-domain request helpers.
 *
 * Kept deliberately tiny: anything specific to one bounded context belongs in
 * that context's module, not here.
 */

import { randomUUID } from 'node:crypto';

export function beginRequest(res) {
  const requestId = randomUUID();
  res.setHeader?.('X-Request-ID', requestId);
  return requestId;
}

export function requireRecordArray(data, source) {
  if (!Array.isArray(data) || data.some((item) => !item || typeof item !== 'object' || Array.isArray(item))) {
    const error = new Error(`${source} returned an invalid response`);
    error.code = 'INVALID_UPSTREAM_RESPONSE';
    throw error;
  }
  return data;
}

export function requireJsonObject(data, source) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    const error = new Error(`${source} returned an invalid response`);
    error.code = 'INVALID_UPSTREAM_RESPONSE';
    throw error;
  }
  return data;
}

export function requireString(value, source) {
  if (typeof value !== 'string') {
    const error = new Error(`${source} returned an invalid response`);
    error.code = 'INVALID_UPSTREAM_RESPONSE';
    throw error;
  }
  return value;
}
