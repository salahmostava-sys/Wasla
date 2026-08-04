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

/** Normalises a plate string for lookup: trims and uppercases (plates carry Latin letters). */
export function normalizePlate(value) {
  return String(value ?? '').trim().toUpperCase();
}

/**
 * Resolves which rider held a given plate on a given day, from the month's
 * full assignment history (not just the current assignment) — a rider who
 * swapped through several motorcycles in one month gets each day attributed
 * to whoever actually had that specific motorcycle that day.
 */
export function resolveEmployeeForPlateOnDate(plate, date, history) {
  const candidates = (history ?? []).filter(
    (row) => normalizePlate(row.plate_number) === plate
      && row.start_date <= date
      && (row.end_date === null || row.end_date >= date),
  );
  if (candidates.length === 0) return null;
  // Overlapping assignments for the same plate shouldn't normally happen, but
  // if the data is ever inconsistent, the most recently started one wins.
  candidates.sort((a, b) => b.start_date.localeCompare(a.start_date));
  return candidates[0].employee_id;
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
    .replaceAll(/[​-‏‪-‮﻿ ]/g, '') // zero-width + non-breaking spaces
    .replaceAll(/\s+/g, ' ') // collapse whitespace
    .replaceAll(/[أإآٱ]/g, 'ا') // unify alef variants
    .replaceAll(/[ىئي]/g, 'ي') // unify ya variants
    .replaceAll('ة', 'ه') // unify taa marbuta -> ha
    .replaceAll('ؤ', 'و') // unify hamza-on-waw -> waw
    .replaceAll(/[َُِّْـ]/g, '') // strip tashkeel
    .replaceAll(/[^؀-ۿa-zA-Z0-9\s]/g, ''); // strip symbols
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

/** Advanced similarity supporting partial/word-level Arabic name matches. */
function advancedSimilarity(searchName, candidateName) {
  const normalizedSearch = normalizeText(searchName);
  const normalizedCandidate = normalizeText(candidateName);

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

/** Finds the best match for a name within a list of candidates. */
export function findBestMatch(searchName, candidates, options = {}) {
  const {
    autoMatchThreshold = DEFAULT_AUTO_MATCH_THRESHOLD,
    suggestionThreshold = DEFAULT_SUGGESTION_THRESHOLD,
    maxSuggestions = DEFAULT_MAX_SUGGESTIONS,
  } = options;
  const matches = candidates.map((candidate) => ({
    ...candidate,
    similarity: advancedSimilarity(searchName, candidate.name),
  }));

  matches.sort((a, b) => b.similarity - a.similarity);

  const bestMatch = matches[0];
  const suggestions = matches.filter((m) => m.similarity >= suggestionThreshold).slice(0, maxSuggestions);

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
 *
 * Returns a discriminated result instead of throwing/toasting, so callers with
 * no UI (the bot) and callers with one (the dialog) can both use it:
 *   - `{ ok: false, code: 'empty_file' | 'header_mismatch' | 'no_rows', detail? }`
 *   - `{ ok: true, unmatched, matched, matrixByName, plateResolvedCells, plateDayErrors, errors, nameRows }`
 *
 * `plateResolvedCells` entries carry `row`/`plate` and `matrixByName`'s keys are
 * looked up in `nameRows` so a caller can report "row N is fine" per successfully
 * resolved row, not just per error.
 */
export function parseFuelMatrix({ matrix, dayArr, year, month, employees, assignmentHistory = [] }) {
  if (!matrix || matrix.length < 2) {
    return { ok: false, code: 'empty_file' };
  }

  const expectedHeaders = buildFuelIoHeaders(dayArr);
  const actualHeaders = (matrix[0] || []).map((h) => String(h ?? '').trim());
  if (actualHeaders.length !== expectedHeaders.length) {
    return {
      ok: false,
      code: 'header_mismatch',
      detail: { expected: expectedHeaders.length, actual: actualHeaders.length },
    };
  }

  const errors = [];
  const plateDayErrors = [];
  const plateResolvedCells = [];
  const matrixByName = new Map();
  const importedNames = [];
  /** First spreadsheet row a name appeared on — lets callers show a per-row "this line is fine" summary. */
  const nameRows = new Map();
  let hasAnyRow = false;

  matrix.slice(1).forEach((rawRow, idx) => {
    const line = Array.isArray(rawRow) ? rawRow : [];
    const name = String(line[0] ?? '').trim();
    const plate = normalizePlate(line[1]);
    if (!name && !plate) return;
    hasAnyRow = true;

    // A plate identifies the row by whoever actually held that specific
    // motorcycle each day, resolved from the month's assignment history — not
    // by name. This is authoritative per day: a day whose plate fails to
    // resolve is reported as an error rather than silently falling back to
    // the (possibly absent or unrelated) name column for that day.
    if (plate) {
      dayArr.forEach((day, colIdx) => {
        const raw = line[colIdx + 2];
        if (raw === '' || raw === null || raw === undefined) return;
        const val = parseNumericCell(raw);
        if (Number.isNaN(val)) {
          errors.push(`صف ${idx + 2}, اليوم ${day}: قيمة غير صحيحة "${String(raw)}"`);
          return;
        }
        if (val < 0) {
          errors.push(`صف ${idx + 2}, اليوم ${day}: القيمة لا يمكن أن تكون سالبة`);
          return;
        }
        const date = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        let employeeId = resolveEmployeeForPlateOnDate(plate, date, assignmentHistory);
        if (!employeeId && assignmentHistory.length === 0) {
          const emp = employees.find((e) => e.vehicle?.plate_number && normalizePlate(e.vehicle.plate_number) === plate);
          if (emp) employeeId = emp.id;
        }
        if (!employeeId) {
          plateDayErrors.push({ row: idx + 2, plate: String(line[1] ?? '').trim(), day });
          return;
        }
        plateResolvedCells.push({ employeeId, date, value: val, row: idx + 2, plate: String(line[1] ?? '').trim() });
      });
      return;
    }

    importedNames.push(name);
    if (!nameRows.has(name)) nameRows.set(name, idx + 2);
    const cells = [];
    dayArr.forEach((day, colIdx) => {
      const raw = line[colIdx + 2];
      if (raw === '' || raw === null || raw === undefined) return;
      const val = parseNumericCell(raw);
      if (Number.isNaN(val)) {
        errors.push(`صف ${idx + 2}, اليوم ${day}: قيمة غير صحيحة "${String(raw)}"`);
        return;
      }
      if (val < 0) {
        errors.push(`صف ${idx + 2}, اليوم ${day}: القيمة لا يمكن أن تكون سالبة`);
        return;
      }
      cells.push({ day, value: val });
    });
    matrixByName.set(name, [...(matrixByName.get(name) ?? []), ...cells]);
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
 */
export function buildFuelImportRows({ matrixByName, nameMapping, plateResolvedCells, metric, year, month, dailyLookup }) {
  const rows = [];

  const pushRow = (employeeId, date, value) => {
    const existing = dailyLookup.get(`${employeeId}::${date}`);
    rows.push({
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

  return rows;
}
