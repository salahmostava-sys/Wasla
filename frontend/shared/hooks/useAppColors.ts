import { useMemo } from 'react';
import { appService } from '@services/appService';
import { useAuthedQuery } from '@shared/hooks/useAuthedQuery';
import { normalizeCustomColumns, type CustomColumn } from '@shared/lib/customColumns';
import { getContrastTextColor, readablePlatformText } from '@shared/lib/colorContrast';

export type { CustomColumn } from '@shared/lib/customColumns';

export interface AppColorData {
  id: string;
  name: string;
  brand_color: string;
  text_color: string;
  is_active: boolean;
  custom_columns?: CustomColumn[];
}

const FALLBACK_COLORS = ['#1e40af', '#1e9e5a', '#d97706', '#0284c7', '#152d7b', '#b91c1c'];

const appColorsQueryKey = (userId: string) => ['apps', userId, 'colors'] as const;

/** Readable text colour (black or white) on `hexColor`, by WCAG contrast ratio. */
export function getContrastText(hexColor: string): string {
  return getContrastTextColor(hexColor);
}

export const getAppColor = (apps: AppColorData[], appName: string) => {
  const idx = Math.max(0, apps.findIndex((app) => app.name === appName));
  const app = apps.find((item) => item.name === appName);
  const brand = app?.brand_color || FALLBACK_COLORS[idx % FALLBACK_COLORS.length];
  // Stored text_color when it is readable on the brand colour, else auto-contrast.
  const text = readablePlatformText(brand, app?.text_color);
  return {
    bg: `${brand}22`,
    cellBg: `${brand}15`,
    text: brand,
    val: brand,
    solid: brand,
    solidText: text,
  };
};

export const useAppColors = () => {
  const query = useAuthedQuery({
    buildQueryKey: appColorsQueryKey,
    staleTime: 30 * 60_000,
    gcTime: 60 * 60_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    requireUser: false,
    notifyOnError: false,
    queryFn: async (): Promise<AppColorData[]> => {
      const apps = await appService.getAll();
      return apps.map((app, index) => {
        const brand = app.brand_color || FALLBACK_COLORS[index % FALLBACK_COLORS.length];
        return {
          id: app.id,
          name: app.name,
          brand_color: brand,
          // Stored text_color when it is readable on the brand colour, else auto-contrast.
          text_color: readablePlatformText(brand, app.text_color),
          is_active: app.is_active ?? true,
          custom_columns: normalizeCustomColumns(app.custom_columns),
        };
      });
    },
  });

  const apps = query.data;
  const activeApps = useMemo(() => (apps ?? []).filter((app) => app.is_active), [apps]);
  return { apps: apps ?? [], activeApps, loading: query.isLoading };
};

