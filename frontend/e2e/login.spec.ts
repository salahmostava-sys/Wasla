import { expect, test } from '@playwright/test';

test.describe('صفحة تسجيل الدخول', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('تعرض النموذج والعناوين الأساسية', async ({ page }) => {
    await page.goto('/login');

    await expect(page.getByRole('heading', { name: 'تسجيل الدخول' })).toBeVisible();
    await expect(page.locator('#login-email')).toBeVisible();
    await expect(page.locator('#login-password')).toBeVisible();
    await expect(page.getByRole('button', { name: 'تسجيل الدخول' })).toBeVisible();
  });

  test('تسمي الحقول وتربط خطأ الدخول بها ثم تمسحه عند التعديل', async ({ page }) => {
    await page.route('**/auth/v1/token**', route => route.fulfill({
      status: 400,
      contentType: 'application/json',
      body: JSON.stringify({ code: 'invalid_credentials', message: 'Invalid login credentials' }),
    }));
    await page.goto('/login');
    const email = page.getByRole('textbox', { name: 'البريد الإلكتروني', exact: true });
    await expect(email).toBeVisible();
    const password = page.locator('#login-password');
    await expect(password).toHaveAccessibleName('كلمة المرور');
    await email.fill('ui-review@example.invalid');
    await password.fill('UiReviewOnly123');
    await page.getByRole('button', { name: 'تسجيل الدخول', exact: true }).click();
    await expect(page.getByRole('alert')).toHaveText('البريد الإلكتروني أو كلمة المرور غير صحيحة');
    await expect(email).toHaveAccessibleDescription('البريد الإلكتروني أو كلمة المرور غير صحيحة');
    await expect(password).toHaveAccessibleDescription('البريد الإلكتروني أو كلمة المرور غير صحيحة');
    await expect(email).toHaveAttribute('aria-invalid', 'true');
    await email.fill('updated@example.invalid');
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(email).toHaveAttribute('aria-invalid', 'false');
  });
});
