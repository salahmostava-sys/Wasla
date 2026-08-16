import { describe, expect, it } from 'vitest';
import i18n from '@app/i18n';

/**
 * The app shell's landmark names used to be written inline per language inside
 * AppSidebar. They are translation keys now, and a key that resolves to itself is a
 * landmark with no name — which is exactly what a screen reader would announce. So both
 * locales are checked here rather than through the components, whose tests run against an
 * identity `t` and can only prove the right key is asked for.
 */
const SHELL_LANDMARK_KEYS = ['sidebarRegion', 'mainNavigation', 'toggleSidebar', 'currentPagePath'] as const;

describe('i18n — app shell landmarks', () => {
  it.each(SHELL_LANDMARK_KEYS)('resolves "%s" in both locales', (key) => {
    const ar = i18n.getFixedT('ar')(key);
    const en = i18n.getFixedT('en')(key);

    expect(ar).not.toBe(key);
    expect(en).not.toBe(key);
    expect(ar).not.toBe(en);
  });
});
