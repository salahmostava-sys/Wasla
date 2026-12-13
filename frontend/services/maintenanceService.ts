import { supabase } from '@services/supabase/client';
import { handleSupabaseError, ServiceError, toServiceError } from '@services/serviceError';
import { isMissingRpcError } from '@services/missingRpc';
import { logError } from '@shared/lib/logger';
import { todayISO } from '@shared/lib/formatters';
import { fetchAllPages } from '@shared/lib/supabaseUtils';

export interface SparePart {
  id: string;
  name_ar: string;
  part_number?: string | null;
  stock_quantity: number;
  min_stock_alert: number;
  unit: string;
  unit_cost: number;
  supplier?: string | null;
  notes?: string | null;
  invoice_number?: string | null;
  invoice_date?: string | null;
  invoice_attachment_url?: string | null;
  invoice_id?: string | null;
  created_at?: string;
}

export interface MaintenanceInvoice {
  id: string;
  invoice_number: string;
  invoice_date: string;
  supplier: string;
  attachment_url: string;
  created_at?: string;
  maintenance_invoice_items?: MaintenanceInvoiceItem[];
}

export interface MaintenanceInvoiceItem {
  id: string;
  item_name: string;
  quantity: number;
  unit_cost: number;
}

export interface MaintenanceInvoiceItemInput {
  name_ar: string;
  quantity: number;
  unit_cost: number;
}

export interface CreateMaintenanceInvoiceInput {
  invoice_number: string;
  invoice_date: string;
  supplier: string;
  attachment_url: string;
  items: MaintenanceInvoiceItemInput[];
}

export interface CreateSparePartInput {
  name_ar: string;
  part_number?: string | null;
  stock_quantity?: number;
  min_stock_alert?: number;
  unit?: string;
  unit_cost?: number;
  supplier?: string | null;
  notes?: string | null;
  invoice_number?: string | null;
  invoice_date?: string | null;
  invoice_attachment_url?: string | null;
}

export interface MaintenancePartInput {
  part_id: string;
  quantity_used: number;
  cost_at_time: number;
}

export interface CreateMaintenanceLogInput {
  vehicle_id: string;
  maintenance_date: string;
  type: string;
  odometer_reading?: number | null;
  notes?: string | null;
  total_cost?: number;
}

export interface MaintenanceLogWithDetails {
  id: string;
  vehicle_id: string;
  employee_id?: string | null;
  maintenance_date: string;
  type: string;
  odometer_reading?: number | null;
  total_cost: number;
  status: string;
  notes?: string | null;
  vehicles: { plate_number: string; type: string };
  employees?: { name: string } | null;
  maintenance_parts: {
    id: string;
    part_id: string;
    quantity_used: number;
    cost_at_time: number;
    spare_parts: { name_ar: string; unit: string; invoice_number?: string | null; invoice_date?: string | null };
  }[];
}

const logSelect = `
  id,
  vehicle_id,
  employee_id,
  maintenance_date,
  type,
  odometer_reading,
  total_cost,
  status,
  notes,
  vehicles(plate_number, type),
  employees(name),
  maintenance_parts(
    id,
    part_id,
    quantity_used,
    cost_at_time,
    spare_parts(name_ar, unit, invoice_number, invoice_date)
  )
`;

function mapLog(row: unknown): MaintenanceLogWithDetails {
  const r = row as MaintenanceLogWithDetails;
  return {
    ...r,
    maintenance_parts: r.maintenance_parts ?? [],
  };
}

function isMissingFleetMaintenanceSchemaError(error: unknown): boolean {
  let msg = '';
  if (error && typeof error === 'object' && 'message' in error) {
    const messageValue = (error as { message?: unknown }).message;
    if (typeof messageValue === 'string') {
      msg = messageValue;
    } else if (messageValue !== null && messageValue !== undefined) {
      try {
        msg = JSON.stringify(messageValue);
      } catch {
        msg = '';
      }
    }
  }
  return (
    msg.includes("Could not find the table 'public.spare_parts'") ||
    msg.includes("Could not find the table 'public.maintenance_parts'") ||
    msg.includes("Could not find the table 'public.maintenance_logs'") ||
    msg.includes("Could not find the table 'public.maintenance_invoice_items'")
  );
}

function throwMaintenanceSchemaError(error: unknown, context: string): never {
  if (isMissingFleetMaintenanceSchemaError(error)) {
    throw toServiceError(
      new Error(
        'جداول الصيانة غير مفعّلة في قاعدة البيانات الحالية. يلزم تطبيق ترحيلات الصيانة (spare_parts / maintenance_logs / maintenance_parts) ثم إعادة المحاولة.'
      ),
      context
    );
  }
  handleSupabaseError(error, context);
}

export async function getSpareparts(): Promise<SparePart[]> {
  const { data, error } = await supabase
    .from('spare_parts')
    .select('id, name_ar, part_number, stock_quantity, min_stock_alert, unit, unit_cost, supplier, notes, invoice_number, invoice_date, invoice_attachment_url, invoice_id, created_at, maintenance_invoices(id, invoice_number, invoice_date, supplier, attachment_url)')
    .order('name_ar');
  if (error) throwMaintenanceSchemaError(error, 'maintenanceService.getSpareparts');
  return (data ?? []).map((row) => {
    const part = row as unknown as SparePart & { maintenance_invoices?: MaintenanceInvoice | null };
    const invoice = part.maintenance_invoices;
    return {
      ...part,
      invoice_id: invoice?.id ?? part.invoice_id ?? null,
      invoice_number: invoice?.invoice_number ?? part.invoice_number ?? null,
      invoice_date: invoice?.invoice_date ?? part.invoice_date ?? null,
      supplier: invoice?.supplier ?? part.supplier ?? null,
      invoice_attachment_url: invoice?.attachment_url ?? part.invoice_attachment_url ?? null,
    };
  });
}

export async function getMaintenanceInvoices(): Promise<MaintenanceInvoice[]> {
  try {
    // Paged past PostgREST's 1000-row cap; `id` is the unique tiebreak that
    // keeps offset paging deterministic.
    const rows = await fetchAllPages<unknown>(async (offset, limit) => await supabase
      .from('maintenance_invoices')
      .select('id, invoice_number, invoice_date, supplier, attachment_url, created_at, maintenance_invoice_items(id, item_name, quantity, unit_cost)')
      .order('invoice_date', { ascending: false })
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(offset, offset + limit - 1));
    return rows as MaintenanceInvoice[];
  } catch (error) {
    throwMaintenanceSchemaError(error, 'maintenanceService.getMaintenanceInvoices');
  }
}

export async function createMaintenanceInvoiceWithItems(
  data: CreateMaintenanceInvoiceInput,
): Promise<MaintenanceInvoice> {
  const { data: row, error } = await supabase.rpc('create_maintenance_invoice_with_items', {
    p_invoice_number: data.invoice_number.trim(),
    p_invoice_date: data.invoice_date,
    p_supplier: data.supplier.trim(),
    p_attachment_url: data.attachment_url,
    p_items: data.items.map((item) => ({
      name_ar: item.name_ar.trim(),
      quantity: item.quantity,
      unit_cost: item.unit_cost,
    })),
  });
  if (error) throwMaintenanceSchemaError(error, 'maintenanceService.createMaintenanceInvoiceWithItems');
  const invoice = Array.isArray(row) ? row[0] : null;
  if (!invoice) {
    throw new Error('لم يتم إنشاء الفاتورة.');
  }
  return invoice;
}

/**
 * SQLSTATE raised by delete_maintenance_invoice when the invoice's parts have already
 * been consumed in maintenance history. Surfaced as a code rather than by matching the
 * message so the UI can pick its own localized wording.
 */
const INVOICE_DELETE_BLOCKED_SQLSTATE = 'WS002';

function readErrorCode(error: unknown): string | null {
  if (!error || typeof error !== 'object') return null;
  const code = (error as { code?: unknown }).code;
  return typeof code === 'string' ? code : null;
}

/** True when a delete was refused because the invoice's parts are in maintenance history. */
export function isInvoiceConsumedByMaintenance(error: unknown): boolean {
  if (readErrorCode(error) === INVOICE_DELETE_BLOCKED_SQLSTATE) return true;
  // toServiceError keeps the original Supabase error on `cause`, which is where the
  // SQLSTATE survives once the service layer has wrapped the failure.
  const cause = error instanceof ServiceError ? error.cause : null;
  return readErrorCode(cause) === INVOICE_DELETE_BLOCKED_SQLSTATE;
}

/**
 * Deletes an invoice, the spare parts it created, and (by FK cascade) its item
 * snapshots — all in one database transaction. Returns the attachment path so the
 * caller can clean storage *after* the delete has committed.
 *
 * Throws when the invoice's parts are already referenced by maintenance history;
 * `isInvoiceConsumedByMaintenance` identifies that case.
 */
export async function deleteMaintenanceInvoice(invoiceId: string): Promise<string | null> {
  const { data, error } = await supabase.rpc('delete_maintenance_invoice', {
    p_invoice_id: invoiceId,
  });
  if (error) handleSupabaseError(error, 'maintenanceService.deleteMaintenanceInvoice');

  const row = Array.isArray(data) ? data[0] : data;
  const attachmentUrl = (row as { attachment_url?: string | null } | null)?.attachment_url;
  return attachmentUrl ?? null;
}

export async function createSparePart(data: CreateSparePartInput): Promise<SparePart> {
  const { data: row, error } = await supabase
    .from('spare_parts')
    .insert({
      name_ar: data.name_ar,
      part_number: data.part_number ?? null,
      stock_quantity: data.stock_quantity ?? 0,
      min_stock_alert: data.min_stock_alert ?? 5,
      unit: data.unit ?? 'قطعة',
      unit_cost: data.unit_cost ?? 0,
      supplier: data.supplier ?? null,
      notes: data.notes ?? null,
      invoice_number: data.invoice_number ?? null,
      invoice_date: data.invoice_date ?? null,
      invoice_attachment_url: data.invoice_attachment_url ?? null,
    })
    .select()
    .single();
  if (error) throwMaintenanceSchemaError(error, 'maintenanceService.createSparePart');
  return row as SparePart;
}

export async function updateSparePart(id: string, data: Partial<SparePart>): Promise<SparePart> {
  const rest = { ...(data as Partial<SparePart> & { id?: string }) };
  delete rest.id;
  const { data: row, error } = await supabase
    .from('spare_parts')
    .update(rest as never)
    .eq('id', id)
    .select()
    .single();
  if (error) throwMaintenanceSchemaError(error, 'maintenanceService.updateSparePart');
  return row as SparePart;
}

export async function deleteSparePart(id: string): Promise<void> {
  const { count, error: cErr } = await supabase
    .from('maintenance_parts')
    .select('*', { count: 'exact', head: true })
    .eq('part_id', id);
  if (cErr) throwMaintenanceSchemaError(cErr, 'maintenanceService.deleteSparePart.count');
  if ((count ?? 0) > 0) {
    throw new Error('لا يمكن حذف القطعة لأنها مستخدمة في سجلات صيانة.');
  }
  const { error } = await supabase.from('spare_parts').delete().eq('id', id);
  if (error) throwMaintenanceSchemaError(error, 'maintenanceService.deleteSparePart');
}

export async function getMaintenanceLogs(): Promise<MaintenanceLogWithDetails[]> {
  try {
    // Paged past PostgREST's 1000-row cap; `id` is the unique tiebreak that
    // keeps offset paging deterministic.
    const rows = await fetchAllPages<unknown>(async (offset, limit) => await supabase
      .from('maintenance_logs')
      .select(logSelect)
      .order('maintenance_date', { ascending: false })
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(offset, offset + limit - 1));
    return rows.map(mapLog);
  } catch (error) {
    throwMaintenanceSchemaError(error, 'maintenanceService.getMaintenanceLogs');
  }
}

async function getMaintenanceLogById(id: string): Promise<MaintenanceLogWithDetails> {
  const { data, error } = await supabase
    .from('maintenance_logs')
    .select(logSelect)
    .eq('id', id)
    .single();
  if (error) throwMaintenanceSchemaError(error, 'maintenanceService.getMaintenanceLogById');
  return mapLog(data);
}

async function upsertMaintenanceParts(logId: string, parts: MaintenancePartInput[]) {
  if (parts.length === 0) return;
  const merged = new Map<string, { maintenance_log_id: string; part_id: string; quantity_used: number; cost_at_time: number }>();
  for (const p of parts) {
    const existing = merged.get(p.part_id);
    if (existing) {
      existing.quantity_used += p.quantity_used;
    } else {
      merged.set(p.part_id, {
        maintenance_log_id: logId,
        part_id: p.part_id,
        quantity_used: p.quantity_used,
        cost_at_time: p.cost_at_time,
      });
    }
  }
  const rows = [...merged.values()];
  const { error: pErr } = await supabase.from('maintenance_parts').insert(rows);
  if (pErr) throwMaintenanceSchemaError(pErr, 'maintenanceService.upsertMaintenanceParts');
}

export async function createMaintenanceLog(
  data: CreateMaintenanceLogInput,
  parts: MaintenancePartInput[]
): Promise<MaintenanceLogWithDetails> {
  const totalCost = parts.reduce((sum, p) => sum + p.quantity_used * p.cost_at_time, 0);
  const logPayload = {
    vehicle_id: data.vehicle_id,
    maintenance_date: data.maintenance_date ?? todayISO(),
    type: data.type,
    notes: data.notes ?? null,
    total_cost: data.total_cost ?? totalCost,
    odometer_reading: data.odometer_reading ?? null,
  };

  const rpcRes = (await supabase.rpc('save_maintenance_log_with_parts' as never, {
    p_log_id: null,
    p_log: logPayload,
    p_replace_parts: true,
    p_parts: parts,
  } as never)) as { data: unknown; error: unknown };

  if (!rpcRes.error && typeof rpcRes.data === 'string') {
    return getMaintenanceLogById(rpcRes.data);
  }
  if (rpcRes.error && !isMissingRpcError(rpcRes.error)) {
    throwMaintenanceSchemaError(rpcRes.error, 'maintenanceService.createMaintenanceLog.rpc');
  }

  // Fallback while migration 20261213180000 is not yet applied.
  const { data: userData, error: userErr } = await supabase.auth.getUser();
  if (userErr) logError('[maintenanceService] auth.getUser failed', userErr, { level: 'warn' });
  const uid = userData.user?.id ?? null;

  const { data: inserted, error } = await supabase
    .from('maintenance_logs')
    .insert({
      ...logPayload,
      created_by: uid,
    })
    .select('id')
    .single();

  if (error) throwMaintenanceSchemaError(error, 'maintenanceService.createMaintenanceLog.insert');
  const logId = inserted.id;

  await upsertMaintenanceParts(logId, parts);

  return getMaintenanceLogById(logId);
}

const MAINTENANCE_LOG_PATCH_KEYS: ReadonlyArray<keyof CreateMaintenanceLogInput> = [
  'vehicle_id',
  'maintenance_date',
  'type',
  'notes',
  'total_cost',
  'odometer_reading',
];

function buildMaintenanceLogPatch(data: Partial<CreateMaintenanceLogInput>): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  for (const key of MAINTENANCE_LOG_PATCH_KEYS) {
    if (key in data) patch[key] = data[key];
  }
  return patch;
}

export async function updateMaintenanceLog(
  id: string,
  data: Partial<CreateMaintenanceLogInput>,
  parts?: MaintenancePartInput[]
): Promise<MaintenanceLogWithDetails> {
  const logPatch = buildMaintenanceLogPatch(data);

  const rpcRes = (await supabase.rpc('save_maintenance_log_with_parts' as never, {
    p_log_id: id,
    p_log: logPatch,
    p_replace_parts: parts !== undefined,
    p_parts: parts ?? [],
  } as never)) as { data: unknown; error: unknown };

  if (!rpcRes.error && typeof rpcRes.data === 'string') {
    return getMaintenanceLogById(rpcRes.data);
  }
  if (rpcRes.error && !isMissingRpcError(rpcRes.error)) {
    throwMaintenanceSchemaError(rpcRes.error, 'maintenanceService.updateMaintenanceLog.rpc');
  }

  // Fallback while migration 20261213180000 is not yet applied.
  if (Object.keys(data).length > 0) {
    const { error: logErr } = await supabase
      .from('maintenance_logs')
      .update({
        vehicle_id: data.vehicle_id,
        maintenance_date: data.maintenance_date,
        type: data.type,
        notes: data.notes,
        total_cost: data.total_cost,
        odometer_reading: data.odometer_reading,
      })
      .eq('id', id);
    if (logErr) throwMaintenanceSchemaError(logErr, 'maintenanceService.updateMaintenanceLog');
  }

  if (parts !== undefined) {
    const { error: delErr } = await supabase.from('maintenance_parts').delete().eq('maintenance_log_id', id);
    if (delErr) throwMaintenanceSchemaError(delErr, 'maintenanceService.updateMaintenanceLog.deleteParts');

    await upsertMaintenanceParts(id, parts);
  }

  return getMaintenanceLogById(id);
}

export async function deleteMaintenanceLog(id: string): Promise<void> {
  const { error } = await supabase.from('maintenance_logs').delete().eq('id', id);
  if (error) throwMaintenanceSchemaError(error, 'maintenanceService.deleteMaintenanceLog');
}

export async function getCurrentDriverNameForVehicle(vehicleId: string): Promise<string | null> {
  const { data, error } = await supabase
    .from('vehicle_assignments')
    .select('employees(name)')
    .eq('vehicle_id', vehicleId)
    .is('returned_at', null)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) handleSupabaseError(error, 'maintenanceService.getCurrentDriverNameForVehicle');
  const name = (data as { employees?: { name?: string } | null } | null)?.employees?.name;
  return name ?? null;
}

export type LowStockSparePartRow = {
  id: string;
  name_ar: string;
  stock_quantity: number;
  min_stock_alert: number;
  unit: string;
};

/** Rows where stock_quantity < min_stock_alert (computed client-side; table is small). */
export async function getLowStockSpareParts(): Promise<LowStockSparePartRow[]> {
  const { data, error } = await supabase
    .from('spare_parts')
    .select('id, name_ar, stock_quantity, min_stock_alert, unit');
  if (error) throwMaintenanceSchemaError(error, 'maintenanceService.getLowStockSpareParts');
  const rows = (data ?? []) as LowStockSparePartRow[];
  return rows.filter((r) => Number(r.stock_quantity) < Number(r.min_stock_alert ?? 0));
}
