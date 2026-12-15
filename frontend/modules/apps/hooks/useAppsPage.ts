import { useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from '@shared/components/ui/sonner';
import { usePermissions } from '@shared/hooks/usePermissions';
import { useTemporalContext } from '@app/providers/TemporalContext';
import { authQueryUserId, useAuthQueryGate } from '@shared/hooks/useAuthQueryGate';
import { useQueryErrorToast } from '@shared/hooks/useQueryErrorToast';
import { appService } from '@services/appService';
import { getErrorMessage } from '@services/serviceError';
import { logger } from '@shared/lib/logger';
import type { WorkType } from '@shared/types/shifts';
import { isHoursTrackedApp } from '@shared/lib/workType';
import { appsPageService } from '@modules/apps/lib/appsPageService';
import { appsRootQueryKey, appsOverviewQueryKey, appTargetQueryKey } from '@modules/apps/lib/queryKeys';
import { buildAppEmployees, getMonthBounds, normalizeCustomColumns, toAppUpsertPayload } from '@modules/apps/lib/appsModel';
import type { AppData, AppFormValues } from '@modules/apps/types';
import { useTranslation } from 'react-i18next';

export const useAppsPage = () => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { permissions } = usePermissions('apps');
  const { selectedMonth: monthYear } = useTemporalContext();
  const { enabled, userId } = useAuthQueryGate();
  const uid = authQueryUserId(userId);

  const [selectedAppId, setSelectedAppId] = useState<string | null>(null);
  const [modalApp, setModalApp] = useState<AppData | null | undefined>(undefined);
  const [deleteApp, setDeleteApp] = useState<AppData | null>(null);
  const dependencyRequest = useRef(0);
  const [appDependencies, setAppDependencies] = useState<Awaited<ReturnType<typeof appService.getAppDependencies>> | null>(null);
  const [appDependenciesFailed, setAppDependenciesFailed] = useState(false);

  const appsQuery = useQuery({
    queryKey: appsOverviewQueryKey(uid, monthYear),
    enabled,
    staleTime: 5 * 60_000,
    queryFn: () => appsPageService.getAppsOverview(monthYear),
  });

  const apps = appsQuery.data?.overview;
  const selectedApp = useMemo(
    () => apps?.find((app) => app.id === selectedAppId) ?? null,
    [apps, selectedAppId],
  );

  const targetQuery = useQuery({
    queryKey: appTargetQueryKey(uid, monthYear, selectedAppId ?? '__none__'),
    enabled: enabled && !!selectedAppId,
    staleTime: 5 * 60_000,
    queryFn: () => selectedAppId ? appService.getAppTargetForMonth(selectedAppId, monthYear) : null,
  });

  const appEmployees = useMemo(() => {
    const snapshot = appsQuery.data;
    if (!snapshot || !selectedAppId || !targetQuery.data) return [];
    const { daysInMonth, daysPassed } = getMonthBounds(monthYear);
    return buildAppEmployees({
      assignments: snapshot.assignments.filter(row => row.app_id === selectedAppId),
      orderRows: snapshot.orderRows.filter(row => row.app_id === selectedAppId),
      employeeTargetOrders: targetQuery.data.employeeTargetOrders,
      daysInMonth,
      daysPassed,
    });
  }, [appsQuery.data, monthYear, selectedAppId, targetQuery.data]);

  useQueryErrorToast(appsQuery.isError, appsQuery.error, t('platformsLoadError'), appsQuery.refetch);
  useQueryErrorToast(targetQuery.isError, targetQuery.error, t('platformsLoadError'), targetQuery.refetch);

  const invalidateApps = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: appsRootQueryKey }),
      queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      queryClient.invalidateQueries({ queryKey: ['orders'] }),
    ]);
  };

  const saveMutation = useMutation({
    mutationFn: async ({
      app,
      values,
    }: {
      app: AppData | null | undefined;
      values: AppFormValues;
    }) => {
      const payload = toAppUpsertPayload(values);

      if (app) {
        await appService.update(app.id, payload);
        return 'edit' as const;
      }

      await appService.create(payload);
      return 'create' as const;
    },
    onSuccess: async (mode) => {
      await invalidateApps();
      toast.success(mode === 'edit' ? t('applicationUpdated') : t('applicationAdded'));
      setModalApp(undefined);
    },
    onError: (error: unknown) => {
      const fallbackMessage = t('genericTryAgainError');
      toast.error(fallbackMessage, { description: getErrorMessage(error, fallbackMessage) });
    },
  });

  const toggleMonthlyActiveMutation = useMutation({
    mutationFn: (app: AppData) =>
      appService.toggleMonthlyActive(app.id, monthYear, !app.is_active_this_month),
    onSuccess: async () => {
      await invalidateApps();
      toast.success(t('operationCompleted'));
    },
    onError: () => {
      toast.error(t('genericTryAgainError'));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async ({ app, mode }: { app: AppData; mode: 'soft' | 'hard' }) => {
      if (mode === 'hard') {
        await appService.permanentDelete(app.id);
      } else {
        await appService.delete(app.id);
      }
    },
    onSuccess: async (_, { app }) => {
      await invalidateApps();
      if (selectedAppId === app.id) {
        setSelectedAppId(null);
      }
      setDeleteApp(null);
      setAppDependencies(null);
      setAppDependenciesFailed(false);
      toast.success(t('operationCompleted'));
    },
    onError: (error: unknown) => {
      const fallbackMessage = t('genericTryAgainError');
      toast.error(fallbackMessage, { description: getErrorMessage(error, fallbackMessage) });
    },
  });

  const toggleSelectApp = (app: AppData) => {
    setSelectedAppId((current) => (current === app.id ? null : app.id));
  };

  const handleDeleteClick = async (app: AppData) => {
    const request = ++dependencyRequest.current;
    setDeleteApp(app);
    setAppDependencies(null);
    setAppDependenciesFailed(false);
    try {
      const deps = await appService.getAppDependencies(app.id);
      if (request === dependencyRequest.current) setAppDependencies(deps);
    } catch (error) {
      logger.error('Failed to fetch dependencies', error);
      if (request === dependencyRequest.current) {
        setAppDependencies(null);
        setAppDependenciesFailed(true);
      }
    }
  };

  const handleWorkTypeChange = async (app: AppData, workType: WorkType) => {
    try {
      // Hours tracking is only valid on a shift app: switch it off before the type changes.
      if (isHoursTrackedApp(app)) {
        await appService.updateHoursSettings(app.id, {
          track_hours: false,
          monthly_hours_target: null,
          default_shift_hours: null,
        });
      }
      await appService.update(app.id, {
        ...toAppUpsertPayload({
          name: app.name,
          name_en: app.name_en ?? '',
          brand_color: app.brand_color,
          text_color: app.text_color,
          is_active: app.is_active,
          custom_columns: normalizeCustomColumns(app.custom_columns),
        }),
        work_type: workType,
      });
      await invalidateApps();
      toast.success(t('workTypeUpdated'));
    } catch (err: unknown) {
      const message = getErrorMessage(err, t('workTypeUpdateError'));
      toast.error(message);
    }
  };

  return {
    permissions,
    monthYear,
    apps: apps ?? [],
    appsLoading: appsQuery.isLoading,
    appsError: appsQuery.error,
    refetchApps: appsQuery.refetch,
    selectedApp,
    appEmployees,
    loadingEmployees: targetQuery.isFetching,
    modalApp,
    deleteApp,
    deleteMode: deleteMutation.variables?.mode,
    appDependencies,
    appDependenciesFailed,
    deleting: deleteMutation.isPending,
    savingApp: saveMutation.isPending,
    openingCreateModal: () => setModalApp(null),
    openingEditModal: (app: AppData) => setModalApp(app),
    closeModal: () => setModalApp(undefined),
    closeDeleteDialog: () => {
      dependencyRequest.current++;
      setDeleteApp(null);
      setAppDependencies(null);
      setAppDependenciesFailed(false);
    },
    setDeleteApp: handleDeleteClick,
    toggleSelectApp,
    saveApp: async (values: AppFormValues) => {
      try {
        await saveMutation.mutateAsync({ app: modalApp, values });
      } catch {
        // Mutation errors are handled centrally in the mutation callbacks.
      }
    },
    toggleMonthlyActive: async (app: AppData) => {
      try {
        await toggleMonthlyActiveMutation.mutateAsync(app);
      } catch {
        // Mutation errors are handled centrally in the mutation callbacks.
      }
    },
    confirmDelete: async (mode: 'soft' | 'hard') => {
      if (!deleteApp) return;
      // Never hard-delete before the user could see what goes with the platform.
      if (mode === 'hard' && !appDependencies) return;
      try {
        await deleteMutation.mutateAsync({ app: deleteApp, mode });
      } catch {
        // Mutation errors are handled centrally in the mutation callbacks.
      }
    },
    closeSelectedApp: () => setSelectedAppId(null),
    handleWorkTypeChange,
  };
};
