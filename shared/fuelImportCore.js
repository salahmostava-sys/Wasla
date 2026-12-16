/**
 * Platform-agnostic fuel/mileage spreadsheet import core.
 *
 * No browser (`File`, `toast`) or Node-specific (`fetch`, `Buffer`) APIs — pure
 * data in, data out. Shared by the browser importer
 * (`frontend/modules/fuel/lib/fuelSpreadsheetImport.ts`, which wraps this with
 * `File`/`XLSX.read`/`toast`) and the Telegram bot importer
 * (`server/lib/telegramFuelImport.js`, which wraps this with a Telegram file
 * download and the admin Supabase client).
 */

const PLATE_COLUMN_HEADER = 'رقم اللوحة';

/** Builds the strict header row for the fuel/km bulk-import template & validation. */
export function buildFuelIoHeaders(dayArr) {
  return ['اسم المندوب', PLATE_COLUMN_HEADER, ...dayArr.map((d) => `اليوم ${d}`)];
}

/** Normalises a plate string for lookup: trims, collapses whitespace, and uppercases. */
export function normalizePlate(value) {
  return String(value ?? '').trim().replace(/\s+/g, ' ').toUpperCase();
}

/** Whether a stored plate field (Arabic or English) matches the imported plate, ignoring case/whitespace differences. */
function plateFieldMatches(fieldValue, normTarget, compactTarget) {
  if (!fieldValue) return false;
  const normRow = normalizePlate(fieldValue);
  const compactRow = normRow.replace(/\s+/g, '');
  const reversedTokens = normRow.split(' ').reverse().join('');
  return normRow === normTarget || compactRow === compactTarget || reversedTokens === compactTarget;
}

/**
 * Resolves which rider held a given plate on a given day, from the month's
 * full assignment history (not just the current assignment) — a rider who
 * swapped through several motorcycles in one month gets each day attributed
 * to whoever actually held that specific motorcycle that day.
 *
 * Matches against either the Arabic `plate_number` (this system's primary
 * field) or the English `plate_number_en` — a GPS/fuel-card export typically
 * identifies plates in the English format, which would never match a
 * comparison limited to the Arabic field alone.
 */
export function resolveEmployeeForPlateOnDate(plate, date, history) {
  const candidates = findAssignmentsForPlate(plate, history).filter((row) => (
    row.start_date <= date && (row.end_date === null || row.end_date >= date)
  ));
  if (candidates.length === 0) return null;
  // Overlapping assignments for the same plate shouldn't normally happen, but
  // if the data is ever inconsistent, the most recently started one wins.
  candidates.sort((a, b) => b.start_date.localeCompare(a.start_date));
  return candidates[0].employee_id;
}

/** Every assignment row for a plate regardless of date — the basis for telling "unknown plate" apart from "known plate, wrong dates". */
export function findAssignmentsForPlate(plate, history) {
  const normTarget = normalizePlate(plate);
  const compactTarget = normTarget.replace(/\s+/g, '');
  if (!compactTarget) return [];
  return (history ?? []).filter((row) => (
    plateFieldMatches(row.plate_number, normTarget, compactTarget)
    || plateFieldMatches(row.plate_number_en, normTarget, compactTarget)
  ));
}

/**
 * For a day that precedes every recorded handover of a plate, returns that
 * plate's *first* known holder — the only rider the records give any basis to
 * attribute it to.
 *
 * Why this exists: handover records are usually entered when the system is set
 * up, long after the riders actually started using the motorcycles. Fuel dated
 * before that entry has no covering record, yet the fuel was certainly burnt by
 * whoever the records first show holding the bike. Excluding those days instead
 * would silently drop real consumption.
 *
 * Deliberately narrow — it only fires *before the first* handover, never for a
 * gap between two handovers. A mid-history gap means some other rider plausibly
 * held the bike in between, so guessing there could bill the wrong person.
 * Returns null when the plate is unknown, or when the date falls on/after the
 * first handover (in which case a real assignment either covers it or the gap
 * is genuinely ambiguous).
 */
export function inferFirstHolderBeforeRecords(plate, date, history) {
  const assignments = findAssignmentsForPlate(plate, history);
  if (assignments.length === 0) return null;
  const earliest = assignments.reduce(
    (first, row) => (row.start_date < first.start_date ? row : first),
    assignments[0],
  );
  if (date >= earliest.start_date) return null;
  return { employeeId: earliest.employee_id, assignmentStart: earliest.start_date };
}

/**
 * Reads one day cell, returning its number or `null` when there is nothing usable
 * (blank, non-numeric, or negative — the latter two also record an error).
 * Callers must test `=== null`, since `0` is a legitimate reading.
 */
function readDayCell(line, colIdx, day, rowNumber, errors) {
  const raw = line[colIdx];
  if (raw === '' || raw === null || raw === undefined) return null;
  const value = parseNumericCell(raw);
  if (Number.isNaN(value)) {
    errors.push(`صف ${rowNumber}, اليوم ${day}: قيمة غير صحيحة "${String(raw)}"`);
    return null;
  }
  if (value < 0) {
    errors.push(`صف ${rowNumber}, اليوم ${day}: القيمة لا يمكن أن تكون سالبة`);
    return null;
  }
  return value;
}

/**
 * Attributes one plate/date to a rider, in order of confidence: a handover record
 * covering that exact date, then the currently-assigned rider when the month has no
 * handover records at all, then the plate's first known holder for days preceding all
 * records. Returns null when none apply.
 */
function resolvePlateEmployee({ plate, date, assignmentHistory, employees }) {
  const recorded = resolveEmployeeForPlateOnDate(plate, date, assignmentHistory);
  if (recorded) return { employeeId: recorded };

  if (assignmentHistory.length === 0) {
    // Only the Arabic plate_number is available on `employees[].vehicle`, so an
    // English-plate import won't resolve here; it resolves above once the month has
    // real handover records.
    const compactPlate = plate.replace(/\s+/g, '');
    const current = employees.find((e) => {
      if (!e.vehicle?.plate_number) return false;
      const stored = normalizePlate(e.vehicle.plate_number);
      return stored === plate || stored.replace(/\s+/g, '') === compactPlate;
    });
    if (current) return { employeeId: current.id };
  }

  const inferred = inferFirstHolderBeforeRecords(plate, date, assignmentHistory);
  if (inferred) return { employeeId: inferred.employeeId, assumedFromStart: inferred.assignmentStart };

  return null;
}

function parseNumericCell(cell) {
  if (cell === '' || cell === null || cell === undefined) return Number.NaN;
  return Number(cell);
}

// -----------------------------------------------------------------------------
// Name matching (moved verbatim from frontend/shared/lib/nameMatching.ts, which
// now re-exports these). Pure string comparison -- no browser dependency ever.
// -----------------------------------------------------------------------------

const DEFAULT_AUTO_MATCH_THRESHOLD = 80;
const DEFAULT_SUGGESTION_THRESHOLD = 45;
const DEFAULT_MAX_SUGGESTIONS = 5;

/** Levenshtein edit distance between two strings. */
function levenshteinDistance(str1, str2) {
  const len1 = str1.length;
  const len2 = str2.length;
  const matrix = [];

  for (let i = 0; i <= len1; i++) {
    matrix[i] = [i];
  }
  for (let j = 0; j <= len2; j++) {
    matrix[0][j] = j;
  }
  for (let i = 1; i <= len1; i++) {
    for (let j = 1; j <= len2; j++) {
      const cost = str1[i - 1] === str2[j - 1] ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1,
        matrix[i][j - 1] + 1,
        matrix[i - 1][j - 1] + cost,
      );
    }
  }
  return matrix[len1][len2];
}

/** Similarity percentage between two strings (0-100%), derived from edit distance. */
function similarityPercentage(str1, str2) {
  const distance = levenshteinDistance(str1, str2);
  const maxLen = Math.max(str1.length, str2.length);
  if (maxLen === 0) return 100;
  return ((maxLen - distance) / maxLen) * 100;
}

/**
 * Normalises Arabic (and Latin) text for comparison: Unicode NFKC, casing,
 * whitespace, alef/ya/taa-marbuta/hamza variants, tashkeel, and symbols.
 */
function normalizeText(text) {
  return text
    .normalize('NFKC')
    .trim()
    .toLowerCase()
    .replaceAll(/[\u200B-\u200F\u202A-\u202E\uFEFF\u00A0]/gu, '') // Direction marks, zero-width and non-breaking spaces
    .replaceAll(/\s+/g, ' ') // collapse whitespace
    .replaceAll(/[\u064B-\u065F\u0670]/g, '') // diacritics
    .replaceAll(/[أإآآٱ]/g, 'ا')
    .replaceAll(/ة/g, 'ه')
    .replaceAll(/ى/g, 'ي')
    .replaceAll(/ؤ/g, 'و')
    .replaceAll(/ئ/g, 'ي')
    .replaceAll(/ء/g, '')
    .replaceAll(/گ/g, 'ك')
    .replaceAll(/پ/g, 'ب')
    .replaceAll(/چ/g, 'ج')
    .replaceAll(/ژ/g, 'ز')
    .replaceAll(/[-_.,/\\()]/g, ' ')
    .trim();
}

function scoreWordOverlap(searchWords, candidateWords) {
  let matchedWords = 0;
  for (const searchWord of searchWords) {
    for (const candidateWord of candidateWords) {
      if (searchWord === candidateWord) {
        matchedWords++;
        break;
      }
      if (candidateWord.startsWith(searchWord) && searchWord.length >= 3) {
        matchedWords += 0.8;
        break;
      }
      if (candidateWord.includes(searchWord) && searchWord.length >= 3) {
        matchedWords += 0.6;
        break;
      }
    }
  }
  return matchedWords;
}

/**
 * Layered similarity so a partial name (one word, e.g. just a first name)
 * still scores highly against a fuller name, instead of only comparing raw
 * edit distance across the whole normalized string.
 */
function advancedSimilarity(normalizedSearch, normalizedCandidate) {
  if (normalizedSearch === normalizedCandidate) {
    return 100;
  }

  if (normalizedCandidate.includes(normalizedSearch)) {
    const ratio = normalizedSearch.length / normalizedCandidate.length;
    return 85 + (ratio * 15); // 85-100%
  }

  const searchWords = normalizedSearch.split(' ').filter(Boolean);
  const candidateWords = normalizedCandidate.split(' ').filter(Boolean);
  const matchedWords = scoreWordOverlap(searchWords, candidateWords);

  if (matchedWords > 0) {
    const wordMatchRatio = matchedWords / searchWords.length;
    return 60 + (wordMatchRatio * 25); // 60-85%
  }

  const levenshteinSim = similarityPercentage(normalizedSearch, normalizedCandidate);

  const firstSearchWord = searchWords[0] || '';
  const firstCandidateWord = candidateWords[0] || '';
  const firstWordSim = similarityPercentage(firstSearchWord, firstCandidateWord);

  return Math.max(levenshteinSim, firstWordSim * 0.8);
}

/** Finds the best candidate match for searchName among a list of candidates. */
export function findBestMatch(searchName, candidates, options = {}) {
  const {
    autoMatchThreshold = DEFAULT_AUTO_MATCH_THRESHOLD,
    suggestionThreshold = DEFAULT_SUGGESTION_THRESHOLD,
    maxSuggestions = DEFAULT_MAX_SUGGESTIONS,
  } = options;

  const normalizedSearch = normalizeText(searchName);
  if (!normalizedSearch) {
    return { match: null, similarity: 0, suggestions: [] };
  }

  let bestMatch = null;
  const scoredCandidates = [];

  for (const candidate of candidates) {
    const normalizedCandidate = normalizeText(candidate.name);
    if (!normalizedCandidate) continue;

    const sim = advancedSimilarity(normalizedSearch, normalizedCandidate);

    const item = { id: candidate.id, name: candidate.name, similarity: Math.round(sim * 10) / 10 };
    scoredCandidates.push(item);

    if (!bestMatch || item.similarity > bestMatch.similarity) {
      bestMatch = item;
    }
  }

  scoredCandidates.sort((a, b) => b.similarity - a.similarity);

  const suggestions = scoredCandidates
    .filter((c) => c.similarity >= suggestionThreshold)
    .slice(0, maxSuggestions);

  return {
    match: bestMatch && bestMatch.similarity >= autoMatchThreshold ? bestMatch : null,
    similarity: bestMatch?.similarity || 0,
    suggestions,
  };
}

/** Matches a list of imported names against a list of employees. */
export function matchEmployeeNames(importedNames, employees, options = {}) {
  const { suggestionThreshold = DEFAULT_SUGGESTION_THRESHOLD } = options;
  const matched = new Map();
  const unmatched = [];

  for (const importedName of importedNames) {
    const result = findBestMatch(importedName, employees, options);

    if (result.match) {
      matched.set(importedName, {
        id: result.match.id,
        name: result.match.name,
        similarity: result.similarity,
      });
    } else {
      unmatched.push({
        name: importedName,
        suggestions: result.suggestions,
        bestSimilarity: result.similarity,
        reason: result.similarity >= suggestionThreshold ? 'low-confidence' : 'not-found',
      });
    }
  }

  return { matched, unmatched };
}

// -----------------------------------------------------------------------------
// Matrix parsing
// -----------------------------------------------------------------------------

/**
 * Parses an already-loaded spreadsheet matrix (e.g. from
 * `XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' })`) into per-employee/
 * day cell values, without resolving unmatched names to a UI.
 */
export function parseFuelMatrix({ matrix, dayArr, year, month, employees, assignmentHistory = [] }) {
  if (!matrix || matrix.length < 2) {
    return { ok: false, code: 'empty_file' };
  }

  const validDaysThisMonth = new Set(dayArr || []);

  let bestHeaderRowIdx = 0;
  let bestHeaderScore = -1;
  let nameColIdx = -1;
  let plateColIdx = -1;
  let dayColMap = [];

  const maxScanRows = Math.min(matrix.length, 10);
  for (let r = 0; r < maxScanRows; r++) {
    const row = matrix[r];
    if (!Array.isArray(row) || row.length === 0) continue;
    const currentRawHeaders = row.map((h) => String(h ?? '').trim());

    let currentNameColIdx = -1;
    let currentPlateColIdx = -1;
    const currentDayColMap = [];

    currentRawHeaders.forEach((h, idx) => {
      const cleanH = h.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ');
      if (
        currentNameColIdx === -1 &&
        (
          cleanH === 'اسم المندوب' || cleanH === 'اسم السائق' || cleanH === 'اسم الموظف' ||
          cleanH === 'المندوب' || cleanH === 'السائق' || cleanH === 'الموظف' ||
          cleanH === 'الاسم' || cleanH === 'مندوب' || cleanH === 'سائق' || cleanH === 'اسم' ||
          cleanH === 'كود المندوب' || cleanH === 'اسم المندوب / السائق' || cleanH === 'اسم المندوب/السائق' ||
          cleanH === 'name' || cleanH === 'driver' || cleanH === 'employee' || cleanH === 'rider'
        )
      ) {
        currentNameColIdx = idx;
        return;
      }
      if (
        currentPlateColIdx === -1 &&
        (
          cleanH === 'رقم اللوحة' || cleanH === 'اللوحة' || cleanH === 'لوحة' ||
          cleanH === 'لوحة المركبة' || cleanH === 'رقم اللوحه' || cleanH === 'لوحه' ||
          cleanH === 'رقم المركبة' || cleanH === 'المركبة' || cleanH === 'مركبة' ||
          cleanH === 'رقم السيارة' || cleanH === 'السيارة' || cleanH === 'سيارة' ||
          cleanH === 'plate' || cleanH === 'plate_number' || cleanH === 'plate number' || cleanH === 'vehicle'
        )
      ) {
        currentPlateColIdx = idx;
        return;
      }

      const dayMatch = cleanH.match(/^(?:اليوم|يوم|day|d)?\s*(\d{1,2})$/ui) ||
        cleanH.match(/(?:^|[\/\-\s])(\d{1,2})(?:[\/\-\s]|$)/ui);
      if (dayMatch) {
        const dayNumber = Number.parseInt(dayMatch[1], 10);
        if (validDaysThisMonth.has(dayNumber) && !currentDayColMap.some((item) => item.day === dayNumber)) {
          currentDayColMap.push({ colIdx: idx, day: dayNumber });
        }
      }
    });

    const score = (currentNameColIdx !== -1 ? 5 : 0) +
                  (currentPlateColIdx !== -1 ? 5 : 0) +
                  currentDayColMap.length;

    if (score > bestHeaderScore) {
      bestHeaderScore = score;
      bestHeaderRowIdx = r;
      nameColIdx = currentNameColIdx;
      plateColIdx = currentPlateColIdx;
      dayColMap = currentDayColMap;
    }
  }

  const rawHeaders = (matrix[bestHeaderRowIdx] || []).map((h) => String(h ?? '').trim());
  const hasExplicitNameOrPlate = nameColIdx !== -1 || plateColIdx !== -1;

  if (!hasExplicitNameOrPlate) {
    const headerZero = rawHeaders[0]?.normalize('NFKC') ?? '';
    if (dayColMap.length > 0 && dayColMap[0].colIdx === 2) {
      nameColIdx = 0;
      plateColIdx = 1;
    } else if (/(لوح|مركب|سيار|plate|vehicle)/ui.test(headerZero)) {
      plateColIdx = 0;
    } else if (/(اسم|سائق|مندوب|موظف|driver|employee|rider)/ui.test(headerZero)) {
      nameColIdx = 0;
    }
  }

  if (dayColMap.length === 0 && (nameColIdx !== -1 || plateColIdx !== -1)) {
    (dayArr || []).forEach((day, i) => {
      const targetIdx = (nameColIdx !== -1 && plateColIdx !== -1) ? i + 2 : i + 1;
      if (targetIdx < rawHeaders.length) {
        dayColMap.push({ colIdx: targetIdx, day });
      }
    });
  }

  if (dayColMap.length === 0 || (nameColIdx === -1 && plateColIdx === -1)) {
    return {
      ok: false,
      code: 'header_mismatch',
      detail: { expected: (dayArr || []).length + 2, actual: rawHeaders.length },
    };
  }

  const errors = [];
  const plateDayErrors = [];
  const plateResolvedCells = [];
  const matrixByName = new Map();
  const importedNames = [];
  const nameRows = new Map();
  let hasAnyRow = false;

  matrix.slice(bestHeaderRowIdx + 1).forEach((rawRow, idx) => {
    const line = Array.isArray(rawRow) ? rawRow : [];
    const name = nameColIdx !== -1 ? String(line[nameColIdx] ?? '').trim() : '';
    const plateRaw = plateColIdx !== -1 ? String(line[plateColIdx] ?? '').trim() : '';
    const plate = normalizePlate(plateRaw);

    if (!name && !plate) return;
    hasAnyRow = true;

    const rowNumber = bestHeaderRowIdx + idx + 2;
    // Cells this row hands to name-matching: every cell when there is no plate, plus any
    // day a plate could not account for. That is what makes the two identifiers
    // complementary — "upload by plate OR by rider name" — instead of the plate column
    // silently discarding days it cannot resolve even when the name beside it is valid.
    const cellsForName = [];

    dayColMap.forEach(({ colIdx, day }) => {
      const value = readDayCell(line, colIdx, day, rowNumber, errors);
      if (value === null) return;

      if (!plate) {
        cellsForName.push({ day, value });
        return;
      }

      const date = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const resolved = resolvePlateEmployee({ plate, date, assignmentHistory, employees });

      if (resolved) {
        const cell = { employeeId: resolved.employeeId, date, value, row: rowNumber, plate: plateRaw || plate };
        // Only set on inferred cells, so assertions on a normally resolved cell are unaffected.
        if (resolved.assumedFromStart) cell.assumedFromStart = resolved.assumedFromStart;
        plateResolvedCells.push(cell);
        return;
      }

      if (name) {
        cellsForName.push({ day, value });
        return;
      }

      // Nothing left to try. Distinguish "this plate is nowhere in the handover records"
      // (usually a plate written in a different format than the one stored) from "the plate
      // is on record but its handover period doesn't cover this day" — the two need
      // completely different fixes, so the report must not conflate them.
      const plateAssignments = findAssignmentsForPlate(plate, assignmentHistory);
      plateDayErrors.push({
        row: rowNumber,
        plate: plateRaw || plate,
        day,
        reason: plateAssignments.length > 0 ? 'unassigned_on_date' : 'unknown_plate',
        coverage: plateAssignments.map((a) => ({ start: a.start_date, end: a.end_date })),
      });
    });

    if (name && cellsForName.length > 0) {
      importedNames.push(name);
      if (!nameRows.has(name)) nameRows.set(name, rowNumber);
      matrixByName.set(name, [...(matrixByName.get(name) ?? []), ...cellsForName]);
    }
  });

  if (!hasAnyRow) {
    return { ok: false, code: 'no_rows' };
  }

  const { matched, unmatched } = matchEmployeeNames(importedNames, employees);

  return { ok: true, unmatched, matched, matrixByName, plateResolvedCells, plateDayErrors, errors, nameRows };
}

/** Builds an employee_id::date -> {km,fuel} lookup from already-loaded daily rows, used to merge the untouched metric so we never zero it out during a single-metric import. */
export function buildDailyLookup(dailyRows) {
  const map = new Map();
  dailyRows.forEach((row) => {
    map.set(`${row.employee_id}::${row.date}`, { km: row.km_total, fuel: row.fuel_cost });
  });
  return map;
}

/**
 * Builds the final upsert payloads: every matrixByName row (a rider name,
 * resolved via nameMapping) plus every already-resolved plate cell.
 *
 * Keyed by employee/date rather than appended, so one rider/day yields exactly one
 * payload even when the spreadsheet reaches them twice — a name row plus a plate
 * row, two plate rows after a mid-month motorcycle swap, or the same rider listed
 * on two lines. A Postgres upsert cannot touch the same conflict target twice in
 * one statement, so duplicates used to fail the whole chunk (`ON CONFLICT DO
 * UPDATE command cannot affect row a second time`) and silently fall back to
 * row-by-row saving. Later cells win, matching the "last value read" reading order.
 */
export function buildFuelImportRows({ matrixByName, nameMapping, plateResolvedCells, metric, year, month, dailyLookup }) {
  const rowsByKey = new Map();

  const pushRow = (employeeId, date, value) => {
    const key = `${employeeId}::${date}`;
    const existing = dailyLookup.get(key);
    rowsByKey.set(key, {
      employee_id: employeeId,
      date,
      km_total: metric === 'km' ? value : existing?.km ?? 0,
      fuel_cost: metric === 'fuel' ? value : existing?.fuel ?? 0,
      notes: null,
    });
  };

  matrixByName.forEach((cells, name) => {
    const employeeId = nameMapping.get(name);
    if (!employeeId) return;
    cells.forEach(({ day, value }) => {
      const date = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      pushRow(employeeId, date, value);
    });
  });

  (plateResolvedCells ?? []).forEach(({ employeeId, date, value }) => {
    pushRow(employeeId, date, value);
  });

  return [...rowsByKey.values()];
}
