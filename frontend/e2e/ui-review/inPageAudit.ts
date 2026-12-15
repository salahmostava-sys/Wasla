/// <reference lib="dom" />
/// <reference lib="dom.iterable" />
/**
 * The in-browser half of the UI review. Runs inside the page via
 * `page.evaluate(inPageAudit, options)`, so it must be fully self-contained:
 * no imports, no closures over module scope — Playwright ships its source text.
 *
 * Each check measures the *rendered* result of DESIGN.md rules that the static
 * scanner (scripts/ui-audit) cannot see: real font sizes after the cascade,
 * real contrast against whatever surface ended up behind the text, real tap
 * target boxes on a coarse pointer, real horizontal overflow at 375px.
 *
 * The lib references above are needed because tsconfig.node.json (which owns
 * e2e/) targets Node and has no DOM types; this file runs in the browser.
 */

export type Severity = 'error' | 'warning' | 'info';

export interface UiFinding {
  rule: string;
  severity: Severity;
  selector: string;
  text: string;
  detail: string;
}

export interface AuditOptions {
  /** true for phone/tablet runs: enables tap-target and stricter overflow checks. */
  touch: boolean;
  /** Max findings kept per rule, so one broken table row doesn't drown the report. */
  perRuleLimit: number;
}

// page.evaluate() ships this function's source text into the browser, so every check
// must live inside it; splitting it into module-level helpers would break serialization.
// eslint-disable-next-line sonarjs/cognitive-complexity
export function inPageAudit(opts: AuditOptions): { findings: UiFinding[]; counts: Record<string, number> } {
  const findings: UiFinding[] = [];
  const counts: Record<string, number> = {};
  const seen = new Set<string>();
  const vw = document.documentElement.clientWidth;

  // ── helpers ──────────────────────────────────────────────────────────────
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  const colorCache = new Map<string, [number, number, number, number]>();
  /** Any CSS colour (rgb, hsl, oklch, color()) → [r,g,b,a] in sRGB 0–255 / 0–1. */
  const rgba = (css: string): [number, number, number, number] => {
    const hit = colorCache.get(css);
    if (hit) return hit;
    ctx.clearRect(0, 0, 1, 1);
    // Intentional reset: an unparsable colour is ignored by the setter, so without
    // the black baseline a stale previous value would be read back.
    ctx.fillStyle = '#000'; // skipcq: JS-W1032
    ctx.fillStyle = css;
    ctx.fillRect(0, 0, 1, 1);
    const d = ctx.getImageData(0, 0, 1, 1).data;
    const out: [number, number, number, number] = [d[0], d[1], d[2], d[3] / 255];
    colorCache.set(css, out);
    return out;
  };
  const blend = (top: number[], bottom: number[]) => {
    const a = top[3] + bottom[3] * (1 - top[3]);
    if (a === 0) return [0, 0, 0, 0];
    return [0, 1, 2].map((i) => (top[i] * top[3] + bottom[i] * bottom[3] * (1 - top[3])) / a).concat(a);
  };
  const luminance = ([r, g, b]: number[]) => {
    const f = (c: number) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const contrast = (a: number[], b: number[]) => {
    const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (l1 + 0.05) / (l2 + 0.05);
  };

  const isStyleHidden = (cs: CSSStyleDeclaration) =>
    cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) === 0;

  const isClippedAway = (cs: CSSStyleDeclaration) =>
    cs.clip === 'rect(0px, 0px, 0px, 0px)' || cs.clipPath === 'inset(50%)';

  // A box under 1px, or the 1px sr-only box, is not visible.
  const isTooSmall = (r: DOMRect) => r.width < 1 || r.height < 1 || (r.width <= 1 && r.height <= 1);

  const isVisible = (el: Element) => {
    const r = el.getBoundingClientRect();
    if (isTooSmall(r)) return false;
    const cs = getComputedStyle(el);
    if (isStyleHidden(cs) || el.closest('[aria-hidden="true"], [hidden], [inert]')) return false;
    return !isClippedAway(cs);
  };

  const selectorOf = (el: Element) => {
    const parts: string[] = [];
    let node: Element | null = el;
    for (let depth = 0; node && depth < 3 && node !== document.body; depth += 1) {
      let part = node.tagName.toLowerCase();
      const testId = node.getAttribute('data-testid') || node.getAttribute('data-slot');
      if (node.id && !/(?:^[:\d])|(?:react-aria)/i.test(node.id)) { parts.unshift(`${part}#${node.id}`); break; }
      if (testId) part += `[data-${node.hasAttribute('data-testid') ? 'testid' : 'slot'}="${testId}"]`;
      else {
        const cls = [...node.classList].filter((c) => /^[a-z][\w-]*$/i.test(c) && c.length < 24).slice(0, 2);
        if (cls.length) part += `.${cls.join('.')}`;
      }
      parts.unshift(part);
      node = node.parentElement;
    }
    return parts.join(' > ');
  };
  const textOf = (el: Element) => (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60);

  const report = (rule: string, severity: Severity, el: Element | null, detail: string) => {
    counts[rule] = (counts[rule] ?? 0) + 1;
    const selector = el ? selectorOf(el) : 'document';
    const key = `${rule}|${selector}|${detail}`;
    if (seen.has(key)) return;
    seen.add(key);
    if (findings.filter((f) => f.rule === rule).length >= opts.perRuleLimit) return;
    if (el) el.setAttribute('data-ui-review', severity === 'error' || el.getAttribute('data-ui-review') === 'error' ? 'error' : 'warning');
    findings.push({ rule, severity, selector, text: el ? textOf(el) : '', detail });
  };

  const all = [...document.body.querySelectorAll('*')];
  const textElements = all.filter((el) =>
    !(el instanceof SVGElement) &&
    !['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'OPTION'].includes(el.tagName) &&
    [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent || '').trim().length > 0) &&
    isVisible(el));

  // ── §6 horizontal overflow ───────────────────────────────────────────────
  const docOverflow = document.documentElement.scrollWidth - vw;
  if (docOverflow > 1) {
    // Coordinates are unreliable here: in RTL the overflow grows to the left and
    // shifts every box. So find the *cause* by size instead — an element wider than
    // the container it sits in, where that container doesn't clip or scroll it.
    const clipsX = (el: Element) => /(auto|scroll|hidden|clip)/.test(getComputedStyle(el).overflowX);
    const causes = all.filter((el) => {
      const parent = el.parentElement;
      if (!parent || parent.clientWidth === 0 || clipsX(parent)) return false;
      if (el.getBoundingClientRect().width <= parent.clientWidth + 1) return false;
      for (let p: Element | null = parent; p && p !== document.body; p = p.parentElement) if (clipsX(p)) return false;
      return isVisible(el);
    });
    const outermost = causes.filter((el) => !causes.some((other) => other !== el && other.contains(el)));
    const sev: Severity = opts.touch ? 'error' : 'warning';
    if (outermost.length === 0) report('horizontal-overflow', sev, null, `الصفحة أعرض من الشاشة بـ ${docOverflow}px`);
    for (const el of outermost) {
      report('horizontal-overflow', sev, el, `عرضه ${Math.round(el.getBoundingClientRect().width)}px داخل حاوية ${el.parentElement!.clientWidth}px — الصفحة تتمرر أفقياً ${docOverflow}px`);
    }
  }

  // ── §6 tap targets (coarse pointer only) ─────────────────────────────────
  if (opts.touch) {
    const interactive = document.body.querySelectorAll(
      'a[href], button, input:not([type="hidden"]), select, textarea, summary, [role="button"], [role="link"], [role="tab"], [role="checkbox"], [role="switch"], [role="radio"], [role="menuitem"], [role="option"], [role="combobox"]',
    );
    for (const el of interactive) {
      if (!isVisible(el)) continue;
      // Inline links inside running text are exempt (WCAG 2.5.8 "inline").
      if (el.tagName === 'A' && el.parentElement && /^(P|LI|SPAN)$/.test(el.parentElement.tagName)
        && (el.parentElement.textContent || '').trim().length > (el.textContent || '').trim().length + 10) continue;
      // A visually hidden native input is represented by its wrapping label/control.
      // A text field inside a React Aria wrapper is tapped through the wrapper, which is the
      // visible 44px box; the bare <input> inside it is shorter by the wrapper's padding.
      let target: Element = el;
      if (el.tagName === 'INPUT' && ['checkbox', 'radio'].includes((el as HTMLInputElement).type)) {
        target = el.closest('label') ?? el;
      } else if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
        target = el.closest('[data-slot="input-wrapper"]') ?? el;
      }
      const r = target.getBoundingClientRect();
      if (Math.min(r.width, r.height) < 43.5) {
        report('touch-target', 'error', target, `${Math.round(r.width)}×${Math.round(r.height)}px — أقل من 44×44 على شاشة لمس`);
      }
    }
  }

  // ── §6 font-size floor / §3 typeface ─────────────────────────────────────
  // Alexandria is the text face; Inter Tight is allowed in front of it for figures
  // (KPI numbers, numeric columns, font-mono) as long as Alexandria sits behind it.
  const TEXT_FACE = 'alexandria';
  const allowedFamilies = /^(alexandria|inter tight|ui-monospace|sfmono-regular|menlo|consolas|monospace|sans-serif|ui-sans-serif|system-ui|-apple-system|segoe ui)$/;
  for (const el of textElements) {
    const cs = getComputedStyle(el);
    const size = Number.parseFloat(cs.fontSize);
    if (size < 11.95) report('font-size-floor', 'error', el, `font-size ${size}px < 12px`);
    const families = cs.fontFamily.split(',').map((f) => f.trim().replace(/^["']|["']$/g, '').toLowerCase());
    const foreign = families.find((f) => !allowedFamilies.test(f));
    // `ui-sans-serif` / `sans-serif` end in "serif" too; only a serif family counts.
    const isSerifFamily = (f: string) => /(^|[\s-])serif$/.test(f) && !/sans-serif$/.test(f);
    if (families.some(isSerifFamily) || /georgia|times/.test(cs.fontFamily.toLowerCase())) {
      report('serif-font', 'error', el, `font-family: ${cs.fontFamily}`);
    } else if (!families.includes(TEXT_FACE)) {
      report('font-family', 'warning', el, `لا يمر بـ Alexandria: ${cs.fontFamily}`);
    } else if (foreign && families.indexOf(foreign) < families.indexOf(TEXT_FACE)) {
      report('font-family', 'warning', el, `"${foreign}" قبل Alexandria في: ${cs.fontFamily}`);
    }
  }
  // fonts.check() returns true when *no* face is declared, so look for a loaded face explicitly.
  const textFaces = [...document.fonts].filter((f) => /alexandria/i.test(f.family));
  if (!textFaces.some((f) => f.status === 'loaded')) {
    report('font-not-loaded', 'error', null, textFaces.length
      ? 'خط Alexandria معرّف لكنه لم يُحمَّل — النص العربي يظهر بخط النظام.'
      : 'لا يوجد @font-face لـ Alexandria في الصفحة.');
  }

  // ── WCAG AA contrast ─────────────────────────────────────────────────────
  for (const el of textElements) {
    if ((el as HTMLButtonElement).disabled || el.closest('[aria-disabled="true"], :disabled')) continue;
    const cs = getComputedStyle(el);
    const fg = rgba(cs.color);
    // Build the surface stack behind the text, top-down until an opaque layer.
    const layers: number[][] = [];
    let uncertain = false;
    for (let node: Element | null = el; node; node = node.parentElement) {
      const ncs = getComputedStyle(node);
      if (ncs.backgroundImage && ncs.backgroundImage !== 'none') { uncertain = true; break; }
      const bg = rgba(ncs.backgroundColor);
      if (bg[3] > 0) layers.push(bg);
      if (bg[3] >= 1) break;
    }
    if (uncertain) continue;
    let surface = [255, 255, 255, 1];
    for (let i = layers.length - 1; i >= 0; i -= 1) surface = blend(layers[i], surface);
    const text = blend(fg, surface);
    const ratio = contrast(text, surface);
    const size = Number.parseFloat(cs.fontSize);
    const bold = Number(cs.fontWeight) >= 700;
    const needed = size >= 24 || (size >= 18.66 && bold) ? 3 : 4.5;
    if (ratio < needed - 0.05) {
      report('contrast', 'error', el, `${ratio.toFixed(2)}:1 < ${needed}:1 (${cs.color} على rgb(${surface.slice(0, 3).map(Math.round).join(',')}))`);
    }
  }

  // ── §8 black surfaces ────────────────────────────────────────────────────
  for (const el of all) {
    const bg = rgba(getComputedStyle(el).backgroundColor);
    if (bg[3] > 0.02 && bg[0] === 0 && bg[1] === 0 && bg[2] === 0 && isVisible(el)) {
      report('black-surface', 'error', el, `background أسود (alpha ${bg[3].toFixed(2)}) — الأسود حبر فقط`);
    }
  }

  // ── §7 transition-all ────────────────────────────────────────────────────
  for (const el of all) {
    const cs = getComputedStyle(el);
    if (cs.transitionProperty.split(',').some((p) => p.trim() === 'all')
      && cs.transitionDuration.split(',').some((d) => Number.parseFloat(d) > 0) && isVisible(el)) {
      report('transition-all', 'warning', el, `transition: all ${cs.transitionDuration}`);
    }
  }

  // ── §4 loaders ───────────────────────────────────────────────────────────
  for (const el of all) {
    const cs = getComputedStyle(el);
    if (/spin/.test(cs.animationName) && isVisible(el)) {
      const r = el.getBoundingClientRect();
      if (r.width > 16.5) report('page-spinner', 'warning', el, `spinner ${Math.round(r.width)}px — الأقسام تستخدم Skeleton`);
    }
    if (/pulse/.test(cs.animationName) && !el.closest('[data-slot="skeleton"]') && isVisible(el)) {
      const r = el.getBoundingClientRect();
      if (r.width > 40 && r.height > 12) report('pulse-loader', 'warning', el, 'كتلة animate-pulse — استخدم <Skeleton>');
    }
  }
  const stuck = [...document.querySelectorAll('[data-slot="skeleton"]')].filter(isVisible).length;
  if (stuck) report('skeleton-stuck', 'info', null, `${stuck} skeleton ما زال ظاهراً بعد انتهاء التحميل`);

  // ── §5 centered page header ──────────────────────────────────────────────
  for (const el of document.querySelectorAll('main h1, h1')) {
    if (isVisible(el) && getComputedStyle(el).textAlign === 'center' && !el.closest('[role="dialog"], [data-empty-state]')) {
      report('centered-header', 'warning', el, 'عنوان الصفحة في المنتصف — DESIGN.md §5 يطلب محاذاة البداية');
    }
  }

  // ── §8 emoji in rendered text ────────────────────────────────────────────
  const emoji = /(?![©®™←-⇿•–—])\p{Extended_Pictographic}/u;
  for (const el of textElements) {
    const own = [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent).join('');
    const m = emoji.exec(own);
    if (m) report('emoji', 'error', el, `إيموجي "${m[0]}" — استخدم أيقونة lucide`);
  }

  // ── a11y: names and alt text ─────────────────────────────────────────────
  const nameOf = (el: Element): string => {
    const labelled = el.getAttribute('aria-labelledby');
    // aria-labelledby can point at an empty or missing element; browsers then fall back
    // to the next naming source, so the audit must too.
    if (labelled) {
      const fromIds = labelled.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? '').join(' ').trim();
      if (fromIds) return fromIds;
    }
    const aria = el.getAttribute('aria-label');
    if (aria?.trim()) return aria.trim();
    const labels = (el as HTMLInputElement).labels;
    if (labels?.length) return [...labels].map((l) => l.textContent ?? '').join(' ').trim();
    const text = (el.textContent ?? '').trim();
    if (text) return text;
    const img = el.querySelector('img[alt]:not([alt=""]), svg title, [aria-label]');
    if (img) return img.getAttribute('alt') || img.getAttribute('aria-label') || img.textContent || '';
    return (el.getAttribute('title') || el.getAttribute('placeholder') || '').trim();
  };
  for (const el of document.body.querySelectorAll('button, a[href], [role="button"], [role="link"], [role="tab"], [role="switch"], [role="checkbox"], [role="combobox"], input:not([type="hidden"]), select, textarea')) {
    if (!isVisible(el) && !(el.tagName === 'INPUT')) continue;
    if (el.tagName === 'INPUT' && !isVisible(el) && !el.closest('label')) continue;
    if (!nameOf(el)) report('accessible-name', 'error', el, `${el.tagName.toLowerCase()} بدون اسم يُقرأ (aria-label / نص / label)`);
  }
  for (const img of document.body.querySelectorAll('img')) {
    if (!img.hasAttribute('alt') && isVisible(img)) report('img-alt', 'error', img, `صورة بدون alt: ${img.getAttribute('src')?.slice(0, 60)}`);
  }

  return { findings, counts };
}
