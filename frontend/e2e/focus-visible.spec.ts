import { expect, test } from '@playwright/test';

test.describe('keyboard focus is visible', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  for (const theme of ['light', 'dark'] as const) {
    test(`${theme}: tabbed button shows an outline`, async ({ page }) => {
      await page.addInitScript((t) => localStorage.setItem('theme', t), theme);
      await page.goto('/login');
      await expect(page.locator('#login-email')).toBeVisible();

      // Tab order starts: theme toggle, language toggle (both Button primitives).
      await page.keyboard.press('Tab');
      await page.keyboard.press('Tab');

      const focused = await page.evaluate(() => {
        const el = document.activeElement!;
        const style = getComputedStyle(el);
        return { tag: el.tagName, outlineStyle: style.outlineStyle, outlineWidth: style.outlineWidth };
      });
      expect(focused.tag).toBe('BUTTON');
      expect(focused.outlineStyle).not.toBe('none');
      expect(focused.outlineWidth).toBe('2px');
    });

    test(`${theme}: focused text field shows a ring`, async ({ page }) => {
      await page.addInitScript((t) => localStorage.setItem('theme', t), theme);
      await page.goto('/login');
      await expect(page.locator('#login-email')).toBeVisible();

      const restingBorder = await page.evaluate(
        () => getComputedStyle(document.querySelector('input[name=email]')!).borderColor,
      );

      // Tab order: theme toggle, language toggle, email.
      for (let i = 0; i < 3; i++) await page.keyboard.press('Tab');

      // The field transitions box-shadow and border-color over 200ms, so poll until settled.
      const read = () =>
        page.evaluate(() => {
          const el = document.querySelector('input[name=email]')!;
          const style = getComputedStyle(el);
          return { focused: document.activeElement === el, boxShadow: style.boxShadow, borderColor: style.borderColor };
        });
      await expect.poll(async () => (await read()).focused).toBe(true);

      // A visible ring: some shadow layer with a non-transparent colour and a non-zero spread.
      const hasVisibleRing = (boxShadow: string) =>
        boxShadow.split(/,(?![^(]*\))/).some((layer) => {
          const color = layer.match(/(?:rgba?|oklab|oklch|color)\([^)]*\)/)?.[0] ?? '';
          const transparent = /\/\s*0\)$/.test(color) || /^rgba\(.*,\s*0\)$/.test(color);
          const lengths = layer.replace(color, '').trim().split(/\s+/);
          return !transparent && parseFloat(lengths[3] ?? '0') > 0;
        });
      await expect.poll(async () => hasVisibleRing((await read()).boxShadow)).toBe(true);
      await expect.poll(async () => (await read()).borderColor).not.toBe(restingBorder);
    });

    test(`${theme}: login placeholder is visibly lighter than typed text`, async ({ page }) => {
      await page.addInitScript((t) => localStorage.setItem('theme', t), theme);
      await page.goto('/login');
      await expect(page.locator('#login-email')).toBeVisible();

      for (const selector of ['input[name=email]', 'input[name=password]']) {
        const colors = await page.evaluate((sel) => {
          const el = document.querySelector(sel)!;
          return {
            placeholder: getComputedStyle(el, '::placeholder').color,
            ink: getComputedStyle(el).color,
          };
        }, selector);
        expect(colors.placeholder, selector).not.toBe(colors.ink);
      }
    });
  }
});
