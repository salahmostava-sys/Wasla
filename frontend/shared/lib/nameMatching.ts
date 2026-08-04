// Runtime logic lives in `shared/fuelImportCore.js` (repo root, aliased as
// `@core`) so the Telegram bot (`server/lib/telegramFuelImport.js`) can reuse
// the exact same matching behavior without a browser dependency. This file
// stays as the import path every existing caller already uses.
export { findBestMatch, matchEmployeeNames } from '@core/fuelImportCore.js';
export type { NameMatchSuggestion, UnmatchedEmployeeName, NameMatchingOptions } from '@core/fuelImportCore.js';
