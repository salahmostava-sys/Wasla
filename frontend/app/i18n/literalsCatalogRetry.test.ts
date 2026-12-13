import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const CATALOG_PATH = '@app/i18n/literalCatalog';

describe('English literal catalog loading', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.doUnmock(CATALOG_PATH);
  });

  it('retries in the same module after a failed first load instead of caching the rejection', async () => {
    vi.doMock(CATALOG_PATH, () => {
      throw new Error('chunk failed');
    });
    const literals = await import('@app/i18n/literals');

    await expect(literals.ensureEnglishLiteralCatalog()).rejects.toThrow();

    vi.doMock(CATALOG_PATH, () => ({ LITERAL_EN: { مرحبا: 'Hello' } }));
    await expect(literals.ensureEnglishLiteralCatalog()).resolves.toEqual({ مرحبا: 'Hello' });
    expect(literals.translateLiteral('en', 'مرحبا')).toBe('Hello');
  });

  it('keeps the Arabic fallback while the catalog is unavailable', async () => {
    vi.doMock(CATALOG_PATH, () => {
      throw new Error('offline');
    });
    const literals = await import('@app/i18n/literals');

    expect(literals.translateLiteral('en', 'مرحبا')).toBe('مرحبا');
  });

  it('does not raise an unhandled rejection from the fire-and-forget path', async () => {
    vi.doMock(CATALOG_PATH, () => {
      throw new Error('offline');
    });
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    const literals = await import('@app/i18n/literals');

    literals.requestEnglishLiteralCatalog(true);
    await new Promise((resolve) => setTimeout(resolve, 30));

    process.off('unhandledRejection', unhandled);
    expect(unhandled).not.toHaveBeenCalled();
  });
});
