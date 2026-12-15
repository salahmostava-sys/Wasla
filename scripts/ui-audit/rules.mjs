/**
 * قواعد مراجعة الواجهة — كل قاعدة مربوطة بقسم من DESIGN.md.
 *
 * severity:
 *   error   — مخالفة صريحة لبند "ممنوع" في DESIGN.md؛ تُفشل الفحص.
 *   warning — غالباً مخالفة لكن قد يكون لها سياق مشروع؛ تُفشل فقط مع --max-warnings.
 *   info    — يستحق نظرة بشرية؛ لا يُفشل أبداً (يظهر مع --verbose).
 *
 * كل قاعدة دالة `check(ctx)` تُرجع مصفوفة { index, text, message? , severity? }.
 * ctx = { code, path, ext, isPrint, isTokenSource }
 *   code — نص الملف بعد تفريغ التعليقات (المواقع محفوظة).
 */
import { readJsxOpeningTag } from './source.mjs';

const all = (re, code) => [...code.matchAll(re)].map((m) => ({ index: m.index, text: m[0], m }));

/** Class-like string fragments: the contents of every '...', "..." and `...` literal. */
const classStrings = (code) =>
  [...code.matchAll(/(["'`])((?:\\.|(?!\1)[^\\\n])*)\1/g)]
    .map((m) => ({ index: m.index + 1, value: m[2] }));

const CHROMATIC = 'red|rose|pink|fuchsia|purple|violet|indigo|blue|sky|cyan|teal|emerald|green|lime|yellow|amber|orange';
const NEUTRAL = 'slate|gray|zinc|neutral|stone';
const COLOR_UTIL = '(?:bg|text|border|ring|ring-offset|outline|fill|stroke|from|via|to|divide|placeholder|decoration|accent|caret|shadow)';

/** Platform names whose colours must come from apps.brand_color (DESIGN.md §2). */
const PLATFORMS = 'hunger\\s?station|jahez|keeta|to\\s?you|mrsool|careem|the\\s?chefs|chefz|ninja|nana|talabat|noon';

export const RULES = [
  // ── §6 Typography floor ───────────────────────────────────────────────────
  {
    id: 'font-size-floor',
    severity: 'error',
    section: '§6',
    title: 'خط أصغر من 12px',
    fix: 'استخدم text-xs (12px) كحد أدنى للتسميات الثانوية، و text-sm (14px) للنص العادي.',
    kinds: ['tsx', 'ts', 'css'],
    check({ code, ext, isPrint }) {
      const hits = [];
      for (const h of all(/\btext-\[((?:\d+\.)?\d+|\.\d+)(px|rem|em)\]/g, code)) {
        const [, n, unit] = h.m;
        const px = unit === 'px' ? Number(n) : Number(n) * 16;
        if (px < 12) hits.push({ ...h, message: `حجم ${h.m[1]}${unit} = ${px}px أقل من الحد الأدنى 12px.` });
      }
      if (ext === 'css' && !isPrint) {
        for (const h of all(/font-size:\s*((?:\d+\.)?\d+|\.\d+)(px|rem)\b/g, code)) {
          const px = h.m[2] === 'px' ? Number(h.m[1]) : Number(h.m[1]) * 16;
          if (px < 12) hits.push({ ...h, message: `font-size ${px}px أقل من 12px.` });
        }
      }
      return hits;
    },
  },

  // ── §7 Motion ─────────────────────────────────────────────────────────────
  {
    id: 'transition-all',
    severity: 'error',
    section: '§7',
    title: 'transition-all ممنوع',
    fix: 'سمِّ الخصائص المتحركة: transition-colors أو transition-[opacity,transform].',
    kinds: ['tsx', 'ts', 'css'],
    check: ({ code }) => [...all(/\btransition-all\b/g, code), ...all(/transition(?:-property)?:\s*all\b/g, code)],
  },
  {
    id: 'animate-layout-property',
    severity: 'warning',
    section: '§7',
    title: 'تحريك width/height/top/left',
    fix: 'حرّك transform و opacity فقط؛ لأشرطة التقدّم استخدم scaleX (ProgressFill).',
    kinds: ['tsx', 'ts', 'css'],
    check: ({ code }) => [
      ...all(/\btransition-\[[^\]]*\b(?:width|height|top|left|right|bottom|margin|padding|inset)\b[^\]]*\]/g, code),
      ...all(/transition(?:-property)?:[^;]*\b(?:width|height|top|left|right|bottom)\b/g, code),
      ...all(/\b(?:animate|initial|exit|whileHover|whileTap)=\{\{[^}]*\b(?:width|height|top|left|right|bottom)\s*:/g, code),
      ...all(/\btransition-\[?(?:width|height|spacing)\]?(?=[\s"'`])/g, code),
    ],
  },
  {
    id: 'linear-easing',
    severity: 'info',
    section: '§7',
    title: 'easing خطّي',
    fix: 'الحركة الافتراضية spring (stiffness 100, damping 20) أو ease-out؛ الخطّي مقبول للدوران فقط.',
    kinds: ['tsx', 'ts', 'css'],
    check: ({ code }) => all(/\bease-linear\b|ease:\s*['"]linear['"]/g, code),
  },

  // ── §4 Loaders ────────────────────────────────────────────────────────────
  {
    id: 'pulse-loader',
    severity: 'warning',
    section: '§4',
    title: 'animate-pulse بدل Skeleton',
    fix: 'حالات التحميل تستخدم <Skeleton> المشترك (shimmer، data-slot="skeleton")، لا animate-pulse.',
    kinds: ['tsx', 'ts'],
    check({ code }) {
      return classStrings(code)
        .filter((s) => /(^|\s)(?:motion-safe:)?animate-pulse(\s|$)/.test(s.value))
        .map((s) => {
          // A pulsing *block* (container / placeholder surface) is a loader → error.
          const looksLikeLoader = /\b(space-y-|bg-muted|skeleton|h-\d+ w-\d+ rounded(?!-full))/.test(s.value)
            && !/rounded-full/.test(s.value);
          return {
            index: s.index + s.value.indexOf('animate-pulse'),
            text: 'animate-pulse',
            severity: looksLikeLoader ? 'error' : 'info',
            message: looksLikeLoader
              ? 'كتلة تحميل بـ animate-pulse — يجب أن تكون <Skeleton> بنفس أبعاد المحتوى.'
              : 'نبضة مؤشر حالة (ليست loader) — تأكد أنها مقصودة وأنها motion-safe.',
          };
        });
    },
  },
  {
    id: 'page-spinner',
    severity: 'warning',
    section: '§4',
    title: 'Spinner كبير كمؤشر تحميل صفحة',
    fix: 'الصفحات والجداول تُظهر Skeleton؛ الـ spinner مسموح فقط داخل زر/عنصر بحجم 12–16px.',
    kinds: ['tsx'],
    check({ code }) {
      const hits = [];
      for (const h of all(/<(Loader2|Loader|RefreshCw|LoaderCircle)\b/g, code)) {
        const tag = readJsxOpeningTag(code, h.index);
        if (!/animate-spin/.test(tag)) continue;
        const size = /size=\{(\d+)\}/.exec(tag);
        const hw = /\b(?:h|size)-(\d+(?:\.\d+)?)\b/.exec(tag);
        const px = size ? Number(size[1]) : hw ? Number(hw[1]) * 4 : 0;
        if (px > 16) hits.push({ index: h.index, text: tag.slice(0, 60), message: `Spinner بحجم ${px}px — أكبر من 16px يعني أنه يُستخدم كمؤشر تحميل قسم/صفحة.` });
      }
      return hits;
    },
  },

  // ── §2 / §8 Colour ────────────────────────────────────────────────────────
  {
    id: 'arbitrary-hex-class',
    severity: 'error',
    section: '§2 §8',
    title: 'لون hex مكتوب داخل class',
    fix: 'استخدم token دلالي (primary/success/warning/destructive/info/chart-N) أو لون المنصة من apps.brand_color.',
    kinds: ['tsx', 'ts'],
    check: ({ code }) => all(new RegExp(`\\b${COLOR_UTIL}-\\[#[0-9a-fA-F]{3,8}(?:\\/[\\d.]+)?\\]`, 'g'), code),
  },
  {
    id: 'hex-literal',
    severity: 'warning',
    section: '§2',
    title: 'لون hex حرفي في الكود',
    fix: 'اقرأ اللون من token CSS (hsl(var(--primary))) بدل كتابته؛ مستندات الطباعة مستثناة تلقائياً.',
    // Components only: hex in a .ts file is data (DB defaults), canvas drawing or an HTML
    // print builder. A hex *class* is still caught everywhere by arbitrary-hex-class.
    kinds: ['tsx'],
    check({ code, isPrint, isTokenSource }) {
      if (isPrint || isTokenSource) return [];
      return all(/(?<![\w[-])#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})(?![\w])/g, code)
        .filter((h) => !/-\[#/.test(code.slice(Math.max(0, h.index - 3), h.index + 1)));
    },
  },
  {
    id: 'platform-color',
    severity: 'error',
    section: '§2',
    title: 'لون منصة مكتوب في الواجهة',
    fix: 'ألوان المنصات تأتي من apps.brand_color / apps.text_color عبر ColorBadge فقط.',
    kinds: ['tsx', 'ts'],
    check({ code, isTokenSource }) {
      if (isTokenSource) return [];
      const re = new RegExp(`(${PLATFORMS})`, 'i');
      return code.split('\n').flatMap((line, idx, lines) => {
        if (!re.test(line) || !/#[0-9a-fA-F]{3,8}\b|rgb\(|hsl\(\s*\d/.test(line)) return [];
        const offset = lines.slice(0, idx).reduce((n, l) => n + l.length + 1, 0);
        return [{ index: offset + line.search(re), text: line.trim().slice(0, 80) }];
      });
    },
  },
  {
    id: 'raw-palette',
    severity: 'warning',
    section: '§2',
    title: 'لون Tailwind خام بدل token دلالي',
    fix: 'كل لون يجب أن يجيب "ماذا يعني؟": success / warning / destructive / info / primary / chart-N.',
    kinds: ['tsx', 'ts'],
    check({ code, isTokenSource }) {
      if (isTokenSource) return [];
      const hits = [];
      for (const h of all(new RegExp(`\\b${COLOR_UTIL}-(${CHROMATIC})-\\d{2,3}\\b`, 'g'), code)) hits.push(h);
      for (const h of all(new RegExp(`\\b${COLOR_UTIL}-(${NEUTRAL})-\\d{2,3}\\b`, 'g'), code)) {
        hits.push({ ...h, severity: 'info', message: 'رمادي خام — النص المحايد يتبع --foreground والسطوح المحايدة تتبع canvas.' });
      }
      return hits;
    },
  },
  {
    id: 'black-surface',
    severity: 'error',
    section: '§8',
    title: 'أسود كسطح/خلفية',
    fix: 'الأسود حبر نص فقط. للـ overlay استخدم bg-foreground/40 أو token مخصص، وللسطوح الألوان المحايدة.',
    kinds: ['tsx', 'ts', 'css'],
    check({ code, isPrint }) {
      if (isPrint) return [];
      return [
        ...all(/\b(?:bg|from|via|to)-black\b(?:\/\d+)?/g, code),
        ...all(/\bbackground(?:-color)?:\s*(?:#000(?:000)?\b|black\b|rgba?\(\s*0\s*,\s*0\s*,\s*0\b)/g, code),
      ];
    },
  },
  {
    id: 'black-or-glow-shadow',
    severity: 'warning',
    section: '§8',
    title: 'ظل أسود أو توهّج',
    fix: 'الظلال "whisper" للعناصر العائمة فقط ولا تستخدم الأسود ولا ألواناً متوهّجة؛ استخدم shadow-sm/md من الثيم.',
    kinds: ['tsx', 'ts', 'css'],
    check: ({ code }) => [
      ...all(/\bshadow-black\b(?:\/\d+)?/g, code),
      ...all(/\bshadow-\[[^\]]*rgba\(0,\s*0,\s*0[^\]]*\]/g, code),
      ...all(/\b(?:drop-)?shadow-\[0_0_\d+px[^\]]*\]/g, code),
      ...all(/\bshadow-(?:primary|success|warning|destructive|info|red|blue|green|emerald|cyan|sky|purple|violet|pink|amber|yellow)(?:-\d{2,3})?(?:\/\d+)?\b/g, code)
        .map((h) => ({ ...h, message: 'ظل ملوّن = توهّج (glow) ممنوع.' })),
    ],
  },

  // ── §3 / §8 Fonts ─────────────────────────────────────────────────────────
  {
    id: 'serif-font',
    severity: 'error',
    section: '§3 §8',
    title: 'خط serif',
    fix: 'خط واحد: Tajawal (عبر font-sans). الأرقام تستخدم font-mono / tabular-nums.',
    kinds: ['tsx', 'ts', 'css'],
    check: ({ code }) => all(/\bfont-serif\b|Times New Roman|\bGeorgia\b|(?<!sans-)\bserif\b(?=\s*[;'"\]),])/g, code),
  },
  {
    id: 'inter-for-text',
    severity: 'error',
    section: '§3 §8',
    title: 'Inter مستخدم كخط نص',
    fix: 'Inter مسموح للأرقام فقط ومعرّف مركزياً في index.css؛ لا تستدعه في مكوّن.',
    kinds: ['tsx', 'ts', 'css'],
    check({ code, isTokenSource }) {
      if (isTokenSource) return [];
      return [...all(/\bfont-\[['"]?Inter\b/g, code), ...all(/font-family:\s*['"]?Inter\b/g, code), ...all(/fontFamily:\s*['"]Inter\b/g, code)];
    },
  },
  {
    id: 'custom-cursor',
    severity: 'error',
    section: '§8',
    title: 'مؤشر فأرة مخصص',
    fix: 'لا مؤشرات مخصصة؛ استخدم cursor-pointer / cursor-default فقط.',
    kinds: ['tsx', 'ts', 'css'],
    check: ({ code }) => [...all(/\bcursor-\[url/g, code), ...all(/cursor:\s*url\(/g, code)],
  },
  {
    id: 'emoji',
    severity: 'error',
    section: '§8',
    title: 'إيموجي في الواجهة',
    fix: 'استبدله بأيقونة من lucide-react.',
    kinds: ['tsx', 'ts'],
    check: ({ code }) =>
      all(/(?![©®™←-⇿•–—])\p{Extended_Pictographic}(?:️)?/gu, code),
  },

  // ── §5 / §6 Layout ────────────────────────────────────────────────────────
  {
    id: 'viewport-height',
    severity: 'warning',
    section: '§5',
    title: 'h-screen / 100vh',
    fix: 'استخدم min-h-[100dvh] / h-dvh — 100vh يتجاوز شريط العنوان على الجوال.',
    kinds: ['tsx', 'ts', 'css'],
    check: ({ code, isPrint }) => (isPrint ? [] : [...all(/\b(?:min-h|max-h|h)-screen\b/g, code), ...all(/\b100vh\b/g, code)]),
  },
  {
    id: 'percent-calc-layout',
    severity: 'warning',
    section: '§5',
    title: 'حساب نسب مئوية بـ calc للتخطيط',
    fix: 'استخدم CSS Grid (grid-cols-*) بدل calc(33% - …).',
    kinds: ['tsx', 'ts', 'css'],
    // `calc(100% - 1rem)` is a gutter, not a column split — only partial percentages count.
    check: ({ code }) => all(/calc\(\s*(?!100(?:\.0+)?%)\d+(?:\.\d+)?%\s*-/g, code),
  },
  {
    id: 'mobile-collapse',
    severity: 'info',
    section: '§6',
    title: 'شبكة متعددة الأعمدة تحت 768px',
    fix: 'ابدأ بـ grid-cols-1 ثم md:grid-cols-N — ما لم تكن قائمة tabs/تقويم/أرقام صغيرة.',
    kinds: ['tsx', 'ts'],
    check({ code }) {
      return classStrings(code).flatMap((s) => {
        const m = /(?:^|\s)(?:sm:)?grid-cols-([2-9]|1[0-2])(?=\s|$)/.exec(s.value);
        if (!m || /\bgrid-cols-7\b/.test(s.value)) return [];
        return [{ index: s.index + m.index, text: m[0].trim() }];
      });
    },
  },
  {
    id: 'three-equal-cards',
    severity: 'info',
    section: '§5',
    title: '3 بطاقات متساوية أفقياً',
    fix: 'DESIGN.md يمنع نمط "3 بطاقات متساوية"؛ فضّل 60/40 أو zig-zag أو قائمة كثيفة.',
    kinds: ['tsx'],
    check: ({ code }) => all(/\b(?:md|lg|xl):grid-cols-3\b/g, code),
  },
  {
    id: 'centered-header',
    severity: 'warning',
    section: '§5',
    title: 'عنوان صفحة في المنتصف',
    fix: 'العناوين لبداية السطر مع ملخص بيانات بجانبها (text-start).',
    kinds: ['tsx'],
    check({ code }) {
      return all(/<h[12]\b/g, code)
        .map((h) => ({ h, tag: readJsxOpeningTag(code, h.index) }))
        .filter(({ tag }) => /\btext-center\b/.test(tag))
        .map(({ h, tag }) => ({ index: h.index, text: tag.slice(0, 70) }));
    },
  },
  {
    id: 'physical-direction',
    severity: 'warning',
    section: 'RTL',
    title: 'اتجاه فيزيائي في تطبيق RTL',
    fix: 'استخدم الخصائص المنطقية: ms-/me-/ps-/pe-/start-/end-/text-start/text-end/rounded-s/border-s.',
    kinds: ['tsx', 'ts'],
    check({ code, isPrint }) {
      if (isPrint) return [];
      const lines = code.split('\n');
      const lineOf = (() => { const starts = [0]; for (let i = 0; i < code.length; i += 1) if (code[i] === '\n') starts.push(i + 1); return (idx) => { let l = 0; while (l + 1 < starts.length && starts[l + 1] <= idx) l += 1; return l; }; })();
      // Physical sides are correct when the code is already direction-aware
      // (an isRTL ternary, an *_LTR constant) or the element is forced LTR (email, IBAN, phone).
      const directionAware = /\bdir=["'{]?\s*["']?ltr|\bdir-ltr\b|\[direction:ltr\]|\bisRTL\b|\bisRtl\b|\bisLTR\b|\bisAr\b|\bisArabic\b|_LTR\b|_RTL\b/;
      const physical = /(?:^|\s)((?:[a-z0-9-]+:)*(-?)(ml|mr|pl|pr|left|right|text|rounded|border)-?((?:\d|px|auto|full|\[)[^\s]*|left|right|[lr](?:-[^\s]+)?|(?:tl|tr|bl|br)(?:-[^\s]+)?|))(?=\s|$)/g;
      const isPhysical = (prop, rest) =>
        (['ml', 'mr', 'pl', 'pr'].includes(prop) && /^(?:\d|px|auto|\[)/.test(rest)) ||
        (['left', 'right'].includes(prop) && /^(?:\d|px|full|\[)/.test(rest) && !/^1\/2/.test(rest)) ||
        (prop === 'text' && /^(?:left|right)$/.test(rest)) ||
        (['rounded', 'border'].includes(prop) && /^(?:[lr](?:-|$)|tl|tr|bl|br)/.test(rest));
      const MIRROR = { ml: 'mr', mr: 'ml', pl: 'pr', pr: 'pl', left: 'right', right: 'left' };
      return classStrings(code).flatMap((s) => {
        const l = lineOf(s.index);
        const context = lines.slice(Math.max(0, l - 8), l + 5).join('\n');
        if (directionAware.test(context)) return [];
        const hits = [...s.value.matchAll(physical)].filter((m) => isPhysical(m[3], m[4]));
        const present = new Set(hits.map((m) => `${m[3]}-${m[4]}`));
        return hits
          // `left-0 right-0` / `px` via `pl-4 pr-4` is symmetric — direction-neutral.
          .filter((m) => !(MIRROR[m[3]] && present.has(`${MIRROR[m[3]]}-${m[4]}`)))
          .map((m) => ({ index: s.index + m.index + (m[0].length - m[1].length), text: m[1] }));
      });
    },
  },

  // ── Accessibility ─────────────────────────────────────────────────────────
  {
    id: 'img-alt',
    severity: 'error',
    section: 'a11y',
    title: 'صورة بدون alt',
    fix: 'أضف alt وصفياً، أو alt="" مع aria-hidden إن كانت زخرفية.',
    kinds: ['tsx'],
    check: ({ code }) =>
      all(/<img\b/g, code)
        .map((h) => ({ h, tag: readJsxOpeningTag(code, h.index) }))
        .filter(({ tag }) => !/\balt=/.test(tag) && !/\{\.\.\.\w+/.test(tag))
        .map(({ h, tag }) => ({ index: h.index, text: tag.slice(0, 60) })),
  },
  {
    id: 'icon-button-name',
    severity: 'warning',
    section: 'a11y',
    title: 'زر أيقونة بدون اسم',
    fix: 'أضف aria-label (والأفضل title أيضاً) لكل زر أيقونة فقط.',
    kinds: ['tsx'],
    check: ({ code }) =>
      all(/<Button\b/g, code)
        .map((h) => ({ h, tag: readJsxOpeningTag(code, h.index) }))
        .filter(({ tag }) => /size=["']icon["']|\bisIconOnly\b/.test(tag))
        .filter(({ tag }) => !/aria-label(?:ledby)?=|\btitle=|\{\.\.\.\w+/.test(tag))
        .map(({ h, tag }) => ({ index: h.index, text: tag.slice(0, 70) })),
  },
  {
    id: 'focus-outline-removed',
    severity: 'warning',
    section: 'a11y',
    title: 'إزالة outline بدون حلقة focus',
    fix: 'إن أزلت outline أضف focus-visible:ring-2 focus-visible:ring-ring.',
    kinds: ['tsx', 'ts'],
    check: ({ code }) =>
      classStrings(code)
        .filter((s) => /(?:^|\s)(?:focus:)?outline-none(?:\s|$)/.test(s.value) && !/focus(?:-visible)?:(?:ring|outline|border|shadow)/.test(s.value))
        .map((s) => ({ index: s.index + s.value.indexOf('outline-none'), text: 'outline-none' })),
  },

  {
    id: 'placeholder-ink-override',
    severity: 'error',
    section: '§2',
    title: 'placeholder بلون النص المكتوب',
    fix: 'شيل placeholder:text-foreground أو placeholder:text-[#...]؛ الحقل بيطبّق --placeholder-foreground تلقائياً.',
    kinds: ['tsx', 'ts'],
    check: ({ code }) =>
      classStrings(code).flatMap((s) =>
        [...s.value.matchAll(/(?<![\w-])placeholder:text-(?:foreground\b|\[#)/g)]
          .map((m) => ({ index: s.index + m.index, text: m[0] }))),
  },
  {
    id: 'focus-outline-v4',
    severity: 'error',
    section: 'a11y',
    title: 'outline-none مع focus-visible:outline-N (Tailwind 4 بيلغي الحلقة)',
    fix: 'في Tailwind 4 الاتنين outline-none و outline-hidden بيثبّتوا outline-style: none؛ استخدم focus-visible:outline-2 focus-visible:outline-solid من غير outline-none.',
    kinds: ['tsx', 'ts'],
    check: ({ code }) =>
      classStrings(code)
        .filter((s) => /(?<![\w-])(?:outline-none|outline-hidden)(?![\w-])/.test(s.value) && /(?<![\w-])(?:group-)?focus-visible:outline-\d/.test(s.value))
        .map((s) => ({ index: s.index + s.value.search(/outline-(?:none|hidden)/), text: s.value.trim().slice(0, 70) })),
  },

  // ── §8 Copy ───────────────────────────────────────────────────────────────
  {
    id: 'placeholder-copy',
    severity: 'warning',
    section: '§8',
    title: 'بيانات وهمية عامة',
    fix: 'استخدم أسماء توصيل واقعية (Ahmad Al-Sayed, HungerStation) وأرقاماً غير مدوّرة.',
    kinds: ['tsx', 'ts'],
    check: ({ code, path }) =>
      /\.(test|spec|stories)\./.test(path) ? [] : all(/\b(?:John Doe|Jane Doe|Acme(?: Corp)?|Lorem ipsum|foo@bar\.com|test@test\.com)\b/gi, code),
  },
  {
    id: 'ai-copy-cliche',
    severity: 'warning',
    section: '§8',
    title: 'نص تسويقي مكرر (AI cliché)',
    fix: 'نص وظيفي مباشر: "إدارة الطلبات"، "حساب الرواتب".',
    kinds: ['tsx', 'ts'],
    check: ({ code }) =>
      classStrings(code)
        .flatMap((s) => [...s.value.matchAll(/\b(?:Elevate|Seamless(?:ly)?|Unleash|Supercharge|Revolutioni[sz]e|Effortless(?:ly)?|Next-level|Game[- ]?changer|Cutting-edge)\b/gi)]
          .map((m) => ({ index: s.index + m.index, text: m[0] }))),
  },
  {
    id: 'z-index-arbitrary',
    severity: 'info',
    section: '§5',
    title: 'z-index رقمي ضخم',
    fix: 'استخدم طبقات z معرّفة مركزياً بدل z-[9999].',
    kinds: ['tsx', 'ts'],
    check: ({ code }) => all(/\bz-\[\d{3,}\]/g, code),
  },
];

export const RULE_IDS = new Set(RULES.map((r) => r.id));
