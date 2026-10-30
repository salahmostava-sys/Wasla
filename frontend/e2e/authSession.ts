/// <reference lib="dom" />
import { readFile, writeFile } from 'node:fs/promises';
import type { BrowserContext, Page } from '@playwright/test';

type SavedSession = { origin: string; entries: Record<string, string> };

export async function saveAuthSession(page: Page, file: string) {
  const session = await page.evaluate(() => {
    const entries: Record<string, string> = {};
    for (const key of Object.keys(sessionStorage)) {
      if (key.startsWith('sb-') && key.includes('-auth-token')) {
        const value = sessionStorage.getItem(key);
        if (value !== null) entries[key] = value;
      }
    }
    return { origin: location.origin, entries };
  });
  if (!Object.keys(session.entries).length) throw new Error('Authentication succeeded but no Supabase session was saved.');
  await writeFile(file, JSON.stringify(session), { mode: 0o600 });
}

export async function restoreAuthSession(context: BrowserContext, file: string, baseURL: string) {
  const session = JSON.parse(await readFile(file, 'utf8')) as SavedSession;
  if (session.origin !== new URL(baseURL).origin) throw new Error('Saved authentication belongs to a different origin.');
  await context.addInitScript(({ origin, entries }: SavedSession) => {
    if (location.origin !== origin) return;
    for (const [key, value] of Object.entries(entries)) sessionStorage.setItem(key, value);
  }, session);
}
