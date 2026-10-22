/**
 * Runs the rules over one file's text. Pure: no filesystem, no git — so the
 * test suite can feed it probe strings and the CLI can feed it real files.
 */
import { RULES } from './rules.mjs';
import { splitCodeAndComments, readDirectives, makeLocator } from './source.mjs';

/** Files that *define* the palette/fonts and so legitimately name raw values. */
const TOKEN_SOURCES = [
  /(^|\/)app\/styles\/index\.css$/,
  /(^|\/)tailwind(\.[\w-]+)?\.(c?js|mjs|ts)$/,
  /(^|\/)shared\/components\/ui\/ColorBadge\.tsx$/,
];

/**
 * Print documents (salary slips, vehicle reports) are standalone HTML rendered
 * into a print window. They cannot read the app's CSS variables, so hard-coded
 * colours and px sizes there are the correct technique, not a violation.
 */
// `style="…"` cannot be JSX (JSX takes style={{}}), so it marks an HTML string builder.
const PRINT_MARKERS = /buildPrintCss|openPrintWindow|printHtml|window\.print\(|@media\s+print|@page\b|<!DOCTYPE html|<html[\s>]|<style[\s>]|document\.write\(|\bstyle="[^"]*:/;

export function classifyFile(path, text) {
  const ext = path.split('.').pop();
  return {
    ext: ext === 'jsx' ? 'tsx' : ext === 'js' || ext === 'mjs' ? 'ts' : ext,
    isTokenSource: TOKEN_SOURCES.some((re) => re.test(path)),
    isPrint: /print/i.test(path.split('/').pop()) || PRINT_MARKERS.test(text),
  };
}

/**
 * @returns {Array<{file, line, column, rule, severity, section, title, message, fix, snippet}>}
 */
export function auditSource(path, text, { only } = {}) {
  const meta = classifyFile(path, text);
  const { code, comments } = splitCodeAndComments(text, { css: meta.ext === 'css' });
  const directives = readDirectives(comments);
  const locate = makeLocator(text);
  const lines = text.split('\n');
  const findings = [];
  const seen = new Map();

  for (const rule of RULES) {
    if (!rule.kinds.includes(meta.ext)) continue;
    if (only && !only.has(rule.id)) continue;
    for (const hit of rule.check({ code, path, ...meta })) {
      const { line, column } = locate(hit.index);
      if (directives.isSuppressed(rule.id, line)) continue;
      // Several hits of one rule on one line read as one problem: merge them.
      const key = `${rule.id}:${line}`;
      if (seen.has(key)) {
        const prev = seen.get(key);
        if (!prev.match.includes(hit.text)) prev.match += `, ${hit.text}`;
        prev.count += 1;
        continue;
      }
      const finding = {
        file: path,
        line,
        column,
        rule: rule.id,
        severity: hit.severity ?? rule.severity,
        section: rule.section,
        title: rule.title,
        message: hit.message ?? rule.title,
        fix: rule.fix,
        match: hit.text,
        snippet: (lines[line - 1] ?? '').trim().slice(0, 160),
        count: 1,
      };
      seen.set(key, finding);
      findings.push(finding);
    }
  }
  return findings.sort((a, b) => a.line - b.line || a.column - b.column);
}
