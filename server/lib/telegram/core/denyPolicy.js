/**
 * The hard deny list. Enforced server-side, by role, before any handler runs.
 *
 * ── What this is for ────────────────────────────────────────────────────────
 *
 * The operations group is a Telegram group. Its membership is managed in Telegram,
 * not in Wasla: a dispatcher adds a colleague, a contractor is invited for one
 * shift, someone's phone is unlocked on a table. Whatever the group can be asked
 * to print, treat as printed to all of them, permanently, in a chat log that
 * Telegram will happily forward.
 *
 * Payroll cannot be in that set. Not "should be permission-checked" — cannot be
 * reachable at all, because the failure is unrecoverable: a salary figure read
 * aloud in a group cannot be unsent. IBAN review is a separately authorized
 * operations workflow and is not classified as payroll by this module.
 *
 * ── Why a deny list and not just an allow list ──────────────────────────────
 *
 * The routers do use allow lists — a role reaches only the capabilities it is
 * given. That is the primary control and it is sufficient while it is correct.
 * This is the layer that assumes it will eventually not be.
 *
 * The realistic breach is not someone typing `/salary` into the group. It is a T5
 * feature that legitimately needs employee data — a rider card, a compliance
 * report, a CSV export — reaching for a query that happens to select a wider set
 * of columns, in a file whose author never thought about the group. An allow list
 * says that feature is permitted; only a deny list says the payroll columns are
 * not, whoever is asking and however they got there.
 *
 * So this module is checked both ways: capability identifiers on the way in, and
 * outbound text on the way out.
 */

import {
  TELEGRAM_BOT_ROLE_EXECUTIVE,
  TELEGRAM_BOT_ROLE_OPERATIONS,
  TELEGRAM_BOT_ROLE_RIDER,
  assertTelegramBotRole,
} from './botRoles.js';

/**
 * Capability families that are payroll-sensitive.
 *
 * Matched as prefixes against dotted capability ids (`finance.salary.view`), so a
 * capability added later under an existing family is denied by default rather than
 * by remembering to extend this list.
 */
export const PAYROLL_CAPABILITY_PREFIXES = Object.freeze([
  'finance.salary',
  'finance.payroll',
  'finance.deduction.personal',
  'employee.salary',
  'payroll',
  'salary',
]);

/**
 * Per-role deny sets.
 *
 * The rider bot is NOT denied payroll wholesale, and that is deliberate: a rider
 * submitting their own IBAN update is an existing, wanted feature, and their own
 * salary is their own data. Rider containment is a SCOPE problem — one employee,
 * never another — and it belongs in authorization.js where scope lives. Encoding
 * it here as a deny would either block the real feature or give the false
 * impression that this file is what keeps riders apart.
 *
 * The executive bot is also not denied here. §26 requires executive finance access
 * to be explicitly configured per domain, which is an allow-list question about
 * that executive's permissions, not a blanket prohibition on the bot.
 *
 * The operations group is denied, absolutely and without a permission that can
 * lift it, for the reasons at the top of this file.
 */
const DENIED_CAPABILITY_PREFIXES_BY_ROLE = Object.freeze({
  [TELEGRAM_BOT_ROLE_RIDER]: Object.freeze([]),
  [TELEGRAM_BOT_ROLE_OPERATIONS]: PAYROLL_CAPABILITY_PREFIXES,
  [TELEGRAM_BOT_ROLE_EXECUTIVE]: Object.freeze([]),
});

/** Normalizes a capability id: lowercase, trimmed, non-strings become ''. */
function normalizeCapability(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

/**
 * True when `capability` falls under a payroll-sensitive family for this role.
 *
 * Prefix matching is boundary-aware: `finance.salary` matches `finance.salary` and
 * `finance.salary.view`, but not `finance.salaryless` — otherwise the list would
 * deny unrelated capabilities that merely share a spelling.
 */
export function isDeniedCapability(role, capability) {
  const prefixes = DENIED_CAPABILITY_PREFIXES_BY_ROLE[assertTelegramBotRole(role)];
  const normalized = normalizeCapability(capability);
  if (normalized === '') return false;
  return prefixes.some((prefix) => normalized === prefix || normalized.startsWith(`${prefix}.`));
}

/**
 * Command and callback tokens that reach for payroll, in both languages.
 *
 * This catches the direct attempt — `/salary` typed into the group, or
 * `callback_data: "finance:payroll:list"` crafted by hand against a legitimate
 * inline keyboard. Such input is refused before any handler sees it, so a handler
 * does not have to be the thing that recognises it.
 *
 * Arabic terms are included because the group's operating language is Arabic and
 * an English-only list would be theatre.
 */
const PAYROLL_TEXT_TERMS = Object.freeze([
  'salary', 'salaries', 'payroll', 'pay_roll', 'payslip', 'pay_slip', 'payslips',
  'wage', 'wages',
  'salary_slip', 'salary_scheme', 'salary_type', 'salary_calculation', 'salary_amount',
  'base_salary', 'gross_salary', 'net_salary', 'monthly_salary', 'payroll_total',
  'net_pay', 'netpay', 'salary_deduction', 'payroll_deduction', 'deduction_amount',
  'compensation_amount',
  'راتب', 'رواتب', 'مرتب', 'مرتبات', 'اجر', 'اجور', 'كشف_راتب', 'قسيمة',
  'صافي_الراتب', 'اجمالي_الراتب',
  // `مسير` ("payroll register") is deliberately NOT a standalone term: after ة→ه
  // folding it is a prefix of `مسيرة` ("procession", "career path"), so as a lone
  // token it refuses ordinary sentences like `مسيرة الموظف`. It appears only in the
  // phrases that actually mean payroll — and `مسير الرواتب` is caught by `رواتب`
  // regardless, so nothing is lost by requiring the second word.
  'مسير_رواتب', 'مسير_الرواتب', 'مسير_الراتب',
]);

/**
 * Arabic proclitics that may be attached in front of a payroll noun.
 *
 * Enumerated, not inferred. Arabic writes the definite article and several
 * conjunctions/prepositions as part of the word, so `الرواتب`, `والرواتب` and
 * `للرواتب` are all the same request — but nothing about the SHAPE of a word says
 * which leading letters are a clitic and which are root consonants. `تاجر`
 * ("merchant") and `مهاجر` ("migrant") both end in the letters of `اجر` ("wage")
 * without containing the word at all.
 *
 * A generic "strip anything from the front" rule cannot tell those apart, which is
 * exactly the bug this list replaces. Listing the real clitics means an unrelated
 * word is only ever matched if someone adds its actual prefix here by mistake.
 */
const ARABIC_PREFIXES = Object.freeze([
  '', 'ال', 'و', 'وال', 'ب', 'بال', 'ل', 'لل', 'ك', 'كال', 'ف', 'فال',
]);

/**
 * Arabic enclitics that may be attached after a payroll noun.
 *
 * Possessive pronouns (`راتبي` — my salary, `راتبه` — his salary) and the sound
 * plural endings. `ه` is included and is what forces `مسير` out of the term list
 * above: `مسيره` is a legitimate possessive of a payroll register AND the folded
 * form of the unrelated `مسيرة`, and the pronoun is worth more than the term.
 */
const ARABIC_SUFFIXES = Object.freeze([
  '', 'ي', 'ه', 'ها', 'هم', 'هن', 'كم', 'كن', 'ك', 'نا', 'ات', 'ون', 'ين',
]);

const ARABIC_LETTER = /[؀-ۿ]/u;

/** Splits normalized text into tokens. `normalizeDenyText` already unified separators. */
function denyTokens(value) {
  return normalizeDenyText(value).split('_').filter(Boolean);
}

/**
 * Every surface form one term token may legitimately wear.
 *
 * For Arabic that is the clitic cross-product; for Latin it is the token itself,
 * because English marks its boundaries with the separators `normalizeDenyText`
 * already turned into token breaks. Precomputed into a Set so matching is a lookup
 * rather than a scan over ~150 concatenations per token per message.
 */
function surfaceForms(termToken, isArabic) {
  if (!isArabic) return new Set([termToken]);
  const forms = new Set();
  for (const prefix of ARABIC_PREFIXES) {
    for (const suffix of ARABIC_SUFFIXES) forms.add(`${prefix}${termToken}${suffix}`);
  }
  return forms;
}

/** Terms compiled once at module load into token-sequence matchers. */
const PAYROLL_TERM_MATCHERS = PAYROLL_TEXT_TERMS.map((term) => {
  const isArabic = ARABIC_LETTER.test(term);
  return denyTokens(term).map((token) => surfaceForms(token, isArabic));
}).filter((sequence) => sequence.length > 0);

/**
 * True when `tokens` contains `sequence` as consecutive whole tokens.
 *
 * Consecutive rather than merely present, so a multi-word term means the phrase and
 * not its words scattered across a sentence.
 */
function containsTokenSequence(tokens, sequence) {
  if (sequence.length > tokens.length) return false;
  for (let start = 0; start <= tokens.length - sequence.length; start += 1) {
    let matched = true;
    for (let offset = 0; offset < sequence.length; offset += 1) {
      if (!sequence[offset].has(tokens[start + offset])) {
        matched = false;
        break;
      }
    }
    if (matched) return true;
  }
  return false;
}

/**
 * Folds Arabic orthographic variation so one spelling in the list covers the rest.
 *
 * Arabic has several ways to write the same word that a human reads identically:
 * hamza forms of alef (ا أ إ آ), ta marbuta versus ha (ة/ه), alef maksura versus
 * ya (ى/ي), plus optional diacritics and tatweel. `الرواتب` and `الروآتب` are the
 * same request. Without folding, the deny list is a spelling quiz that the attacker
 * gets unlimited attempts at.
 *
 * Latin text is lowercased, and the separators people substitute for each other
 * (`-`, `_`, `.`, `:`, `'`, space) collapse to `_` so `/salary-list`, `salary:list`
 * and `salary list` are one term.
 *
 * A lower→upper transition also becomes a separator, before the lowercasing that
 * would erase it. Callback data and capability ids in this codebase are written in
 * camelCase as often as snake_case, and once matching is token-based (see
 * {@link isPayrollSensitiveText}) `salaryReport` would otherwise tokenize as one
 * unrecognised word. This is the only place that boundary is visible.
 */
export function normalizeDenyText(value) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/(\p{Ll}|\p{N})(\p{Lu})/gu, '$1_$2')
    .toLowerCase()
    // NFKD first, so a precomposed أ (U+0623) becomes alef + a combining hamza that
    // the next step strips. Without the decomposition, folding would have to
    // enumerate every precomposed form AND every decomposed one.
    .normalize('NFKD')
    .replace(/[\u200B-\u200D\uFEFF]/gu, '')
    .replace(/[\u0300-\u036F]/gu, '')
    // The full Arabic combining block (U+064B–U+065F) plus the superscript alef
    // (U+0670) and tatweel (U+0640). Narrower than this and the hamza marks NFKD
    // just produced survive, which is precisely the case a variant spelling hits.
    .replace(/[ً-ٰٟـ]/gu, '')
    .replace(/[آأإاٱ]/gu, 'ا')
    .replace(/ة/gu, 'ه')
    .replace(/ى/gu, 'ي')
    // `@` counts as a separator because Telegram uses it to address a command to a
    // specific bot in a group: `/salary@wasla_ops_bot` is how the payroll request
    // actually arrives there. Without the break it tokenizes as `salary@wasla` and
    // slips past a whole-token match — the one case that matters most.
    .replace(/[\s_\-.:/\\'’@]+/gu, '_')
    .replace(/_+/gu, '_');
}

/**
 * True when the text reaches for payroll data.
 *
 * Matching is on whole normalized tokens and contiguous token phrases — never on
 * raw substrings. The previous implementation stripped separators and asked
 * `includes()`, which denied `sewage` (contains `wage`), `تاجر` and `مهاجر` (contain
 * the letters of `اجر`) and `مسيرة الموظف` (starts with `مسير`). Those are ordinary
 * words, and a payroll screen that refuses them trains operators to route around the
 * bot — which costs more security than the substring rule ever bought.
 *
 * Being token-based loses nothing against the embedded cases the substring rule
 * existed for, because `normalizeDenyText` already turns `:`, `-`, `.`, `/` and
 * whitespace into token breaks: `req:approve:salary:123` tokenizes to
 * `[req, approve, salary, 123]` and still matches.
 *
 * The router applies this to a group message's full text, not just its leading
 * command token, because in this bot plain text IS a command surface — the existing
 * operator console dispatches on button labels like `📊 ملخص اليوم`, not on slash
 * commands. Screening only `/`-prefixed input would leave that surface open.
 *
 * The residual cost is that a human message in the group that genuinely says
 * "salary" is treated as a request and refused. That is still the right way to be
 * wrong: the refusal is a message nobody needed, whereas the alternative failure
 * prints a salary figure to a group chat.
 */
export function isPayrollSensitiveText(value) {
  const tokens = denyTokens(value);
  if (tokens.length === 0) return false;
  return PAYROLL_TERM_MATCHERS.some((sequence) => containsTokenSequence(tokens, sequence));
}

/** Thrown by the assertions below. Carries no detail about what was denied. */
export class TelegramDeniedError extends Error {
  constructor(message, { role, reason }) {
    super(message);
    this.name = 'TelegramDeniedError';
    this.role = role;
    this.reason = reason;
  }
}

/** Throws unless `capability` is permitted for `role`. */
export function assertCapabilityAllowed(role, capability) {
  if (isDeniedCapability(role, capability)) {
    throw new TelegramDeniedError('This information is not available in this chat', {
      role,
      reason: 'payroll_denied',
    });
  }
}

/**
 * The inbound gate for the operations bot: screens command text and callback data.
 *
 * Only applied to the operations role. Applying it to the rider bot would refuse
 * `/iban SA...`, which is a rider legitimately updating their own bank details.
 */
export function assertOperationsRequestAllowed(role, { commandText, callbackData } = {}) {
  if (assertTelegramBotRole(role) !== TELEGRAM_BOT_ROLE_OPERATIONS) return;
  for (const candidate of [commandText, callbackData]) {
    if (isPayrollSensitiveText(candidate)) {
      throw new TelegramDeniedError('This information is not available in this chat', {
        role,
        reason: 'payroll_denied',
      });
    }
  }
}

/**
 * Employee columns that must never be selected for an operations-group surface.
 *
 * The list a T5 query builder is expected to consult. Naming the columns is what
 * makes the rule checkable — "don't show salary" is advice, `base_salary` is a
 * string a test can assert against a select list.
 */
export const PAYROLL_EMPLOYEE_COLUMNS = Object.freeze([
  'salary',
  'base_salary',
  'gross_salary',
  'net_salary',
  'monthly_salary',
  'salary_amount',
  'salary_type',
  'salary_scheme',
  'salary_scheme_id',
  'salary_slip',
  'payroll',
  'payroll_total',
  'payroll_deduction',
  'deduction_amount',
  'compensation_amount',
  'allowances',
]);

const PAYROLL_FIELD_SET = new Set(PAYROLL_EMPLOYEE_COLUMNS);

function normalizedFieldName(value) {
  return String(value).trim().toLowerCase().replace(/[\s-]+/gu, '_');
}

/**
 * The last line: refuses to emit a payload that carries a payroll column value.
 *
 * Runs on the way out, against the assembled row, because by then it no longer
 * matters which handler assembled it or why it thought that was fine. Throwing
 * rather than stripping is intentional — silently deleting a field turns a
 * containment breach into a cosmetic bug nobody investigates, and the caller
 * asking for a denied column is itself the defect to fix.
 */
export function assertNoPayrollFields(role, payload) {
  if (assertTelegramBotRole(role) !== TELEGRAM_BOT_ROLE_OPERATIONS) return payload;
  if (!payload || typeof payload !== 'object') return payload;

  const visited = new WeakSet();
  const inspect = (value) => {
    if (!value || typeof value !== 'object' || visited.has(value)) return;
    visited.add(value);
    for (const [key, nestedValue] of Object.entries(value)) {
      const column = normalizedFieldName(key);
      // Exact membership alone only caught the literal listed columns — a plural
      // ("payroll_slips"), a nested "_id"/"_send_batch" suffix, or any other
      // salary/payroll-family key slipped through untouched. isPayrollSensitiveText
      // is the same boundary-aware/token matcher the inbound text and callback
      // screen already uses, so a key is denied exactly when the SAME word would
      // be denied as typed text — no second, differently-tuned matcher to keep in
      // sync, and the false-positive protection (sewage, تاجر, مهاجر, مسيرة الموظف)
      // and the IBAN allowance both come along for free.
      const isPayrollColumn = PAYROLL_FIELD_SET.has(column) || isPayrollSensitiveText(key);
      if (isPayrollColumn && nestedValue !== null && nestedValue !== undefined) {
        throw new TelegramDeniedError(`Payroll column ${column} may not be sent to the operations group`, {
          role,
          reason: 'payroll_column_denied',
        });
      }
      inspect(nestedValue);
    }
  };

  inspect(payload);
  return payload;
}
