import test from 'node:test';
import assert from 'node:assert/strict';

import {
  RIDER_REQUEST_TYPES,
  REQUEST_TYPES_BY_MODULE,
  DOCUMENT_REQUEST_COLUMNS,
  encodeReviewCallback,
  decodeReviewCallback,
} from './catalog.js';

test('the resolvable rider request types are exactly the twelve in use today, in order', () => {
  assert.deepEqual(RIDER_REQUEST_TYPES, [
    'attendance_correction', 'vehicle_fault', 'iban_update', 'check_in', 'check_out',
    'name_change', 'phone_change', 'language_change',
    'document_update_id', 'document_update_iqama', 'document_update_license', 'document_update_personal',
  ]);
  for (const type of Object.keys(DOCUMENT_REQUEST_COLUMNS)) assert.ok(RIDER_REQUEST_TYPES.includes(type));
});

test('type scoping pin: settings owns every type, attendance owns only the three attendance types', () => {
  assert.deepEqual(REQUEST_TYPES_BY_MODULE, {
    settings: [...RIDER_REQUEST_TYPES],
    attendance: ['check_in', 'check_out', 'attendance_correction'],
  });
});

test('encode/decode round-trip keeps the exact callback_data format', () => {
  assert.equal(encodeReviewCallback('approve', 'abc-1'), 'req:approve:abc-1');
  assert.equal(encodeReviewCallback('reject', 'abc-1'), 'req:reject:abc-1');
  assert.deepEqual(decodeReviewCallback('req:approve:abc-1'), { decision: 'approve', requestId: 'abc-1' });
  assert.deepEqual(decodeReviewCallback('req:reject:abc-1'), { decision: 'reject', requestId: 'abc-1' });
  assert.deepEqual(decodeReviewCallback(encodeReviewCallback('reject', 'x:y')), { decision: 'reject', requestId: 'x:y' });
});

test('garbled or unknown callback data decodes to null', () => {
  for (const data of [undefined, null, 42, '', 'req:', 'req:approve', 'req:approve:', 'req:maybe:1', 'REQ:approve:1', 'viol:ack:1', ' req:approve:1']) {
    assert.equal(decodeReviewCallback(data), null, String(data));
  }
});

test('encodeReviewCallback rejects an unknown decision', () => {
  assert.throws(() => encodeReviewCallback('maybe', '1'), TypeError);
});
