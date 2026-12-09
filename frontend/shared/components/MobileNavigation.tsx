import { LayoutDashboard, Package, Users, Wallet } from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { useLanguage } from '@app/providers/LanguageContext';
import { getRouteTitle, routesManifest, toPagePermissionKey } from '@app/routesManifest';
import { usePermissionMap } from '@shared/hooks/usePermissions';
import { AppSidebarTrigger } from './AppSidebarTrigger';

const shortcuts = { dashboard: LayoutDashboard, employees: Users, orders: Package, salaries: Wallet };
const destinations = routesManifest.flatMap(route => {
  if (!Object.hasOwn(shortcuts, route.id)) return [];
  return [{ route, Icon: shortcuts[route.id as keyof typeof shortcuts] }];
});

export function MobileNavigation() {
  const { lang } = useLanguage();
  const { permissionsByPage } = usePermissionMap();
  return (
    <nav
      aria-label={lang === 'ar' ? 'التنقل السريع' : 'Quick navigation'}
      className="flex shrink-0 items-stretch justify-around gap-1 border-t border-border bg-card px-1 pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      {destinations.map(({ route, Icon }) => {
        const permission = toPagePermissionKey(route.permission);
        if (permission && !permissionsByPage[permission]?.can_view) return null;
        return (
          <NavLink key={route.id} to={route.path} end={route.path === '/'}
            className="group flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-lg text-xs font-medium text-muted-foreground aria-[current=page]:font-bold aria-[current=page]:text-primary"
          >
            <span className={route.id === 'orders'
              ? 'flex size-8 items-center justify-center rounded-full bg-primary text-primary-foreground'
              : 'flex h-6 items-center justify-center rounded-full px-2 group-aria-[current=page]:bg-accent'}>
              <Icon size={18} aria-hidden />
            </span>
            <span className="max-w-full truncate">{getRouteTitle(route, lang)}</span>
          </NavLink>
        );
      })}
      <AppSidebarTrigger label={lang === 'ar' ? 'المزيد' : 'More'} className="h-auto min-h-14 w-auto flex-1 flex-col gap-1 px-1 text-xs" />
    </nav>
  );
}
