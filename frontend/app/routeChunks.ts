import { lazy, type ComponentType } from 'react';
import { trackChunkLoad } from '@shared/lib/pendingChunkLoads';

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- mirrors React.lazy's own constraint
type AnyComponent = ComponentType<any>; // skipcq: JS-0323

type RouteChunk<T extends AnyComponent> = {
  load: () => Promise<{ default: T }>;
  isLoaded: () => boolean;
};

/**
 * Wraps a page's dynamic import so the same download can be started early (at boot,
 * on link hover) and then reused by `React.lazy`. A failed load is forgotten, so the
 * next attempt — the real render — retries instead of replaying the failure.
 */
function routeChunk<T extends AnyComponent>(importer: () => Promise<{ default: T }>): RouteChunk<T> {
  let pending: Promise<{ default: T }> | null = null;
  let loaded = false;
  return {
    load: () => {
      pending ??= importer().then(
        (module) => {
          loaded = true;
          return module;
        },
        (error: unknown) => {
          pending = null;
          throw error;
        },
      );
      return pending;
    },
    isLoaded: () => loaded,
  };
}

/** `React.lazy` over a route chunk; a render that has to wait for it shows the progress bar. */
export function lazyRoute<T extends AnyComponent>(chunk: RouteChunk<T>) {
  return lazy(() => (chunk.isLoaded() ? chunk.load() : trackChunkLoad(chunk.load())));
}

export const loginChunk = routeChunk(() => import('@modules/auth/pages/LoginPage'));
export const dashboardLayoutChunk = routeChunk(() => import('@app/layout/DashboardLayout'));
export const notFoundChunk = routeChunk(() => import('@app/pages/NotFound'));

/** Every guarded page, by the path its route renders at. */
export const pageChunks = {
  '/': routeChunk(() => import('@modules/dashboard/pages/DashboardPage')),
  '/employees': routeChunk(() => import('@modules/employees/pages/EmployeesPage')),
  '/attendance': routeChunk(() => import('@modules/attendance/pages/AttendancePage')),
  '/orders': routeChunk(() => import('@modules/orders/pages/OrdersPage')),
  '/salaries': routeChunk(() => import('@modules/salaries/pages/SalariesPage')),
  '/advances': routeChunk(() => import('@modules/advances/pages/AdvancesPage')),
  '/leaves': routeChunk(() => import('@modules/leaves/pages/LeavesPage')),
  '/letters': routeChunk(() => import('@modules/letters/pages/LettersPage')),
  '/fuel': routeChunk(() => import('@modules/fuel/pages/FuelPage')),
  '/maintenance': routeChunk(() => import('@modules/maintenance/pages/MaintenancePage')),
  '/maintenance/vehicle-report': routeChunk(() => import('@modules/maintenance/pages/VehicleReportPage')),
  '/apps': routeChunk(() => import('@modules/apps/pages/AppsPage')),
  '/apps/settings': routeChunk(() => import('@modules/apps/pages/AppSettingsPage').then((m) => ({ default: m.AppSettingsPage }))),
  '/alerts': routeChunk(() => import('@modules/alerts/pages/AlertsPage')),
  '/settings': routeChunk(() => import('@modules/settings/pages/SettingsHubPage')),
  '/telegram': routeChunk(() => import('@modules/settings/pages/TelegramPage')),
  '/violation-resolver': routeChunk(() => import('@modules/violations/pages/ViolationResolverPage')),
  '/motorcycles': routeChunk(() => import('@modules/vehicles/pages/MotorcyclesPage')),
  '/vehicle-assignment': routeChunk(() => import('@modules/vehicles/pages/VehicleAssignmentPage')),
  '/employee-tiers': routeChunk(() => import('@modules/employees/pages/EmployeeTiersPage')),
  '/profile': routeChunk(() => import('@modules/auth/pages/ProfilePage')),
};

type PagePath = keyof typeof pageChunks;

const ignoreFailure = () => {
  // A failed early download is not an error: the page's own render loads it again and
  // reports (or recovers from) the failure there.
};

const toRoutePath = (path: string): string => {
  const pathname = path.split(/[?#]/, 1)[0] || '/';
  const floor = pathname.length > 1 ? 0 : 1;
  let end = pathname.length;
  while (end > floor && pathname.codePointAt(end - 1) === 47) end -= 1;
  return pathname.slice(0, end);
};

/** Starts downloading the page chunk for `path` (a pathname or link target); no-op for unknown paths. */
export function preloadRouteChunk(path: string): void {
  const routePath = toRoutePath(path);
  if (!Object.hasOwn(pageChunks, routePath)) return;
  pageChunks[routePath as PagePath].load().catch(ignoreFailure);
}

/**
 * Boot: the guarded page cannot render — so `React.lazy` cannot start its download —
 * until the session, role and permissions have resolved. Start the layout and the
 * current page's chunks now, in parallel with those requests.
 */
export function preloadBootChunks(pathname: string): void {
  if (toRoutePath(pathname) === '/login') return;
  dashboardLayoutChunk.load().catch(ignoreFailure);
  preloadRouteChunk(pathname);
}
