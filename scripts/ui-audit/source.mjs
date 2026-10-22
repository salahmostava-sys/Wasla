/**
 * Source preparation for the UI audit: separates code from comments without
 * moving a single character, so every finding keeps its real line/column.
 *
 * لماذا لا نستخدم محلّل TypeScript كاملاً؟ القواعد هنا نصّية (أسماء Tailwind، ألوان،
 * إيموجي) ولا تحتاج شجرة AST؛ والأداة يجب أن تعمل بـ Node وحده بلا أي اعتماديات
 * حتى تشتغل في husky وفي CI قبل `npm ci` وعلى أي جهاز.
 */

/**
 * Blanks out comments (// and /* *\/) while preserving strings, template
 * literals and newlines. Returns the blanked code plus the comments themselves
 * (with their line numbers) so ignore-directives can be read from them.
 *
 * The lexer is deliberately small: it tracks ', ", ` and template `${}` depth.
 * Regex literals are not tokenised; a `//` inside a regex literal is rare in UI
 * code and at worst blanks the rest of that one line.
 */
export function splitCodeAndComments(text, { css = false } = {}) {
  const out = text.split('');
  const comments = [];
  let i = 0;
  let line = 1;
  const templateStack = []; // brace depth at which each open template's `${` started
  let braceDepth = 0;

  const blank = (from, to) => {
    for (let k = from; k < to; k += 1) if (out[k] !== '\n') out[k] = ' ';
  };

  while (i < text.length) {
    const ch = text[i];
    const next = text[i + 1];

    if (ch === '\n') { line += 1; i += 1; continue; }

    // Line comment (not in CSS — `//` is valid inside url() there).
    if (!css && ch === '/' && next === '/') {
      const end = text.indexOf('\n', i);
      const stop = end === -1 ? text.length : end;
      comments.push({ line, text: text.slice(i + 2, stop) });
      blank(i, stop);
      i = stop;
      continue;
    }

    // Block comment.
    if (ch === '/' && next === '*') {
      const end = text.indexOf('*/', i + 2);
      const stop = end === -1 ? text.length : end + 2;
      const body = text.slice(i + 2, end === -1 ? text.length : end);
      const startLine = line;
      body.split('\n').forEach((part, idx) => comments.push({ line: startLine + idx, text: part }));
      line += (text.slice(i, stop).match(/\n/g) || []).length;
      blank(i, stop);
      i = stop;
      continue;
    }

    // Quoted strings — skip over them untouched.
    if (ch === '"' || ch === "'") {
      let j = i + 1;
      while (j < text.length && text[j] !== ch && text[j] !== '\n') {
        if (text[j] === '\\') j += 1;
        j += 1;
      }
      i = j + 1;
      continue;
    }

    if (!css && ch === '`') {
      // Scan the template body until its closing backtick or the next `${`.
      let j = i + 1;
      while (j < text.length) {
        if (text[j] === '\\') { j += 2; continue; }
        if (text[j] === '\n') line += 1;
        if (text[j] === '`') break;
        if (text[j] === '$' && text[j + 1] === '{') {
          templateStack.push(braceDepth);
          braceDepth += 1;
          j += 2;
          break;
        }
        j += 1;
      }
      i = text[j - 1] === '{' && text[j - 2] === '$' ? j : j + 1;
      continue;
    }

    if (!css && ch === '{') { braceDepth += 1; i += 1; continue; }
    if (!css && ch === '}') {
      braceDepth -= 1;
      if (templateStack.length && templateStack[templateStack.length - 1] === braceDepth) {
        // Back inside a template body: resume scanning it as template text.
        templateStack.pop();
        let j = i + 1;
        while (j < text.length) {
          if (text[j] === '\\') { j += 2; continue; }
          if (text[j] === '\n') line += 1;
          if (text[j] === '`') { j += 1; break; }
          if (text[j] === '$' && text[j + 1] === '{') {
            templateStack.push(braceDepth);
            braceDepth += 1;
            j += 2;
            break;
          }
          j += 1;
        }
        i = j;
        continue;
      }
      i += 1;
      continue;
    }

    i += 1;
  }

  return { code: out.join(''), comments };
}

const DIRECTIVE = /ui-audit-(ignore-next-line|ignore-line|ignore-file)\b([^\n*]*)/;

/**
 * Reads suppression comments:
 *   // ui-audit-ignore-next-line rule-a, rule-b  -- reason
 *   // ui-audit-ignore-line rule-a
 *   /* ui-audit-ignore-file hex-literal -- print document *\/
 * An empty rule list suppresses every rule. Text after `--` is the reason.
 */
export function readDirectives(comments) {
  const byLine = new Map();
  const file = new Set();
  let fileAll = false;

  for (const { line, text } of comments) {
    const match = DIRECTIVE.exec(text);
    if (!match) continue;
    const [, kind, rest] = match;
    const rules = rest.split('--')[0].split(/[\s,]+/).map((r) => r.trim()).filter(Boolean);
    if (kind === 'ignore-file') {
      if (rules.length === 0) fileAll = true;
      rules.forEach((r) => file.add(r));
      continue;
    }
    const target = kind === 'ignore-next-line' ? line + 1 : line;
    const entry = byLine.get(target) ?? { all: false, rules: new Set() };
    if (rules.length === 0) entry.all = true;
    rules.forEach((r) => entry.rules.add(r));
    byLine.set(target, entry);
  }

  return {
    isSuppressed(rule, line) {
      if (fileAll || file.has(rule)) return true;
      const entry = byLine.get(line);
      return !!entry && (entry.all || entry.rules.has(rule));
    },
  };
}

/** Returns the opening JSX tag that starts at `index` (handles `{}` and multi-line props). */
export function readJsxOpeningTag(code, index) {
  let depth = 0;
  let quote = null;
  for (let j = index + 1; j < code.length; j += 1) {
    const c = code[j];
    if (quote) {
      if (c === '\\') { j += 1; continue; }
      if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') { quote = c; continue; }
    if (c === '{') depth += 1;
    else if (c === '}') depth -= 1;
    else if (c === '>' && depth === 0) return code.slice(index, j + 1);
  }
  return code.slice(index);
}

/** Line/column (1-based) of a character offset. */
export function makeLocator(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i += 1) if (text[i] === '\n') starts.push(i + 1);
  return (offset) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= offset) lo = mid; else hi = mid - 1;
    }
    return { line: lo + 1, column: offset - starts[lo] + 1 };
  };
}
