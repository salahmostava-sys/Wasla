import { useEffect, useRef, useState } from 'react';
import { getRouteByPathname, getRouteTitle } from '@app/routesManifest';

export function useAppRouteFrame(
  pathname: string,
  language: 'ar' | 'en',
  projectName: string,
  fallbackTitle: string,
) {
  const [pageKey, setPageKey] = useState(0);
  const previousPath = useRef(pathname);
  const manifestRoute = getRouteByPathname(pathname);
  const pageTitle = manifestRoute ? getRouteTitle(manifestRoute, language) : fallbackTitle;

  useEffect(() => {
    if (previousPath.current === pathname) return;
    previousPath.current = pathname;
    setPageKey((currentKey) => currentKey + 1);
  }, [pathname]);

  useEffect(() => {
    document.title = `${projectName} | ${pageTitle}`;
  }, [pageTitle, projectName]);

  return { pageKey, pageTitle, isDashboardRoute: pathname === '/' };
}
