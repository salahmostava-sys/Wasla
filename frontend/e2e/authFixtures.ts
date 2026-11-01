import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test as base, expect } from '@playwright/test';
import { restoreAuthSession } from './authSession';

const authDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../playwright/.auth');
const sessionFile = path.join(authDir, 'session.json');
const stateFile = path.join(authDir, 'user.json');

export const test = base.extend<{ restoreSession: boolean; sessionReady: undefined }>({
  restoreSession: [true, { option: true }],
  // Playwright requires the fixture parameter object even when no dependencies are needed.
  // eslint-disable-next-line no-empty-pattern
  storageState: async ({}, provide) => {
    await provide(existsSync(stateFile) ? stateFile : { cookies: [], origins: [] });
  },
  sessionReady: [async ({ context, baseURL, restoreSession }, provide, testInfo) => {
    if (restoreSession) {
      if (!existsSync(sessionFile)) {
        if (process.env.CI || (process.env.E2E_DASHBOARD_EMAIL && process.env.E2E_DASHBOARD_PASSWORD)) {
          throw new Error('Authenticated E2E session is missing. Run the authentication setup successfully.');
        }
        testInfo.skip(true, 'Authenticated E2E tests need E2E_DASHBOARD_EMAIL and E2E_DASHBOARD_PASSWORD.');
      }
      if (!baseURL) throw new Error('A baseURL is required to restore the authenticated session.');
      await restoreAuthSession(context, sessionFile, baseURL);
    }
    await provide(undefined);
  }, { auto: true }],
});

export { expect };
