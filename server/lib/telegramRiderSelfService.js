/**
 * Rider self-service: queries, request submission, and the rider-facing copy.
 *
 * ── What T2b changed here, and what it deliberately did not ─────────────────
 *
 * Every rider-visible string moved out of this file and into the server-side Telegram
 * catalog, so the bot answers in the rider's own language. Nothing else moved: every
 * query, every filter, every arithmetic expression and every stored column value is
 * unchanged, because a locale must decide how a figure is PRINTED and never which rows
 * were counted to produce it.
 *
 * Two boundaries are worth naming, since both look like omissions:
 *
 *  - The admin-group notifications below (`notifyIbanAdmin`, `notifyFaultAdmin`,
 *    `notifyCheckInAdmin`, `notifyCheckOutAdmin`, `notifyAttendanceCorrectionAdmin`)
 *    stay in Arabic. They are not rider-visible: they are the operations group's copy,
 *    and that surface has its own `group_language_mode` and its own phase. Rendering
 *    them in the RIDER's language would mean the operations group's language followed
 *    whichever rider happened to submit last.
 *
 *  - Values that come out of the database as data — maintenance `type` and `status`,
 *    platform names, supervisor notes — are printed as stored. Only the labels around
 *    them are translated. Inventing a translation table for operational enum values
 *    would risk relabelling a status as something it is not.
 */

/**
 * Compatibility barrel. The code lives by concept under telegram/{rider,requests,operations}/;
 * this file only keeps the historical import path working.
 */

export { riyadhToday as riyadhDate } from './telegram/core/time.js';
export {
  readCurrentVehicle,
  telegramRiderInternals,
} from './telegram/rider/common.js';
export {
  parseRiderSelfServiceAction,
  riderSelfServiceCommands,
  riderSelfServiceKeyboard,
  telegramMessageInstant,
} from './telegram/rider/parse.js';
export {
  replyForRiderSelfServiceAction,
} from './telegram/rider/replies.js';
export {
  acknowledgeRiderViolation,
} from './telegram/rider/violations.js';
export {
  sendProactiveRiderAlerts,
} from './telegram/rider/alerts.js';
export {
  resolveRiderRequest,
  reviewRiderRequest,
} from './telegram/requests/review.js';
export {
  ADMIN_PENDING_LIST_LIMIT,
  ADMIN_RIDERS_LIST_LIMIT,
  formatAdminRiderCard,
  formatMultipleRidersFound,
  formatPendingRequestsList,
  formatRidersStatusList,
  getOperationsDailyStats,
  getPendingRequestsPage,
  getPendingRequestsSummary,
  getRidersStatusOverview,
  getRidersStatusPage,
  postgrestLikePattern,
  searchRiderForAdmin,
} from './telegram/operations/readModels.js';
