import { useEffect } from 'react';
import { getRouteByPathname, getRouteTitle } from '@app/routesManifest';
import { setDocumentBaseTitle } from '@shared/lib/documentTitle';

export function useAppRouteFrame(
  pathname: string,
  language: 'ar' | 'en',
  projectName: string,
  fallbackTitle: string,
) {
  const manifestRoute = getRouteByPathname(pathname);
  const pageTitle = manifestRoute ? getRouteTitle(manifestRoute, language) : fallbackTitle;

  useEffect(() => {
    setDocumentBaseTitle(`${projectName} | ${pageTitle}`);
  }, [pageTitle, projectName]);

  // The page-transition key is derived during render. It used to be a counter bumped
  // in an effect after the pathname changed, so every navigation mounted the new page
  // under the old key, then unmounted and mounted it again under the new one.
  return { pageKey: pathname, pageTitle, isDashboardRoute: pathname === '/' };
}
