/**
 * Violations are stored as one free-text `note` on the `deductions` row, e.g.
 *
 *   مخالفة مرورية - لوحة: 5504 أ د — مكان: جدة - ابريل
 *
 * so the plate and the city are already in the data, just packed into prose. These
 * helpers pull them back out so the table can show them as real columns (and filter
 * and sort on them) without a schema change.
 *
 * Parsing is deliberately forgiving: notes can be edited by hand and get appended to
 * when a violation is converted to an advance, so anything unrecognised is preserved
 * verbatim in `remainder` rather than dropped.
 */

export type ParsedViolationNote = {
  plateNumber: string | null;
  city: string | null;
  /** Everything left once the recognised parts are removed — the free-text note. */
  remainder: string;
};

/** Marker value runs until the next separator (`—` or ` - `) or end of line. */
const PLATE_MARKER = /لوحة\s*:\s*([^—\n]+?)(?=\s+-\s+|\s*—|$)/u;
const CITY_MARKER = /مكان\s*:\s*([^—\n]+?)(?=\s+-\s+|\s*—|$)/u;
const KIND_PREFIX = /^\s*مخالفة\s+مرورية\s*/u;

/** Collapses the separators left behind once markers are removed. */
function tidyRemainder(text: string): string {
  return text
    .replace(/\s*—\s*/gu, ' ')
    .replace(/\s+-\s+/gu, ' ')
    .replace(/^[\s\-—]+|[\s\-—]+$/gu, '')
    .replace(/\s{2,}/gu, ' ')
    .trim();
}

export function parseViolationNote(note: string | null | undefined): ParsedViolationNote {
  const text = (note ?? '').trim();
  if (!text) return { plateNumber: null, city: null, remainder: '' };

  const plateMatch = PLATE_MARKER.exec(text);
  const cityMatch = CITY_MARKER.exec(text);

  let rest = text.replace(KIND_PREFIX, '');
  if (plateMatch) rest = rest.replace(plateMatch[0], '');
  if (cityMatch) rest = rest.replace(cityMatch[0], '');

  return {
    plateNumber: plateMatch ? plateMatch[1].trim() || null : null,
    city: cityMatch ? cityMatch[1].trim() || null : null,
    remainder: tidyRemainder(rest),
  };
}
