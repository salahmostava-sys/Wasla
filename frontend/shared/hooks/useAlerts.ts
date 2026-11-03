import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { format, addDays } from 'date-fns';
import { useQueryClient } from '@tanstack/react-query';
import { useLanguage } from '@app/providers/LanguageContext';
import { useSystemSettings } from '@app/providers/SystemSettingsContext';
import { authQueryUserId, useAuthQueryGate } from '@shared/hooks/useAuthQueryGate';
import { alertsService } from '@services/alertsService';
import {
  buildAlertsFromResponses,
  type EmployeeAlertRow,
  type VehicleExpiryRow,
  type PlatformAccountAlertRow,
  type PersistedAlertRow,
  type LowStockSparePartAlertRow,
  type AbscondedEmployeeAlertRow,
  type CommercialRecordRenewalCostRow,
  type VehicleRentalAlertRow,
  type Alert,
} from '@shared/lib/alertsBuilder';
import { defaultQueryRetry } from '@shared/lib/query';
import { alertQueryKeys, invalidateAlertData } from '@shared/lib/queryKeys/alerts';
import {
  REALTIME_TABLES_ALERTS,
  useRealtimePostgresChanges,
} from '@shared/hooks/useRealtimePostgresChanges';

const FETCH_ALERTS_TIMEOUT_MS = 45_000;
const ALERTS_CACHE_FRESHNESS_MS = 5 * 60_000;
const ISO_DATE_FORMAT = 'yyyy-MM-dd';

export const useAlertSummary = () => {
  const queryClient = useQueryClient();
  const { settings } = useSystemSettings();
  const { enabled, userId } = useAuthQueryGate();
  const uid = authQueryUserId(userId);
  const iqamaAlertDays = settings?.iqama_alert_days ?? 90;

  useRealtimePostgresChanges(
    `alerts-global-${uid}`,
    enabled ? REALTIME_TABLES_ALERTS : [],
    () => { void invalidateAlertData(queryClient, uid); },
  );

  return useQuery({
    queryKey: alertQueryKeys.summary(uid, iqamaAlertDays),
    enabled,
    staleTime: ALERTS_CACHE_FRESHNESS_MS,
    refetchOnWindowFocus: false,
    refetchOnReconnect: true,
    retry: defaultQueryRetry,
    queryFn: () => {
      const today = new Date();
      return alertsService.fetchSummary(
        format(addDays(today, iqamaAlertDays), ISO_DATE_FORMAT),
        format(addDays(today, 7), ISO_DATE_FORMAT),
      );
    },
  });
};

export const useAlerts = (options: { enabled?: boolean; minHorizonDate?: string } = {}) => {
  const { settings } = useSystemSettings();
  const { lang } = useLanguage();
  const { enabled: authEnabled, userId } = useAuthQueryGate();
  const uid = authQueryUserId(userId);
  const iqamaAlertDays = settings?.iqama_alert_days ?? 90;
  const queryEnabled = authEnabled && (options.enabled ?? true);
  const minHorizonDate = options.minHorizonDate;

  const query = useQuery({
    queryKey: alertQueryKeys.pageData(uid, iqamaAlertDays, lang, minHorizonDate),
    enabled: queryEnabled,
    queryFn: async () => {
      const today = new Date();
      /**
       * كل التنبيهات الزمنية ضمن N يومًا من اليوم (يُضبط من إعدادات المشروع: أيام تنبيه الإقامة/المنصات) —
       * يُمدَّد تلقائياً إذا طلبت صفحة التنبيهات تاريخاً أبعد (فلتر فترة الاستحقاق) حتى لا يُستبعد ما يقع
       * خارج هذا المدى الافتراضي من الاستعلام نفسه.
       */
      const defaultHorizon = format(addDays(today, iqamaAlertDays), ISO_DATE_FORMAT);
      const expiryHorizon = minHorizonDate && minHorizonDate > defaultHorizon ? minHorizonDate : defaultHorizon;
      const [employeesRes, vehiclesRes, platformAccountsRes, dbAlertsRes, sparePartsRes, abscondedRes, commercialRecordsRes, rentalVehiclesRes] =
        await alertsService.fetchAlertsDataWithTimeout(expiryHorizon, FETCH_ALERTS_TIMEOUT_MS);
      // Supabase responses are { data, error } — buildAlertsFromResponses reads only .data
      return buildAlertsFromResponses(
        {
          employeesRes: employeesRes as { data: EmployeeAlertRow[] | null },
          vehiclesRes: vehiclesRes as { data: VehicleExpiryRow[] | null },
          platformAccountsRes: platformAccountsRes as { data: PlatformAccountAlertRow[] | null },
          dbAlertsRes: dbAlertsRes as { data: PersistedAlertRow[] | null },
          sparePartsRes: sparePartsRes as { data: LowStockSparePartAlertRow[] | null },
          abscondedRes: abscondedRes as { data: AbscondedEmployeeAlertRow[] | null },
          commercialRecordsRes: commercialRecordsRes as { data: CommercialRecordRenewalCostRow[] | null },
          rentalVehiclesRes: rentalVehiclesRes as { data: VehicleRentalAlertRow[] | null },
        },
        expiryHorizon, today,
      );
    },
    retry: defaultQueryRetry,
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: true,
  });

  return { ...query, uid, iqamaAlertDays };
};

/** Snoozed and not yet due back — hidden from the alerts page until the snooze ends. */
export const isAlertSnoozedForNow = (alert: Alert, todayIso: string): boolean => Boolean(
  !alert.resolved
  && alert.workflowStatus === 'snoozed'
  && alert.snoozedUntil
  && alert.snoozedUntil > todayIso,
);

/**
 * The open alerts exactly as the alerts page counts them («N تنبيه نشط»): built from
 * the same data and rules, minus resolved ones and ones snoozed until a later day.
 *
 * The bell and the tab title used to read `alerts_summary_rpc`, a separate SQL count
 * that also included absconded riders and other rows the page deliberately leaves
 * out — the header said 74 while the page listed 50. One source keeps them equal.
 */
export const useOpenAlerts = () => {
  const queryClient = useQueryClient();
  const { enabled, userId } = useAuthQueryGate();
  const uid = authQueryUserId(userId);

  useRealtimePostgresChanges(
    `alerts-global-${uid}`,
    enabled ? REALTIME_TABLES_ALERTS : [],
    () => { void invalidateAlertData(queryClient, uid); },
  );

  const query = useAlerts();
  const todayIso = format(new Date(), ISO_DATE_FORMAT);
  const openAlerts = useMemo(
    () => (query.data ?? []).filter((alert) => !alert.resolved && !isAlertSnoozedForNow(alert, todayIso)),
    [query.data, todayIso],
  );
  return { ...query, openAlerts };
};
