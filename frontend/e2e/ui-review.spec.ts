/// <reference lib="dom" />
/**
 * مراجعة الواجهة في المتصفح — تفتح كل صفحة في routesManifest على 3 مقاسات
 * (جوال 375، تابلت 768، ديسكتوب 1440) وتقيس ما لا يراه الفحص الثابت:
 * التمرير الأفقي، أهداف اللمس 44px، أحجام الخط الفعلية، تباين الألوان، الخط،
 * الأسطح السوداء، transition-all، الـ spinners، الإيموجي، وأسماء العناصر التفاعلية.
 *
 *   npm run test:ui-review -w frontend                    كل الصفحات × كل المقاسات
 *   UI_REVIEW_ROUTES=/,/orders npm run test:ui-review -w frontend
 *   UI_REVIEW_VIEWPORTS=mobile npm run test:ui-review -w frontend
 *   UI_REVIEW_STRICT=1 …                                  الـ warnings تُفشل أيضاً
 *   npx playwright show-report                            لقطات الشاشة + النتائج
 *
 * الصفحات المحمية تحتاج E2E_DASHBOARD_EMAIL / E2E_DASHBOARD_PASSWORD (نفس auth.setup).
 * بدونها تُراجَع صفحة الدخول فقط وتُتخطّى الباقي.
 *
 * كل لقطة شاشة مرفقة تُحدِّد العناصر المخالفة بإطار (أحمر = error، برتقالي = warning).
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { inPageAudit, type UiFinding } from './ui-review/inPageAudit';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const AUTH_FILE = path.join(__dirname, '../playwright/.auth/user.json');
const STRICT = process.env.UI_REVIEW_STRICT === '1';

/** Routes come from the manifest itself, so a new page is reviewed without editing this file. */
function manifestRoutes(): string[] {
  const manifest = readFileSync(path.join(__dirname, '../app/routesManifest.ts'), 'utf8');
  const paths = [...manifest.matchAll(/\bpath:\s*'([^']+)'/g)].map((m) => m[1]);
  return ['/login', ...new Set(paths)];
}

const ROUTES = process.env.UI_REVIEW_ROUTES
  ? process.env.UI_REVIEW_ROUTES.split(',').map((r) => r.trim()).filter(Boolean)
  : manifestRoutes();

const VIEWPORTS = [
  { name: 'mobile', viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true },
  { name: 'tablet', viewport: { width: 768, height: 1024 }, isMobile: true, hasTouch: true },
  { name: 'desktop', viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false },
].filter((v) => !process.env.UI_REVIEW_VIEWPORTS || process.env.UI_REVIEW_VIEWPORTS.split(',').includes(v.name));

/** Waits for data, fonts and the staggered reveal to finish, without hanging on realtime sockets. */
async function settle(page: Page) {
  await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});
  await page.waitForFunction(
    () => ![...document.querySelectorAll('[data-slot="skeleton"]')].some((el) => el.getBoundingClientRect().width > 0),
    undefined,
    { timeout: 10_000 },
  ).catch(() => {});
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(600);
}

const format = (list: UiFinding[]) =>
  list.map((f) => {
    const text = f.text ? `  «${f.text}»` : '';
    return `  [${f.rule}] ${f.detail}\n      ${f.selector}${text}`;
  }).join('\n');

for (const vp of VIEWPORTS) {
  test.describe(`UI review @ ${vp.name}`, () => {
    test.use({
      viewport: vp.viewport,
      isMobile: vp.isMobile,
      hasTouch: vp.hasTouch,
      // Resolved per test, not at collection time: the setup project writes this
      // file during the same run, after spec files have already been loaded.
      // eslint-disable-next-line no-empty-pattern -- Playwright fixtures must destructure their first argument.
      storageState: async ({}, provide) => {
        await provide(existsSync(AUTH_FILE) ? AUTH_FILE : { cookies: [], origins: [] });
      },
    });

    for (const route of ROUTES) {
      test(route, async ({ page }, testInfo) => {
        const consoleErrors: string[] = [];
        page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text().slice(0, 200)); });
        page.on('pageerror', (err) => consoleErrors.push(`pageerror: ${err.message.slice(0, 200)}`));

        await page.goto(route, { waitUntil: 'domcontentloaded' });
        await settle(page);

        const landed = new URL(page.url()).pathname;
        test.skip(route !== '/login' && landed === '/login', 'Needs E2E_DASHBOARD_EMAIL / E2E_DASHBOARD_PASSWORD to review protected pages.');

        const { findings, counts } = await page.evaluate(inPageAudit, { touch: vp.hasTouch, perRuleLimit: 15 });
        for (const message of consoleErrors) {
          findings.push({ rule: 'console-error', severity: 'warning', selector: 'console', text: '', detail: message });
        }

        // Annotated full-page screenshot: offending elements are outlined in place.
        await page.addStyleTag({
          content: `
            *, *::before, *::after { animation: none !important; transition: none !important; caret-color: transparent !important; }
            [data-ui-review="error"] { outline: 3px solid #e11d48 !important; outline-offset: -2px !important; }
            [data-ui-review="warning"] { outline: 2px dashed #f59e0b !important; outline-offset: -2px !important; }`,
        });
        await testInfo.attach(`${vp.name}${route.replace(/[/?=]+/g, '_')}.png`, {
          body: await page.screenshot({ fullPage: true }),
          contentType: 'image/png',
        });
        await testInfo.attach('findings.json', {
          body: JSON.stringify({ route, viewport: vp.name, counts, findings }, null, 2),
          contentType: 'application/json',
        });

        const errors = findings.filter((f) => f.severity === 'error');
        const warnings = findings.filter((f) => f.severity === 'warning');
        testInfo.annotations.push({ type: 'ui-review', description: `${errors.length} error · ${warnings.length} warning · ${findings.length - errors.length - warnings.length} info` });

        expect.soft(errors, `مخالفات DESIGN.md في ${route} @ ${vp.name}:\n${format(errors)}`).toEqual([]);
        if (STRICT) expect.soft(warnings, `تحذيرات في ${route} @ ${vp.name}:\n${format(warnings)}`).toEqual([]);
      });
    }
  });
}
