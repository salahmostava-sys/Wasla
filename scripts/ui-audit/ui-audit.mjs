#!/usr/bin/env node
/**
 * أداة مراجعة الواجهة (UI audit) — تفحص كود الواجهة مقابل DESIGN.md.
 *
 *   npm run audit:ui                       فحص كل الواجهة (مع خط الأساس baseline)
 *   npm run audit:ui -- --changed          الملفات المعدّلة فقط (مقارنة بـ HEAD)
 *   npm run audit:ui -- --staged           الملفات في git staging (لـ husky)
 *   npm run audit:ui -- frontend/modules/salaries
 *   npm run audit:ui -- --rule emoji,transition-all
 *   npm run audit:ui -- --verbose          يُظهر info والمخالفات المسجّلة في baseline
 *   npm run audit:ui -- --json > ui.json   مخرجات للأدوات
 *   npm run audit:ui -- --update-baseline  يقبل الوضع الحالي كخط أساس
 *   npm run audit:ui -- --no-baseline      يتجاهل خط الأساس ويعرض كل شيء
 *   npm run audit:ui -- --list-rules
 *
 * خط الأساس: الكود الحالي فيه مخالفات قديمة. بدل إصلاحها كلها قبل تفعيل الأداة،
 * يُسجَّل عددها لكل (ملف، قاعدة) في baseline.json؛ ويفشل الفحص فقط إذا *زاد* العدد.
 * أي ملف تُصلحه يُنقص العدد — شغّل --update-baseline لتثبيت التحسّن.
 *
 * Exit code: 1 عند وجود error جديد، أو warnings أكثر من --max-warnings.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditSource } from './engine.mjs';
import { RULES, RULE_IDS } from './rules.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '../..');
const BASELINE_PATH = path.join(HERE, 'baseline.json');
const DEFAULT_ROOTS = ['frontend/app', 'frontend/modules', 'frontend/shared'];
const EXTENSIONS = new Set(['.tsx', '.ts', '.css', '.jsx']);
const SKIP_DIRS = new Set(['node_modules', 'dist', 'coverage', 'test', 'tests', '__tests__', 'e2e', 'playwright', 'mocks', '.tmp']);
const SKIP_FILE = /\.(test|spec|stories|d)\.[cm]?[jt]sx?$|vite-env\.d\.ts$/;

const C = process.stdout.isTTY && !process.env.NO_COLOR
  ? { red: '\x1b[31m', yellow: '\x1b[33m', cyan: '\x1b[36m', green: '\x1b[32m', dim: '\x1b[2m', bold: '\x1b[1m', reset: '\x1b[0m' }
  : { red: '', yellow: '', cyan: '', green: '', dim: '', bold: '', reset: '' };
const SEV_COLOR = { error: C.red, warning: C.yellow, info: C.cyan };
const SEV_LABEL = { error: 'error', warning: 'warn ', info: 'info ' };

function parseArgs(argv) {
  const opts = { paths: [], json: false, verbose: false, changed: false, staged: false, baseline: true, updateBaseline: false, maxWarnings: Infinity, rules: null, listRules: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--json') opts.json = true;
    else if (a === '--verbose' || a === '-v') opts.verbose = true;
    else if (a === '--changed') opts.changed = true;
    else if (a === '--staged') opts.staged = true;
    else if (a === '--no-baseline') opts.baseline = false;
    else if (a === '--update-baseline') opts.updateBaseline = true;
    else if (a === '--list-rules') opts.listRules = true;
    else if (a === '--max-warnings') opts.maxWarnings = Number(argv[++i]);
    else if (a.startsWith('--max-warnings=')) opts.maxWarnings = Number(a.split('=')[1]);
    else if (a === '--rule' || a === '--rules') opts.rules = new Set(argv[++i].split(','));
    else if (a.startsWith('--rule=')) opts.rules = new Set(a.split('=')[1].split(','));
    else if (a === '--help' || a === '-h') { console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('*/')[0]); process.exit(0); }
    else if (a.startsWith('-')) { console.error(`Unknown option: ${a}`); process.exit(2); }
    else opts.paths.push(a);
  }
  if (opts.rules) {
    const unknown = [...opts.rules].filter((r) => !RULE_IDS.has(r));
    if (unknown.length) { console.error(`Unknown rule(s): ${unknown.join(', ')}. Use --list-rules.`); process.exit(2); }
  }
  return opts;
}

const toRepoPath = (abs) => path.relative(REPO_ROOT, abs).split(path.sep).join('/');

function isAuditable(rel) {
  if (!EXTENSIONS.has(path.extname(rel))) return false;
  if (SKIP_FILE.test(rel)) return false;
  if (!rel.startsWith('frontend/')) return false;
  return !rel.split('/').some((seg) => SKIP_DIRS.has(seg));
}

function walk(absDir, out) {
  for (const entry of readdirSync(absDir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name) && !entry.name.startsWith('.')) walk(path.join(absDir, entry.name), out);
    } else {
      out.push(path.join(absDir, entry.name));
    }
  }
  return out;
}

function gitFiles(args) {
  try {
    return execFileSync('git', args, { cwd: REPO_ROOT, encoding: 'utf8' }).split('\n').map((s) => s.trim()).filter(Boolean);
  } catch {
    console.error(`${C.red}git ${args.join(' ')} failed — is this a git checkout?${C.reset}`);
    process.exit(2);
  }
}

function collectFiles(opts) {
  let rels;
  if (opts.staged) {
    rels = gitFiles(['diff', '--cached', '--name-only', '--diff-filter=ACMR']);
  } else if (opts.changed) {
    rels = [
      ...gitFiles(['diff', '--name-only', '--diff-filter=ACMR', 'HEAD']),
      ...gitFiles(['ls-files', '--others', '--exclude-standard']),
    ];
  } else {
    const roots = opts.paths.length ? opts.paths : DEFAULT_ROOTS;
    rels = roots.flatMap((p) => {
      const abs = path.resolve(opts.paths.length ? process.cwd() : REPO_ROOT, p);
      if (!existsSync(abs)) { console.error(`${C.yellow}skip: ${p} not found${C.reset}`); return []; }
      return statSync(abs).isDirectory() ? walk(abs, []).map(toRepoPath) : [toRepoPath(abs)];
    });
  }
  return [...new Set(rels)].filter(isAuditable).sort();
}

const baselineKey = (f) => `${f.file}::${f.rule}`;

function loadBaseline() {
  if (!existsSync(BASELINE_PATH)) return null;
  return JSON.parse(readFileSync(BASELINE_PATH, 'utf8')).counts ?? {};
}

function writeBaseline(findings) {
  const counts = {};
  for (const f of findings) if (f.severity !== 'info') counts[baselineKey(f)] = (counts[baselineKey(f)] ?? 0) + 1;
  const sorted = Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(BASELINE_PATH, `${JSON.stringify({
    description: 'UI audit baseline: accepted pre-existing violations per file::rule. The audit fails only when a count grows. Regenerate with `npm run audit:ui -- --update-baseline` after fixing.',
    counts: sorted,
  }, null, 2)}\n`);
  return Object.keys(sorted).length;
}

/** Marks findings covered by the baseline; returns per-key info for reporting. */
function applyBaseline(findings, baseline) {
  const groups = new Map();
  for (const f of findings) {
    if (f.severity === 'info') continue;
    const k = baselineKey(f);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(f);
  }
  const improved = [];
  for (const [k, list] of groups) {
    const allowed = baseline?.[k] ?? 0;
    if (list.length <= allowed) list.forEach((f) => { f.baselined = true; });
    else if (allowed > 0) list.forEach((f) => { f.note = `${list.length} الآن مقابل ${allowed} في baseline`; });
  }
  for (const [k, allowed] of Object.entries(baseline ?? {})) {
    const now = groups.get(k)?.length ?? 0;
    if (now < allowed) improved.push({ key: k, from: allowed, to: now });
  }
  return improved;
}

function printRules() {
  for (const r of RULES) {
    console.log(`${SEV_COLOR[r.severity]}${SEV_LABEL[r.severity]}${C.reset} ${C.bold}${r.id.padEnd(24)}${C.reset} ${C.dim}${r.section.padEnd(6)}${C.reset} ${r.title}`);
    console.log(`${' '.repeat(32)}${C.dim}${r.fix}${C.reset}`);
  }
}

function printReport(findings, { verbose, improved, scanned }) {
  const visible = findings.filter((f) => verbose || (!f.baselined && f.severity !== 'info'));
  const byFile = new Map();
  for (const f of visible) {
    if (!byFile.has(f.file)) byFile.set(f.file, []);
    byFile.get(f.file).push(f);
  }
  for (const [file, list] of byFile) {
    console.log(`\n${C.bold}${file}${C.reset}`);
    for (const f of list) {
      const dim = f.baselined ? C.dim : '';
      console.log(`  ${dim}${SEV_COLOR[f.severity]}${SEV_LABEL[f.severity]}${C.reset}${dim} ${String(f.line).padStart(4)}:${String(f.column).padEnd(3)} ${f.message}  ${C.dim}${f.rule}${f.baselined ? ' (baseline)' : ''}${C.reset}`);
      console.log(`  ${C.dim}            ${f.snippet}${C.reset}`);
      if (f.note) console.log(`  ${C.dim}            ↳ ${f.note}${C.reset}`);
    }
  }

  const fresh = findings.filter((f) => !f.baselined);
  const count = (sev, list = fresh) => list.filter((f) => f.severity === sev).length;

  // Per-rule tally of new findings, with the fix, so the summary alone is actionable.
  const perRule = new Map();
  for (const f of fresh) if (f.severity !== 'info') perRule.set(f.rule, (perRule.get(f.rule) ?? 0) + 1);
  if (perRule.size) {
    console.log(`\n${C.bold}حسب القاعدة${C.reset}`);
    for (const [id, n] of [...perRule].sort((a, b) => b[1] - a[1])) {
      const r = RULES.find((x) => x.id === id);
      console.log(`  ${String(n).padStart(4)}  ${id.padEnd(24)} ${C.dim}${r.fix}${C.reset}`);
    }
  }

  const baselined = findings.filter((f) => f.baselined).length;
  console.log(`\n${C.dim}${'─'.repeat(60)}${C.reset}`);
  console.log(`فُحص ${scanned} ملف — ${C.red}${count('error')} error${C.reset} · ${C.yellow}${count('warning')} warning${C.reset} · ${C.cyan}${count('info')} info${C.reset}${baselined ? ` ${C.dim}· ${baselined} مسجّلة في baseline${C.reset}` : ''}`);
  if (improved.length) {
    console.log(`${C.green}تحسّن: ${improved.length} (ملف، قاعدة) أقل من baseline — شغّل npm run audit:ui -- --update-baseline لتثبيته.${C.reset}`);
  }
  if (!verbose && (count('info') || baselined)) console.log(`${C.dim}--verbose لعرض info والمخالفات القديمة.${C.reset}`);
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.listRules) { printRules(); return; }

  const files = collectFiles(opts);
  const findings = files.flatMap((rel) => auditSource(rel, readFileSync(path.join(REPO_ROOT, rel), 'utf8'), { only: opts.rules }));

  if (opts.updateBaseline) {
    if (opts.changed || opts.staged || opts.paths.length || opts.rules) {
      console.error('--update-baseline must run over the whole UI (no paths, --changed, --staged or --rule).');
      process.exit(2);
    }
    const n = writeBaseline(findings);
    console.log(`baseline.json: ${n} (file, rule) entries, ${findings.filter((f) => f.severity !== 'info').length} findings accepted.`);
    return;
  }

  const baseline = opts.baseline ? loadBaseline() : null;
  const improved = applyBaseline(findings, baseline);

  if (opts.json) {
    process.stdout.write(`${JSON.stringify({ scanned: files.length, findings, improved }, null, 2)}\n`);
  } else {
    printReport(findings, { verbose: opts.verbose, improved, scanned: files.length });
  }

  const fresh = findings.filter((f) => !f.baselined);
  const errors = fresh.filter((f) => f.severity === 'error').length;
  const warnings = fresh.filter((f) => f.severity === 'warning').length;
  if (errors > 0 || warnings > opts.maxWarnings) process.exitCode = 1;
}

main();
