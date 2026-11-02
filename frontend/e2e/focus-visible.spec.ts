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
  }
});
