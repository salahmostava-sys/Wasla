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
function readMarker(text: string, marker: RegExp) {
  const match = marker.exec(text);
  if (!match) return null;
  const tail = text.slice(match.index + match[0].length);
  const boundary = tail.search(/—|\n|(?<=\s)-(?=\s)/u);
  const value = boundary < 0 ? tail : tail.slice(0, boundary);
  if (!value.trim() || tail[boundary] === '\n') return null;
  return [match[0] + value, value] as const;
}

const KIND_PREFIX = /^\s*مخالفة\s+مرورية\s*/u;

/** Collapses the separators left behind once markers are removed. */
const SEPARATOR_CHAR = /[\s\-—]/u;

/** Linear-time replacement for /^[\s\-—]+|[\s\-—]+$/gu (avoids regex backtracking). */
function trimSeparators(text: string): string {
  let start = 0;
  let end = text.length;
  while (start < end && SEPARATOR_CHAR.test(text[start])) start += 1;
  while (end > start && SEPARATOR_CHAR.test(text[end - 1])) end -= 1;
  return text.slice(start, end);
}

function tidyRemainder(text: string): string {
  // Each em dash (with its surrounding whitespace) becomes one space.
  const withoutDashes = text.split('—').map((part) => part.trim()).join(' ');
  return trimSeparators(withoutDashes.replace(/\s-\s/gu, ' ').replace(/\s{2,}/gu, ' ')).trim();
}

export function parseViolationNote(note: string | null | undefined): ParsedViolationNote {
  const text = (note ?? '').trim();
  if (!text) return { plateNumber: null, city: null, remainder: '' };

  const plateMatch = readMarker(text, /لوحة\s*:/u);
  const cityMatch = readMarker(text, /مكان\s*:/u);

  let rest = text.replace(KIND_PREFIX, '');
  if (plateMatch) rest = rest.replace(plateMatch[0], '');
  if (cityMatch) rest = rest.replace(cityMatch[0], '');

  return {
    plateNumber: plateMatch ? plateMatch[1].trim() || null : null,
    city: cityMatch ? cityMatch[1].trim() || null : null,
    remainder: tidyRemainder(rest),
  };
}
