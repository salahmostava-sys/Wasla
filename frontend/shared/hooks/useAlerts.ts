import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { format, addDays } from 'date-fns';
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
  type LeaveReturnAlertRow,
  type Alert,
} from '@shared/lib/alertsBuilder';
import { defaultQueryRetry } from '@shared/lib/query';
import { alertQueryKeys, invalidateAlertData } from '@shared/lib/queryKeys/alerts';
import {
  REALTIME_TABLES_ALERTS,
  useRealtimePostgresChanges,
} from '@shared/hooks/useRealtimePostgresChanges';
import type { RealtimeTableChange } from '@services/realtimeService';

const FETCH_ALERTS_TIMEOUT_MS = 45_000;
const ALERTS_CACHE_FRESHNESS_MS = 5 * 60_000;
const ISO_DATE_FORMAT = 'yyyy-MM-dd';

const ALERT_EMPLOYEE_EXPIRY_FIELDS = ['residency_expiry', 'probation_end_date', 'health_insurance_expiry', 'license_expiry'];
const ALERT_VEHICLE_STATUSES = new Set(['active', 'maintenance', 'rental']);
const hasAnyValue = (row: Record<string, unknown>, fields: readonly string[]) => fields.some((field) => row[field] != null);

/**
 * Drops realtime events that cannot change `alerts_page_data_rpc`'s result, so they do
 * not refetch the whole alerts read model. Only INSERTs are judged: an UPDATE or DELETE
 * payload carries no previous row (no REPLICA IDENTITY FULL), so a row leaving the alert
 * set looks the same as an irrelevant one and must always be handled.
 */
export function isAlertRelevantChange(change: RealtimeTableChange): boolean {
  if (change.eventType !== 'INSERT') return true;
  const row = change.new ?? {};
  switch (change.table) {
    // The RPC reads only `apps.name`, through platform accounts — a new app has none yet.
    case 'apps':
      return false;
    case 'employees':
      return row.status === 'active' && hasAnyValue(row, ALERT_EMPLOYEE_EXPIRY_FIELDS);
    case 'vehicles':
      return typeof row.status === 'string' && ALERT_VEHICLE_STATUSES.has(row.status);
    default:
      return true;
  }
}

export const useAlerts = (options: { enabled?: boolean; minHorizonDate?: string } = {}) => {
  const { settings, loading: settingsLoading } = useSystemSettings();
  const { lang } = useLanguage();
  const { enabled: authEnabled, userId } = useAuthQueryGate();
  const uid = authQueryUserId(userId);
  const iqamaAlertDays = settings?.iqama_alert_days ?? 90;
  // The horizon is part of the key. Fetching before the settings arrive keys the first
  // request on the default 90 days and, when the project uses another value, fetches the
  // whole read model a second time moments later.
  const queryEnabled = authEnabled && !settingsLoading && (options.enabled ?? true);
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
      const [employeesRes, vehiclesRes, platformAccountsRes, dbAlertsRes, sparePartsRes, abscondedRes, commercialRecordsRes, rentalVehiclesRes, leaveReturnsRes] =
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
          leaveReturnsRes: leaveReturnsRes as { data: LeaveReturnAlertRow[] | null },
        },
        expiryHorizon, today,
      );
    },
    retry: defaultQueryRetry,
    staleTime: ALERTS_CACHE_FRESHNESS_MS,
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
    { shouldHandle: isAlertRelevantChange },
  );

  const query = useAlerts();
  const todayIso = format(new Date(), ISO_DATE_FORMAT);
  const openAlerts = useMemo(
    () => (query.data ?? []).filter((alert) => !alert.resolved && !isAlertSnoozedForNow(alert, todayIso)),
    [query.data, todayIso],
  );
  return { ...query, openAlerts };
};
