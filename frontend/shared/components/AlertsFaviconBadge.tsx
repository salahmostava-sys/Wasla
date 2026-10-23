import { useOpenAlerts } from '@shared/hooks/useAlerts';
import { useFaviconBadge } from '@shared/hooks/useFaviconBadge';

/** Keeps the favicon and tab-title badge equal to the alerts page's active count. */
export function AlertsFaviconBadge() {
  const { openAlerts } = useOpenAlerts();
  useFaviconBadge(openAlerts.length);
  return null;
}
