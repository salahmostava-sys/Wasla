import { supabase } from '@services/supabase/client';
import { ServiceError, toServiceError } from '@services/serviceError';
import { fetchAllPages } from '@shared/lib/supabaseUtils';
import { logError } from '@shared/lib/logger';
import { tlKey } from '@app/i18n/literals';

export const COMMERCIAL_RECORDS_MIGRATION_REQUIRED_MESSAGE = tlKey(
  'يلزم تطبيق migration السجلات التجارية أولاً حتى يمكن إدارة السجلات من الواجهة.',
);

export type CommercialRecordItem = {
  id: string | null;
  name: string;
  registration_number: string | null;
  residency_renewal_monthly_cost: number | null;
  residency_renewal_cost_period: 'monthly' | 'yearly';
  usage_count: number;
  source: 'managed' | 'legacy';
};

export type CommercialRecordCatalog = {
  tableAvailable: boolean;
  records: CommercialRecordItem[];
};

export type CommercialRecordInput = {
  name: string;
  registration_number?: string | null;
  residency_renewal_monthly_cost?: number | null;
  residency_renewal_cost_period?: 'monthly' | 'yearly';
};

type CommercialRecordRow = {
  id: string;
  name: string;
  registration_number: string | null;
  residency_renewal_monthly_cost: number | null;
  residency_renewal_cost_period: 'monthly' | 'yearly' | null;
};

const normalizeCommercialRecordName = (value: string | null | undefined) => value?.trim() ?? '';

const normalizeCommercialRecordKey = (value: string | null | undefined) =>
  normalizeCommercialRecordName(value).toLocaleLowerCase();

const normalizeOptionalText = (value: string | null | undefined) => {
  const normalizedText = value?.trim() ?? '';
  return normalizedText || null;
};

const normalizeResidencyRenewalMonthlyCost = (value: number | null | undefined) => {
  if (value === null || value === undefined) return null;
  if (!Number.isFinite(value) || value < 0) {
    throw new ServiceError('تكلفة تجديد الإقامة الشهرية يجب أن تكون رقماً موجباً أو صفراً');
  }
  return value;
};

const normalizeRenewalCostPeriod = (value: CommercialRecordInput['residency_renewal_cost_period']) =>
  value === 'yearly' ? 'yearly' : 'monthly';

const buildCommercialRecordPayload = (record: CommercialRecordInput) => {
  const normalizedName = normalizeCommercialRecordName(record.name);
  if (!normalizedName) {
    throw new ServiceError('اسم السجل التجاري مطلوب');
  }

  return {
    name: normalizedName,
    registration_number: normalizeOptionalText(record.registration_number),
    residency_renewal_monthly_cost: normalizeResidencyRenewalMonthlyCost(record.residency_renewal_monthly_cost),
    residency_renewal_cost_period: normalizeRenewalCostPeriod(record.residency_renewal_cost_period),
  };
};

const isMissingCommercialRecordsTable = (error: unknown) => {
  const message =
    error && typeof error === 'object' && 'message' in error && typeof (error as { message?: unknown }).message === 'string'
      ? (error as { message: string }).message
      : '';

  return message.includes('commercial_records') && (
    message.includes('does not exist') ||
    message.includes('Could not find the table') ||
    message.includes('schema cache')
  );
};

async function listManagedCommercialRecords(): Promise<CommercialRecordRow[]> {
  const data = await fetchAllPages<{
    id: string;
    name: string;
    registration_number: string | null;
    residency_renewal_monthly_cost: number | null;
    residency_renewal_cost_period: string | null;
  }>(async (offset, limit) => await supabase
    .from('commercial_records')
    .select('id, name, registration_number, residency_renewal_monthly_cost, residency_renewal_cost_period')
    .order('name', { ascending: true })
    .order('id', { ascending: true })
    .range(offset, offset + limit - 1));

  return data.map((row) => ({
    ...row,
    residency_renewal_cost_period:
      row.residency_renewal_cost_period === 'yearly'
        ? 'yearly'
        : row.residency_renewal_cost_period === 'monthly'
          ? 'monthly'
          : null,
  }));
}

async function listEmployeeCommercialRecordUsage(): Promise<Map<string, { name: string; count: number }>> {
  let data: Array<{ commercial_record?: string | null; status?: string | null; sponsorship_status?: string | null }>;
  try {
    data = await fetchAllPages(async (offset, limit) => await supabase
      .from('employees')
      .select('commercial_record, status, sponsorship_status')
      .not('commercial_record', 'is', null)
      .eq('status', 'active')
      .order('id')
      .range(offset, offset + limit - 1));
  } catch (error) {
    throw toServiceError(error, 'commercialRecordService.listEmployeeCommercialRecordUsage');
  }

  const excludedSponsorshipStatuses = new Set(['absconded', 'terminated', 'final_exit', 'expired', 'inactive', 'canceled']);
  const counts = new Map<string, { name: string; count: number }>();
  for (const row of data ?? []) {
    const sponsorshipStatus = String((row as { sponsorship_status?: string | null }).sponsorship_status ?? '').toLowerCase();
    if (excludedSponsorshipStatuses.has(sponsorshipStatus)) continue;

    const name = normalizeCommercialRecordName((row as { commercial_record?: string | null }).commercial_record);
    if (!name) continue;
    const key = normalizeCommercialRecordKey(name);
    const current = counts.get(key);
    if (current) {
      current.count += 1;
    } else {
      counts.set(key, { name, count: 1 });
    }
  }
  return counts;
}

function throwRecordUpdateError(updateRecordError: unknown): never {
  if (isMissingCommercialRecordsTable(updateRecordError)) {
    throw new ServiceError(COMMERCIAL_RECORDS_MIGRATION_REQUIRED_MESSAGE, updateRecordError);
  }
  throw toServiceError(updateRecordError, 'commercialRecordService.updateRecord.record');
}

export const commercialRecordService = {
  async listCatalog(): Promise<CommercialRecordCatalog> {
    const usageMap = await listEmployeeCommercialRecordUsage();

    let managedRows: CommercialRecordRow[] = [];
    let tableAvailable = true;

    try {
      managedRows = await listManagedCommercialRecords();
    } catch (error) {
      if (!isMissingCommercialRecordsTable(error)) {
        throw toServiceError(error, 'commercialRecordService.listCatalog');
      }
      tableAvailable = false;
    }

    const managedByKey = new Map<string, CommercialRecordItem>();
    for (const row of managedRows) {
      const key = normalizeCommercialRecordKey(row.name);
      managedByKey.set(key, {
        id: row.id,
        name: normalizeCommercialRecordName(row.name),
        registration_number: row.registration_number,
        residency_renewal_monthly_cost: row.residency_renewal_monthly_cost,
        residency_renewal_cost_period: row.residency_renewal_cost_period ?? 'monthly',
        usage_count: usageMap.get(key)?.count ?? 0,
        source: 'managed',
      });
    }

    const records: CommercialRecordItem[] = [...managedByKey.values()];
    for (const [key, usage] of usageMap.entries()) {
      if (managedByKey.has(key)) continue;
      records.push({
        id: null,
        name: usage.name,
        registration_number: null,
        residency_renewal_monthly_cost: null,
        residency_renewal_cost_period: 'monthly',
        usage_count: usage.count,
        source: 'legacy',
      });
    }

    records.sort((a, b) => {
      if (a.usage_count !== b.usage_count) return b.usage_count - a.usage_count;
      return a.name.localeCompare(b.name, 'ar');
    });

    return { tableAvailable, records };
  },

  async createRecord(record: CommercialRecordInput) {
    const payload = buildCommercialRecordPayload(record);

    const { data, error } = await supabase
      .from('commercial_records')
      .insert(payload)
      .select('id, name, registration_number, residency_renewal_monthly_cost, residency_renewal_cost_period')
      .single();

    if (error) {
      if (isMissingCommercialRecordsTable(error)) {
        throw new ServiceError(COMMERCIAL_RECORDS_MIGRATION_REQUIRED_MESSAGE, error);
      }
      throw toServiceError(error, 'commercialRecordService.createRecord');
    }

    return data;
  },

  async updateRecord(recordId: string, record: CommercialRecordInput, previousRecord: CommercialRecordInput) {
    const payload = buildCommercialRecordPayload(record);
    const previousPayload = buildCommercialRecordPayload(previousRecord);
    const normalizedName = payload.name;
    const normalizedPrevious = previousPayload.name;

    const { error: updateRecordError } = await supabase
      .from('commercial_records')
      .update(payload)
      .eq('id', recordId);

    if (updateRecordError) throwRecordUpdateError(updateRecordError);

    if (normalizedPrevious && normalizedPrevious !== normalizedName) {
      const { error: syncEmployeesError } = await supabase
        .from('employees')
        .update({ commercial_record: normalizedName })
        .eq('commercial_record', normalizedPrevious);

      if (syncEmployeesError) {
        const { error: rollbackError } = await supabase
          .from('commercial_records')
          .update(previousPayload)
          .eq('id', recordId);
        if (rollbackError) {
          logError('[commercialRecordService] failed to roll back commercial_records update', rollbackError, { meta: { recordId } });
        }
        throw toServiceError(syncEmployeesError, 'commercialRecordService.updateRecord.syncEmployees');
      }
    }
  },

  async deleteRecord(recordId: string) {
    const { error } = await supabase
      .from('commercial_records')
      .delete()
      .eq('id', recordId);

    if (error) {
      if (isMissingCommercialRecordsTable(error)) {
        throw new ServiceError(COMMERCIAL_RECORDS_MIGRATION_REQUIRED_MESSAGE, error);
      }
      throw toServiceError(error, 'commercialRecordService.deleteRecord');
    }
  },
};

