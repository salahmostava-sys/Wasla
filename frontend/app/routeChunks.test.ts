import { describe, expect, it, vi } from 'vitest';
import { routesManifest } from '@app/routesManifest';

const imports = vi.hoisted(() => ({
  employees: vi.fn(),
  layout: vi.fn(),
}));

vi.mock('@modules/employees/pages/EmployeesPage', () => {
  imports.employees();
  return { default: () => null };
});
vi.mock('@app/layout/DashboardLayout', () => {
  imports.layout();
  return { default: () => null };
});

const { pageChunks, preloadBootChunks, preloadRouteChunk } = await import('./routeChunks');

describe('routeChunks', () => {
  it('has a chunk for every page path in the route manifest', () => {
    const pagePaths = routesManifest
      .filter((route) => !route.public)
      .map((route) => route.path.split('?')[0]);

    for (const path of pagePaths) {
      expect(Object.keys(pageChunks), path).toContain(path);
    }
  });

  it('reuses one download for the boot preload, hover preloads and the lazy render', async () => {
    preloadBootChunks('/employees/');
    preloadRouteChunk('/employees?tab=archive');
    await pageChunks['/employees'].load();

    expect(imports.employees).toHaveBeenCalledTimes(1);
    expect(imports.layout).toHaveBeenCalledTimes(1);
    expect(pageChunks['/employees'].isLoaded()).toBe(true);
  });

  it('ignores paths that are not pages', () => {
    expect(() => preloadRouteChunk('/no-such-page')).not.toThrow();
    expect(() => preloadRouteChunk('/toString')).not.toThrow();
  });
});
