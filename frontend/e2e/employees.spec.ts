import { test, expect } from './authFixtures';

const email = process.env.E2E_DASHBOARD_EMAIL;
const password = process.env.E2E_DASHBOARD_PASSWORD;
const shouldAssertAuthenticatedDashboard = !!email && !!password;

test.describe('صفحة الموظفين (Employees)', () => {
  test('يحمي مسودة الموظف عند الرجوع داخل التطبيق', async ({ page }) => {
    test.skip(!shouldAssertAuthenticatedDashboard, 'Requires authenticated session');
    await page.goto('/');
    await page.getByRole('link', { name: 'الموظفون', exact: true }).click();
    await page.getByRole('button', { name: 'إضافة موظف' }).click();
    await page.locator('#employee-name').fill('مسودة لا تحفظ تلقائياً');
    await page.evaluate(() => history.back());
    const confirmation = page.getByRole('dialog', { name: 'لديك تغييرات غير محفوظة' });
    await expect(confirmation).toBeVisible();
    await confirmation.getByRole('button', { name: 'متابعة التعديل' }).click();
    await expect(page.locator('#employee-name')).toHaveValue('مسودة لا تحفظ تلقائياً');
    await page.evaluate(() => history.back());
    await confirmation.getByRole('button', { name: 'تجاهل التغييرات' }).click();
    await expect(page).toHaveURL(/\/$/);
  });

  test('يجب أن تعرض صفحة الموظفين الأساسية والتبويبات', async ({ page }) => {
    test.skip(!shouldAssertAuthenticatedDashboard, 'Requires authenticated session'); // NOSONAR

    // Navigate to employees page
    await page.goto('/employees');

    // Wait for the main heading or breadcrumb to ensure the page loaded
    await expect(page.locator('.page-breadcrumb')).toContainText('الموظفون');

    // Tab buttons should be visible
    const tableTab = page.getByRole('button', { name: /جدول الموظفين/ });
    const kpiTab = page.getByRole('button', { name: /مؤشرات الأداء/ });

    await expect(tableTab).toBeVisible();
    await expect(kpiTab).toBeVisible();

    // The grid/table should be active by default
    await expect(tableTab).toHaveClass(/bg-background/);
    
    // Switch to KPI tab
    await kpiTab.click();
    await expect(kpiTab).toHaveClass(/bg-background/);
  });
});
