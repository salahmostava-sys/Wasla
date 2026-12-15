import { runSafe } from '@shared/lib/logger';
import React from 'react';
import { format } from 'date-fns';
import { ar, enUS } from 'date-fns/locale';
import { Package, Trash2 } from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@shared/components/ui/alert-dialog';
import { PageSection } from '@shared/components/layout/PageScaffold';
import { Card, CardContent } from '@shared/components/ui/card';
import { AppCard, AddAppCard } from '@modules/apps/components/AppCard';
import { AppEmployeesPanel } from '@modules/apps/components/AppEmployeesPanel';
import { AppModal } from '@modules/apps/components/AppModal';
import { AppsPageHeader } from '@modules/apps/components/AppsPageHeader';
import { useAppsPage } from '@modules/apps/hooks/useAppsPage';
import { QueryErrorRetry } from '@shared/components/QueryErrorRetry';
import { Skeleton } from '@shared/components/ui/skeleton';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import type { WorkTypeChoice } from '@shared/lib/workType';
import type { AppData } from '@modules/apps/types';
import { useLanguage } from '@app/providers/LanguageContext';

type AppRemovalDialogProps = Pick<ReturnType<typeof useAppsPage>,
  'deleteApp' | 'deleteMode' | 'appDependencies' | 'appDependenciesFailed' | 'deleting' | 'closeDeleteDialog' | 'confirmDelete'>;

function RemovalDependencies({ appDependencies, appDependenciesFailed }: Pick<AppRemovalDialogProps, 'appDependencies' | 'appDependenciesFailed'>) {
  const { t } = useTranslation();
  if (!appDependencies) {
    return (
      <p role={appDependenciesFailed ? 'alert' : 'status'} className="text-xs text-muted-foreground">
        {appDependenciesFailed ? t('relatedDataLoadFailed') : t('relatedDataLoading')}
      </p>
    );
  }
  if (!appDependencies.hasAnyDependencies) return null;
  const counts = [
    ['relatedEmployeesCount', appDependencies.employeeAppsCount],
    ['relatedOrderRecordsCount', appDependencies.dailyOrdersCount],
    ['relatedMonthlyTargetsCount', appDependencies.appTargetsCount],
    ['relatedPricingRulesCount', appDependencies.pricingRulesCount],
    ['relatedShiftRecordsCount', appDependencies.dailyShiftsCount],
    ['relatedHybridRulesCount', appDependencies.hybridRulesCount],
    ['relatedMonthlyActivationsCount', appDependencies.monthlyActivationsCount],
    ['relatedSalaryTiersCount', appDependencies.salaryTiersCount],
  ] as const;
  return (
    <div className="bg-muted/50 rounded-lg p-3 space-y-1">
      <p className="text-xs font-semibold text-foreground">{t('relatedData')}</p>
      <ul className="text-xs text-muted-foreground space-y-0.5 ms-3">
        {counts.filter(([, count]) => count > 0).map(([label, count]) => (
          <li key={label}>• {t(label, { count })}</li>
        ))}
      </ul>
    </div>
  );
}

function RemovalActions({ deleting, deleteMode, confirmDelete, canDelete }:
  Pick<AppRemovalDialogProps, 'deleting' | 'deleteMode' | 'confirmDelete'> & { canDelete: boolean }) {
  const { t } = useTranslation();
  const activeMode = deleting ? deleteMode : null;
  return (
    <AlertDialogFooter className="gap-2 flex-col sm:flex-row">
      <AlertDialogCancel disabled={deleting}>{t('cancel')}</AlertDialogCancel>
      <AlertDialogAction
        onClick={(event) => { event.preventDefault(); runSafe(Promise.resolve(confirmDelete('soft')), 'AppsPage.confirmDelete'); }}
        disabled={deleting}
        className="bg-warning text-warning-foreground hover:bg-warning/90"
      >
        {activeMode === 'soft' ? t('archiving') : <><Package size={14} className="inline me-1" aria-hidden />{t('archive')}</>}
      </AlertDialogAction>
      <AlertDialogAction
        onClick={(event) => { event.preventDefault(); runSafe(Promise.resolve(confirmDelete('hard')), 'AppsPage.confirmDelete'); }}
        disabled={deleting || !canDelete}
        className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
      >
        {activeMode === 'hard' ? t('deleting') : <><Trash2 size={14} className="inline me-1" aria-hidden />{t('deletePermanently')}</>}
      </AlertDialogAction>
    </AlertDialogFooter>
  );
}

const AppRemovalDialog = ({
  deleteApp, deleteMode, appDependencies, appDependenciesFailed, deleting, closeDeleteDialog, confirmDelete,
}: AppRemovalDialogProps) => {
  const { t } = useTranslation();
  const { isRTL } = useLanguage();

  return (
    <AlertDialog open={!!deleteApp} onOpenChange={(open) => { if (!open && !deleting) closeDeleteDialog(); }}>
      <AlertDialogContent dir={isRTL ? 'rtl' : 'ltr'} className="max-w-2xl">
        <AlertDialogHeader>
          <AlertDialogTitle>{t('removePlatformTitle', { name: deleteApp?.name ?? '' })}</AlertDialogTitle>
          <AlertDialogDescription>{t('chooseRemovalMethod')}</AlertDialogDescription>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-warning/30 bg-warning/5 p-3 space-y-1">
              <p className="flex items-center gap-1.5 font-semibold text-sm"><Package size={14} aria-hidden /> {t('archive')}</p>
              <p className="text-xs text-muted-foreground">{t('archivePlatformDescription')}</p>
            </div>
            <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 space-y-1">
              <p className="flex items-center gap-1.5 font-semibold text-sm"><Trash2 size={14} aria-hidden /> {t('deletePermanently')}</p>
              <p className="text-xs text-muted-foreground">{t('deletePlatformPermanentlyDescription')}</p>
            </div>
          </div>
          <RemovalDependencies appDependencies={appDependencies} appDependenciesFailed={appDependenciesFailed} />
        </AlertDialogHeader>
        <RemovalActions deleting={deleting} deleteMode={deleteMode} confirmDelete={confirmDelete} canDelete={Boolean(appDependencies)} />
      </AlertDialogContent>
    </AlertDialog>
  );
};

const AppsPage = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { isRTL, lang } = useLanguage();
  const {
    permissions,
    monthYear,
    apps,
    appsLoading,
    appsError,
    refetchApps,
    selectedApp,
    appEmployees,
    loadingEmployees,
    modalApp,
    deleteApp,
    deleteMode,
    appDependencies,
    appDependenciesFailed,
    deleting,
    savingApp,
    openingCreateModal,
    openingEditModal,
    closeModal,
    closeDeleteDialog,
    setDeleteApp,
    toggleSelectApp,
    saveApp,
    toggleMonthlyActive,
    confirmDelete,
    closeSelectedApp,
    handleWorkTypeChange,
  } = useAppsPage();

  if (appsError && !appsLoading) {
    return (
      <div className="ds-page-stack" dir={isRTL ? 'rtl' : 'ltr'}>
        <AppsPageHeader canEdit={permissions.can_edit} onAdd={openingCreateModal} />
        <QueryErrorRetry
          error={appsError}
          onRetry={() => refetchApps()}
          title={t('platformsLoadError')}
        />
      </div>
    );
  }

  const pageTitle = (() => {
    const date = new Date(`${monthYear}-01`);
    const monthName = format(date, 'MMMM yyyy', { locale: lang === 'ar' ? ar : enUS });
    return t('platformsForMonth', { month: monthName });
  })();

  return (
    <div className="ds-page-stack" dir={isRTL ? 'rtl' : 'ltr'}>
      <AppsPageHeader canEdit={permissions.can_edit} onAdd={openingCreateModal} />

      <PageSection title={pageTitle}>
        {appsLoading && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5" role="status" aria-busy="true">
            {[1, 2, 3, 4, 5].map((item) => (
              <Skeleton key={item}  className="h-40 rounded-lg bg-muted/40" />
            ))}
          </div>
        )}
        {!appsLoading && apps.length === 0 && (
          <Card>
            <CardContent className="flex flex-col items-center justify-center py-12 text-center">
              <Package size={48} className="text-muted-foreground/50 mb-4" />
              <h3 className="text-lg font-medium">{t('noPlatforms')}</h3>
              <p className="text-sm text-muted-foreground mt-1">
                {permissions.can_edit
                  ? t('addPlatformToStart')
                  : t('noPlatformsAvailable')}
              </p>
            </CardContent>
          </Card>
        )}
        {!appsLoading && apps.length > 0 && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
            {apps.map((app) => {
              const isAppSelected = selectedApp?.id === app.id;
              return (
                <React.Fragment key={app.id}>
                  <AppCard
                    app={app}
                    selected={isAppSelected}
                    canEdit={permissions.can_edit}
                    onSelect={toggleSelectApp}
                    onEdit={openingEditModal}
                    onToggleActive={(item, event) => {
                      event.stopPropagation();
                      runSafe(toggleMonthlyActive(item), 'AppsPage.toggleMonthlyActive');
                    }}
                    onDelete={(item, event) => {
                      event.stopPropagation();
                      runSafe(setDeleteApp(item), 'AppsPage.setDeleteApp');
                    }}
                    onWorkTypeChange={(item: AppData, choice: WorkTypeChoice) => {
                      // An hours app needs a monthly target, so that choice is made on the settings page.
                      if (choice === 'shift_hours') {
                        navigate(`/apps/settings?app=${encodeURIComponent(item.id)}`);
                        return;
                      }
                      handleWorkTypeChange(item, choice).catch(() => undefined);
                    }}
                  />
                  {isAppSelected && (
                    <div className="col-span-2 md:col-span-3 lg:col-span-5 w-full mt-2 mb-4">
                      <AppEmployeesPanel
                        app={selectedApp}
                        monthYear={monthYear}
                        employees={appEmployees}
                        loading={loadingEmployees}
                        onClose={closeSelectedApp}
                      />
                    </div>
                  )}
                </React.Fragment>
              );
            })}

            {permissions.can_edit && <AddAppCard onClick={openingCreateModal} />}
          </div>
        )}
      </PageSection>

      {modalApp !== undefined && (
        <AppModal
          app={modalApp}
          saving={savingApp}
          onClose={closeModal}
          onSave={saveApp}
        />
      )}

      <AppRemovalDialog
        deleteApp={deleteApp}
        deleteMode={deleteMode}
        appDependencies={appDependencies}
        appDependenciesFailed={appDependenciesFailed}
        deleting={deleting}
        closeDeleteDialog={closeDeleteDialog}
        confirmDelete={confirmDelete}
      />
    </div>
  );
};

export default AppsPage;
