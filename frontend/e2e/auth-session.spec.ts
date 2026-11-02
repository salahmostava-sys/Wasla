import { test, expect } from '@playwright/test';
import { saveAuthSession, restoreAuthSession } from './authSession';

test('restores the Supabase session in a fresh browser context for the same origin', async ({ browser, page, baseURL }, testInfo) => {
  if (!baseURL) throw new Error('baseURL is required');
  const url = new URL('/session-fixture', baseURL).href;
  await page.route(url, route => route.fulfill({ contentType: 'text/html', body: '<main>Session fixture</main>' }));
  await page.goto(url);
  await page.evaluate(() => {
    sessionStorage.setItem('sb-ui-test-auth-token', 'fixture-session');
    sessionStorage.setItem('unrelated', 'not part of authentication');
  });
  const file = testInfo.outputPath('session.json');
  await saveAuthSession(page, file);

  const context = await browser.newContext();
  try {
    await restoreAuthSession(context, file, baseURL);
    await context.route(url, route => route.fulfill({ contentType: 'text/html', body: '<main>Session fixture</main>' }));
    const freshPage = await context.newPage();
    await freshPage.goto(url);
    expect(await freshPage.evaluate(() => sessionStorage.getItem('sb-ui-test-auth-token'))).toBe('fixture-session');
    expect(await freshPage.evaluate(() => sessionStorage.getItem('unrelated'))).toBeNull();
    await expect(restoreAuthSession(context, file, 'https://different.example')).rejects.toThrow('different origin');
  } finally {
    await context.close();
  }
});
