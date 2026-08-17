/**
 * Removes Telegram bot tokens from anything on its way to a log or a response.
 *
 * `logError` in api/_lib.js JSON-stringifies whatever metadata it is handed, and
 * `getErrorMessage` returns an Error's message verbatim. Both are the right
 * default, but they mean a single careless `{ token }` or an error thrown by a
 * library that echoes the request URL puts a bot credential into stdout — where,
 * in a hosted runtime, it is retained by the log pipeline indefinitely.
 *
 * A bot token grants total control of the bot: reading every message, messaging
 * every linked rider, and re-pointing the webhook. It cannot be rotated silently,
 * because rotation invalidates the webhook secret derived from it. So redaction is
 * applied at the boundary rather than trusted to every call site.
 *
 * The token format is fixed by Telegram: a numeric bot id, a colon, then a 35-ish
 * character secret of URL-safe characters. That shape is specific enough to match
 * on directly, which matters because the most likely leak is not a bare token but
 * one embedded in an api.telegram.org URL inside an error message.
 */

/**
 * `<bot id digits>:<secret>` — Telegram's documented bot token shape.
 *
 * Guarded with `(?<!\d)` rather than `\b`, and that detail is the whole point of the
 * pattern. The most important leak is a token inside an API URL —
 * `…/bot123456789:AAH…/sendMessage` — where `t` immediately precedes the digits, so
 * there IS no word boundary there and `\b` matches nothing. `(?<!\d)` only refuses to
 * start mid-way through a longer digit run, which is the actual thing worth
 * preventing.
 */
const TOKEN_PATTERN = /(?<!\d)\d{6,12}:[A-Za-z0-9_-]{20,}/gu;

/** The replacement. Keeps logs readable and diffable without carrying the value. */
export const REDACTED = '[REDACTED_BOT_TOKEN]';

/**
 * Replaces every bot-token-shaped substring in `value` with {@link REDACTED}.
 *
 * Non-strings pass through untouched — callers use {@link redactDeep} for
 * structures. A string that happens to contain a token inside a longer URL is
 * still redacted, because the pattern is not anchored.
 */
export function redactTokens(value) {
  if (typeof value !== 'string') return value;
  return value.replace(TOKEN_PATTERN, REDACTED);
}

/**
 * Redacts tokens throughout a structure, and additionally blanks any property
 * whose NAME says it holds a credential.
 *
 * Two mechanisms because they fail differently. Pattern matching catches tokens
 * that arrive somewhere nobody expected — inside a URL, inside a nested error
 * message. Key matching catches a token whose value does not match the pattern,
 * which is exactly what happens with a truncated, malformed, or test token: the
 * kind of value a developer is most likely to log while debugging why it is
 * malformed.
 *
 * Cycles are tolerated (a wrapped fetch error can reference its own request) and
 * depth is bounded, because this runs on the error path where the input shape is
 * least predictable and an exception here would replace a useful log line with
 * nothing.
 */
const SECRET_KEY_PATTERN = /token|secret|authorization|api[_-]?key|service[_-]?role/iu;
const MAX_DEPTH = 6;

export function redactDeep(input, depth = 0, seen = new WeakSet()) {
  if (typeof input === 'string') return redactTokens(input);
  if (input === null || typeof input !== 'object') return input;
  if (depth >= MAX_DEPTH) return '[REDACTED_DEPTH]';
  if (seen.has(input)) return '[REDACTED_CYCLE]';
  seen.add(input);

  if (Array.isArray(input)) return input.map((item) => redactDeep(item, depth + 1, seen));

  // An Error's own enumerable keys are usually empty, so name/message are lifted
  // out explicitly — otherwise redactDeep(error) returns `{}` and the log says
  // nothing at all, which is a worse outcome than a redacted message.
  if (input instanceof Error) {
    return { name: input.name, message: redactTokens(input.message) };
  }

  const output = {};
  for (const [key, value] of Object.entries(input)) {
    output[key] = SECRET_KEY_PATTERN.test(key) ? REDACTED : redactDeep(value, depth + 1, seen);
  }
  return output;
}

/**
 * Wraps a logger so every message and metadata object is redacted first.
 *
 * Used instead of calling `logError` directly from Telegram code. The wrapper is
 * the enforcement point: a future handler that logs `{ bot }` — where `bot`
 * carries a token — is safe by construction rather than safe by review.
 */
export function redactingLogger(logImpl) {
  return (message, meta = {}) => logImpl(redactTokens(String(message)), redactDeep(meta));
}
