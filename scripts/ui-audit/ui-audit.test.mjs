/**
 * Probe tests for the UI audit rules: each rule must fire on a known violation
 * and stay quiet on the sanctioned alternative — a rule that only ever passes
 * proves nothing, and one that fires on correct code trains people to ignore it.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { auditSource } from './engine.mjs';
import { splitCodeAndComments } from './source.mjs';

const TSX = 'frontend/modules/demo/Demo.tsx';
const rulesIn = (src, file = TSX) => auditSource(file, src).map((f) => f.rule);
const fires = (rule, src, file) => assert.ok(rulesIn(src, file).includes(rule), `${rule} should fire on:\n${src}`);
const quiet = (rule, src, file) => assert.ok(!rulesIn(src, file).includes(rule), `${rule} should NOT fire on:\n${src}`);

test('font-size-floor: below 12px fails, 12px and text-xs pass', () => {
  fires('font-size-floor', '<p className="text-[11px]">x</p>');
  fires('font-size-floor', '<p className="text-[0.625rem]">x</p>');
  quiet('font-size-floor', '<p className="text-[12px] text-xs">x</p>');
  fires('font-size-floor', '.a { font-size: 10px; }', 'frontend/app/styles/x.css');
});

test('transition-all fails; named transitions pass', () => {
  fires('transition-all', '<div className="transition-all" />');
  quiet('transition-all', '<div className="transition-colors transition-[opacity,transform]" />');
});

test('animate-layout-property catches width/height transitions and framer props', () => {
  fires('animate-layout-property', '<div className="transition-[width] duration-300" />');
  fires('animate-layout-property', '<motion.div animate={{ height: 40 }} />');
  quiet('animate-layout-property', '<motion.div animate={{ opacity: 1, scaleX: 0.5 }} />');
});

test('pulse-loader: pulsing placeholder block is an error, status dot is info', () => {
  const block = auditSource(TSX, '<div className="space-y-5 animate-pulse" />').find((f) => f.rule === 'pulse-loader');
  assert.equal(block.severity, 'error');
  const dot = auditSource(TSX, '<span className="h-2 w-2 rounded-full bg-warning animate-pulse" />').find((f) => f.rule === 'pulse-loader');
  assert.equal(dot.severity, 'info');
});

test('page-spinner: large spinners flagged, 12–16px in-control spinners allowed', () => {
  fires('page-spinner', '<Loader2 size={28} className="animate-spin" />');
  fires('page-spinner', '<Loader2 className="h-8 w-8 animate-spin" />');
  quiet('page-spinner', '<Loader2 size={14} className="animate-spin" />');
  quiet('page-spinner', '<Loader2 size={28} />');
});

test('colour rules', () => {
  fires('arbitrary-hex-class', '<div className="bg-[#17212b]" />');
  quiet('arbitrary-hex-class', '<div className="bg-primary/10 text-primary" />');
  fires('hex-literal', "const c = '#1f54ad';");
  quiet('hex-literal', "const html = `<style>@media print { th { color: #333 } }</style>`;");
  quiet('hex-literal', 'const header = `<div style="color:#0f172a">${name}</div>`;');
  quiet('hex-literal', "export const FALLBACK = '#1f54ad';", 'frontend/shared/lib/defaults.ts');
  quiet('viewport-height', 'const css = `<style>.page{min-height:100vh}</style>`;');
  fires('platform-color', "const jahez = { color: '#ff0000' };");
  fires('raw-palette', '<span className="bg-emerald-100 text-emerald-700" />');
  quiet('raw-palette', '<span className="bg-success/10 text-success" />');
});

test('black-surface and shadows', () => {
  fires('black-surface', '<div className="fixed inset-0 bg-black/45" />');
  quiet('black-surface', '<div className="text-black bg-background" />');
  fires('black-or-glow-shadow', '<div className="shadow-[0_0_20px_rgba(31,84,173,.6)]" />');
  fires('black-or-glow-shadow', '<div className="shadow-lg shadow-primary/30" />');
  quiet('black-or-glow-shadow', '<div className="shadow-md" />');
});

test('font rules', () => {
  fires('serif-font', '<h1 className="font-serif" />');
  fires('serif-font', ".a { font-family: Georgia, serif; }", 'frontend/app/styles/x.css');
  quiet('serif-font', ".a { font-family: Tajawal, sans-serif; }", 'frontend/app/styles/x.css');
  fires('inter-for-text', ".a { font-family: 'Inter'; }", 'frontend/app/styles/x.css');
  quiet('inter-for-text', ":root { --font-sans: 'Inter', 'Tajawal'; font-family: 'Inter'; }", 'frontend/app/styles/index.css');
});

test('emoji fails, arrows and typographic symbols pass', () => {
  fires('emoji', '<p>تم ✅</p>');
  fires('emoji', "const t = '⚠️ تنبيه';");
  quiet('emoji', '<p>© 2026 — التالي →</p>');
});

test('layout rules', () => {
  fires('viewport-height', '<div className="min-h-screen" />');
  quiet('viewport-height', '<div className="min-h-[100dvh]" />');
  fires('percent-calc-layout', '<div className="w-[calc(33.333%-1rem)]" />');
  quiet('percent-calc-layout', '<div className="w-[calc(100%-1rem)]" />');
  fires('centered-header', '<h1 className="text-2xl text-center">لوحة التحكم</h1>');
  quiet('centered-header', '<h1 className="text-2xl text-start">لوحة التحكم</h1>');
});

test('physical-direction: flags ml/left/text-left, ignores logical, symmetric and LTR-forced', () => {
  fires('physical-direction', '<div className="ml-2 text-left" />');
  quiet('physical-direction', '<div className="ms-2 ps-4 text-start end-0" />');
  quiet('physical-direction', '<div className="fixed left-0 right-0" />');
  quiet('physical-direction', '<div className="absolute left-1/2 -translate-x-1/2" />');
  quiet('physical-direction', '<div dir="ltr">\n  <input className="pl-12 text-left" />\n</div>');
  quiet('physical-direction', "const c = isRTL ? 'right-0' : 'left-0';");
  quiet('physical-direction', 'className={cn("px-1", isAr ? "text-right" : "text-left")}');
});

test('a11y rules', () => {
  fires('img-alt', '<img src={logo} className="h-8" />');
  quiet('img-alt', '<img src={logo} alt="" aria-hidden />');
  fires('icon-button-name', '<Button size="icon" onClick={f}>\n  <X />\n</Button>');
  quiet('icon-button-name', '<Button size="icon" aria-label={t("close")} onClick={f}><X /></Button>');
  fires('focus-outline-removed', '<div className="outline-none" tabIndex={0} />');
  quiet('focus-outline-removed', '<div className="outline-none focus-visible:ring-2" tabIndex={0} />');
});

test('copy rules', () => {
  fires('placeholder-copy', '<p>John Doe</p>');
  fires('ai-copy-cliche', "const title = 'Elevate your fleet';");
});

test('comments are not code: banned words inside comments never fire', () => {
  quiet('transition-all', '// we removed transition-all here\n<div className="transition-colors" />');
  quiet('viewport-height', '/* h-dvh, not h-screen */ <div className="h-dvh" />');
  quiet('emoji', '// ✅ done\nconst a = 1;');
});

test('suppression directives', () => {
  quiet('emoji', "// ui-audit-ignore-next-line emoji -- Telegram message body\nconst t = '⚠️';");
  quiet('emoji', "const t = '⚠️'; // ui-audit-ignore-line");
  fires('emoji', "// ui-audit-ignore-next-line hex-literal\nconst t = '⚠️';");
  quiet('hex-literal', "/* ui-audit-ignore-file hex-literal */\nconst a = '#123456';\nconst b = '#654321';");
});

test('multiple hits of one rule on one line merge into a single finding', () => {
  const f = auditSource(TSX, '<div className="ml-2 mr-4 text-left" />').filter((x) => x.rule === 'physical-direction');
  assert.equal(f.length, 1);
  assert.ok(f[0].count >= 2);
});

test('line numbers survive comment blanking and template literals', () => {
  const src = '/* a\n b\n c */\nconst x = `line ${1}\n`;\n<div className="transition-all" />';
  const [f] = auditSource(TSX, src).filter((x) => x.rule === 'transition-all');
  assert.equal(f.line, 6);
  const { code } = splitCodeAndComments(src);
  assert.equal(code.split('\n').length, src.split('\n').length);
});

test('placeholder-ink-override flags placeholder:text-foreground', () => {
  const f = auditSource(TSX, '<input className="placeholder:text-foreground" />').find((x) => x.rule === 'placeholder-ink-override');
  assert.ok(f, 'finding expected');
  assert.equal(f.severity, 'error');
  fires('placeholder-ink-override', '<input className="placeholder:text-[#333]" />');
  quiet('placeholder-ink-override', '<input className="placeholder:text-muted-foreground" />');
});

test('focus-outline-v4 flags outline-none next to focus-visible:outline-2', () => {
  const f = auditSource(TSX, '<button className="outline-none focus-visible:outline-2" />').find((x) => x.rule === 'focus-outline-v4');
  assert.ok(f, 'finding expected');
  assert.equal(f.severity, 'error');
  fires('focus-outline-v4', '<button className="outline-hidden group-focus-visible:outline-2" />');
  quiet('focus-outline-v4', '<button className="outline-none focus-visible:ring-2" />');
  quiet('focus-outline-v4', '<button className="focus-visible:outline-2 focus-visible:outline-solid" />');
});
