/**
 * The rider-request catalog: which request types exist to be resolved, which
 * permission module owns each, and the callback_data the admin-group buttons carry.
 */

/** document_update_* request_type → the one employees column it may promote to. */
export const DOCUMENT_REQUEST_COLUMNS = {
  document_update_id: 'id_photo_url',
  document_update_iqama: 'iqama_photo_url',
  document_update_license: 'license_photo_url',
  document_update_personal: 'personal_photo_url',
};

/**
 * Every request type that can be reviewed (approved or rejected), the single list
 * the bot buttons, the dashboard and the RPC's allowed-type set all derive from.
 * Passed to the resolver so the database enforces it against the stored
 * request_type: a callback_data string is attacker-shaped input, so the id in it
 * decides nothing on its own.
 */
export const RIDER_REQUEST_TYPES = Object.freeze([
  'attendance_correction',
  'vehicle_fault',
  'iban_update',
  'check_in',
  'check_out',
  'name_change',
  'phone_change',
  'language_change',
  ...Object.keys(DOCUMENT_REQUEST_COLUMNS),
]);

/**
 * Which rider request types each permission module may see and act on.
 *
 * Rider requests are not one homogeneous queue. `iban_update` changes where a
 * rider's salary is paid and belongs to whoever administers settings; the
 * attendance module has no business reading it, let alone approving it.
 * Authorization is by request TYPE, derived server-side from the stored row.
 */
export const REQUEST_TYPES_BY_MODULE = Object.freeze({
  settings: RIDER_REQUEST_TYPES,
  attendance: Object.freeze(['check_in', 'check_out', 'attendance_correction']),
});

const REVIEW_CALLBACK_PATTERN = /^req:(approve|reject):(.+)$/su;

/** `req:approve:<id>` / `req:reject:<id>`, the callback_data of the review buttons. */
export function encodeReviewCallback(decision, requestId) {
  if (decision !== 'approve' && decision !== 'reject') throw new TypeError(`Unknown review decision: ${decision}`);
  return `req:${decision}:${requestId}`;
}

/** The inverse of encodeReviewCallback; null for anything that is not a review button. */
export function decodeReviewCallback(data) {
  if (typeof data !== 'string') return null;
  const match = REVIEW_CALLBACK_PATTERN.exec(data);
  return match ? { decision: match[1], requestId: match[2] } : null;
}
