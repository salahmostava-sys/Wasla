import { test, expect } from '@playwright/test';

const email = process.env.E2E_DASHBOARD_EMAIL;
const password = process.env.E2E_DASHBOARD_PASSWORD;
const shouldAssertAuthenticatedDashboard = !!email && !!password;

test.describe('صفحة مسير الرواتب (Salaries)', () => {
  test.describe('غير مسجل الدخول (Unauthenticated)', () => {
    test.use({ storageState: { cookies: [], origins: [] } });

    test('يعيد المستخدم غير المسجل إلى صفحة تسجيل الدخول', async ({ page }) => {
      await page.goto('/salaries');
      await expect(page).toHaveURL(/\/login$/);
      await expect(page.getByRole('heading', { name: 'تسجيل الدخول' })).toBeVisible();
    });
  });

  test('يعرض صفحة مسير الرواتب عند وجود جلسة مسجلة', async ({ page }) => {
    test.skip(!shouldAssertAuthenticatedDashboard, 'Requires authenticated session');

    await page.goto('/salaries');
    await expect(page.locator('.page-breadcrumb')).toContainText(/الرواتب/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  });
});

