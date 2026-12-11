import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, AlertCircle, Package, Clock, RefreshCw, Timer } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { Button } from '@shared/components/ui/button';
import { Card, CardContent } from '@shared/components/ui/card';
import { Skeleton } from '@shared/components/ui/skeleton';
import { useAuthQueryGate, authQueryUserId } from '@shared/hooks/useAuthQueryGate';
import { usePermissions } from '@shared/hooks/usePermissions';
import { appService } from '@services/appService';
import { AppWorkTypeSettings } from '@modules/settings/components/AppWorkTypeSettings';
import type { WorkType } from '@shared/types/shifts';
import { getHoursWorkTypeLabel, isHoursTrackedApp } from '@shared/lib/workType';
import { toast } from '@shared/components/ui/sonner';
import { getErrorMessage } from '@services/serviceError';
import { useTranslation } from 'react-i18next';
import { useLanguage } from '@app/providers/LanguageContext';
import { readablePlatformText } from '@shared/lib/colorContrast';
import { PageHeader } from '@shared/components/layout/PageScaffold';
import { appCatalogQueryKey } from '@shared/hooks/useAppColors';

const APP_SETTINGS_SKELETON_KEYS = ['sk-1', 'sk-2', 'sk-3'] as const;

export function AppSettingsPage() {
  const { t } = useTranslation();
  const { isRTL } = useLanguage();
  const { enabled, userId } = useAuthQueryGate();
  const uid = authQueryUserId(userId);
  const queryClient = useQueryClient();
  const { permissions: { can_edit } = {} } = usePermissions('apps');
  // ?app=<id> opens that app's settings directly (the apps page sends hours choices here).
  const [searchParams] = useSearchParams();
  const [selectedAppId, setSelectedAppId] = useState<string | null>(() => searchParams.get('app'));
  const [workTypeUpdating, setWorkTypeUpdating] = useState(false);

  const { data: apps = [], isLoading, error } = useQuery({
    queryKey: appCatalogQueryKey(uid),
    queryFn: () => appService.getAll(),
    enabled,
  });

  const selectedApp = apps.find((a) => a.id === selectedAppId);
  const header = <PageHeader title={t('platformSettings')} description={t('platformSettingsDescription')} />;

  const handleWorkTypeChange = async (workType: WorkType) => {
    if (!selectedApp || workTypeUpdating) return;
    if (!can_edit) {
      toast.error(t('editPermissionDenied'));
      return;
    }

    setWorkTypeUpdating(true);
    try {
      await appService.update(selectedApp.id, {
        ...selectedApp,
        work_type: workType,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['apps'] }),
        queryClient.invalidateQueries({ queryKey: ['orders'] }),
      ]);
      toast.success(t('workTypeUpdated'));
    } catch (err: unknown) {
      const message = getErrorMessage(err, t('workTypeUpdateError'));
      toast.error(message);
      throw err;
    } finally {
      setWorkTypeUpdating(false);
    }
  };

  if (isLoading) {
    return (
      <div className="ds-page-stack" dir={isRTL ? 'rtl' : 'ltr'}>
        <div className="space-y-2">
          <Skeleton className="h-7 w-48 rounded-lg" />
          <Skeleton className="h-4 w-72 max-w-full rounded" />
        </div>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {APP_SETTINGS_SKELETON_KEYS.map((key) => (
            <div key={key} className="ds-section flex items-center gap-4 p-4">
              <Skeleton className="h-12 w-12 rounded-lg flex-shrink-0" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-24 rounded" />
                <Skeleton className="h-3 w-32 rounded" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="ds-page-stack" dir={isRTL ? 'rtl' : 'ltr'}>
        {header}
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <AlertCircle size={48} className="text-destructive mb-4" />
            <h3 className="text-lg font-medium">{t('dataLoadError')}</h3>
            <p className="text-sm text-muted-foreground mt-1">
              {getErrorMessage(error, t('platformsGenericLoadError'))}
            </p>
            <Button
              variant="outline"
              className="mt-4"
              onClick={() => queryClient.invalidateQueries({ queryKey: appCatalogQueryKey(uid) })}
            >
              {t('retry')}
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (apps.length === 0) {
    return (
      <div className="ds-page-stack" dir={isRTL ? 'rtl' : 'ltr'}>
        {header}
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <Package size={48} className="text-muted-foreground/50 mb-4" />
            <h3 className="text-lg font-medium">{t('noPlatforms')}</h3>
            <p className="text-sm text-muted-foreground mt-1">
              {t('addPlatformsFromManagement')}
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (selectedApp) {
    return (
      <div className="ds-page-stack" dir={isRTL ? 'rtl' : 'ltr'}>
        {header}
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setSelectedAppId(null)}
          className="gap-2"
        >
          {isRTL ? <ArrowRight size={16} /> : <ArrowLeft size={16} />}
          {t('backToList')}
        </Button>
        <AppWorkTypeSettings
          appId={selectedApp.id}
          appName={selectedApp.name}
          currentWorkType={(selectedApp.work_type || 'orders') as WorkType}
          trackHours={selectedApp.track_hours ?? false}
          monthlyHoursTarget={selectedApp.monthly_hours_target ?? null}
          defaultShiftHours={selectedApp.default_shift_hours ?? null}
          onWorkTypeChange={handleWorkTypeChange}
          onHoursSettingsSaved={async () => {
            await Promise.all([
              queryClient.invalidateQueries({ queryKey: ['apps'] }),
              queryClient.invalidateQueries({ queryKey: ['orders'] }),
            ]);
          }}
        />
      </div>
    );
  }

  return (
    <div className="ds-page-stack" dir={isRTL ? 'rtl' : 'ltr'}>
      {header}

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {apps.map((app) => (
          <Button variant="ghost" type="button"
            key={app.id}
            onClick={() => setSelectedAppId(app.id)}
            className="ds-section flex h-auto items-center justify-start gap-4 p-4 text-start"
          >
            <div
              className="flex h-12 w-12 items-center justify-center rounded-lg text-lg font-bold"
              style={{ backgroundColor: app.brand_color, color: readablePlatformText(app.brand_color, app.text_color) }}
            >
              {app.name.charAt(0)}
            </div>
            <div className="flex-1">
              <h3 className="font-medium">{app.name}</h3>
              <p className="flex items-center gap-1 text-xs text-muted-foreground">
                {app.work_type === 'orders' && <><Package size={11} aria-hidden />{t('workTypeOrders')}</>}
                {isHoursTrackedApp(app) && <><Timer size={11} aria-hidden />{getHoursWorkTypeLabel(app.monthly_hours_target)}</>}
                {app.work_type === 'shift' && !isHoursTrackedApp(app) && <><Clock size={11} aria-hidden />{t('workTypeShift')}</>}
                {app.work_type === 'hybrid' && <><RefreshCw size={11} aria-hidden />{t('workTypeHybrid')}</>}
                {!app.work_type && <><Package size={11} aria-hidden />{t('workTypeOrdersDefault')}</>}
              </p>
            </div>
          </Button>
        ))}
      </div>
    </div>
  );
}
