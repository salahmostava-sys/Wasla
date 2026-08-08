import { useRef, useState } from 'react';
import { format } from 'date-fns';
import { vehicleService } from '@services/vehicleService';
import { getErrorMessage } from '@services/serviceError';
import { MOTORCYCLE_IO_COLUMNS } from '@shared/constants/excelSchemas';
import { formatStandardDateTime } from '@shared/lib/formatters';
import { logError } from '@shared/lib/logger';
import { printHtmlTable } from '@shared/lib/printTable';
import { toCellText } from '@shared/lib/text';
import { loadXlsx } from '@shared/lib/xlsx';
import { useToast } from '@shared/hooks/use-toast';
import {
  buildMotorcycleImportColumnMap,
  buildMotorcycleRowsFromMatrix,
  collectMotorcycleImportPayloads,
  type MotorcycleImportPayload,
} from '@modules/vehicles/lib/import';
import { statusLabels, typeLabels, type Vehicle } from '@modules/vehicles/types';

export interface MotorcycleFileHint {
  kind: 'ok' | 'err';
  message: string;
}

interface UseMotorcycleFileActionsOptions {
  rows: Vehicle[];
  refetch: () => Promise<unknown>;
}

const templateHeaders = MOTORCYCLE_IO_COLUMNS.map(({ label }) => label);

function exportVehicleCell(
  vehicle: Vehicle,
  key: (typeof MOTORCYCLE_IO_COLUMNS)[number]['key'],
): string | number {
  switch (key) {
    case 'current_rider': return vehicle.current_rider ?? '';
    case 'type': return typeLabels[vehicle.type] ?? vehicle.type;
    case 'status': return statusLabels[vehicle.status] ?? vehicle.status;
    case 'has_fuel_chip': return vehicle.has_fuel_chip ? 'نعم' : 'لا';
    case 'plate_number': return vehicle.plate_number;
    case 'plate_number_en': return vehicle.plate_number_en ?? '';
    case 'brand': return vehicle.brand ?? '';
    case 'model': return vehicle.model ?? '';
    case 'year': return vehicle.year ?? '';
    case 'serial_number': return vehicle.serial_number ?? '';
    case 'chassis_number': return vehicle.chassis_number ?? '';
    case 'notes': return vehicle.notes ?? '';
    case 'insurance_expiry': return vehicle.insurance_expiry ?? '';
    case 'registration_expiry': return vehicle.registration_expiry ?? '';
    case 'authorization_expiry': return vehicle.authorization_expiry ?? '';
    default: return '';
  }
}

export function buildMotorcycleIoRows(rows: Vehicle[]) {
  return rows.map((vehicle) => (
    MOTORCYCLE_IO_COLUMNS.map(({ key }) => exportVehicleCell(vehicle, key))
  ));
}

async function upsertMotorcyclePayloads(payloads: MotorcycleImportPayload[]) {
  const results = await Promise.allSettled(payloads.map((payload) => vehicleService.upsert(payload)));
  return results.reduce(
    (summary, result) => ({
      success: summary.success + Number(result.status === 'fulfilled'),
      failed: summary.failed + Number(result.status === 'rejected'),
    }),
    { success: 0, failed: 0 },
  );
}

export function useMotorcycleFileActions({
  rows,
  refetch,
}: Readonly<UseMotorcycleFileActionsOptions>) {
  const { toast } = useToast();
  const [hint, setHint] = useState<MotorcycleFileHint | null>(null);
  const tableRef = useRef<HTMLTableElement>(null);

  const downloadTemplate = async () => {
    const XLSX = await loadXlsx();
    const worksheet = XLSX.utils.aoa_to_sheet([templateHeaders.slice(), ...buildMotorcycleIoRows(rows)]);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'vehicles');
    XLSX.writeFile(workbook, 'template_vehicles.xlsx');
  };

  const exportExcel = async () => {
    const XLSX = await loadXlsx();
    const worksheet = XLSX.utils.aoa_to_sheet([templateHeaders, ...buildMotorcycleIoRows(rows)]);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'المركبات');
    XLSX.writeFile(workbook, `motorcycles_${format(new Date(), 'yyyy-MM-dd')}.xlsx`);
  };

  const printTable = () => {
    if (!tableRef.current) return;
    printHtmlTable(tableRef.current, {
      title: 'بيانات الدبابات',
      subtitle: `المجموع: ${rows.length} مركبة — ${formatStandardDateTime()}`,
    });
  };

  const importFile = async (file: File) => {
    setHint(null);
    try {
      const XLSX = await loadXlsx();
      const workbook = XLSX.read(new Uint8Array(await file.arrayBuffer()), { type: 'array' });
      const worksheet = workbook.Sheets[workbook.SheetNames[0]];
      const matrix = XLSX.utils.sheet_to_json<unknown[]>(worksheet, { header: 1, defval: '' });
      if (matrix.length < 2) {
        const message = 'الملف لا يحتوي صف عناوين وصف بيانات.';
        toast({ title: 'ملف غير صالح', description: message, variant: 'destructive' });
        setHint({ kind: 'err', message });
        return;
      }
      const headers = (matrix[0] || []).map((cell) => toCellText(cell).trim());
      const columnMap = buildMotorcycleImportColumnMap(headers);
      if ('error' in columnMap) {
        toast({ title: 'تعذّر قراءة الأعمدة', description: columnMap.error, variant: 'destructive' });
        setHint({ kind: 'err', message: columnMap.error });
        return;
      }
      const parsedRows = buildMotorcycleRowsFromMatrix(matrix, columnMap.byKey);
      const { payloads, skippedRows } = collectMotorcycleImportPayloads(parsedRows);
      const imported = await upsertMotorcyclePayloads(payloads);
      const skipped = skippedRows + imported.failed;
      const skippedMessage = skipped > 0 ? ` (تُرك ${skipped} صفاً بلا لوحة صالحة)` : '';
      const message = imported.success > 0
        ? `تم استيراد ${imported.success} مركبة بنجاح${skippedMessage}.`
        : 'لم يُستورد أي صف — تأكد من وجود أرقام لوحات في العمود.';
      toast({
        title: imported.success > 0 ? `تم استيراد ${imported.success} مركبة بنجاح` : 'لم يُستورد شيء',
        description: skipped > 0 || imported.success === 0 ? message : undefined,
      });
      setHint({ kind: imported.success > 0 ? 'ok' : 'err', message });
      void refetch().catch((error: unknown) => {
        logError('[Motorcycles] refresh after import failed', error);
      });
    } catch (error: unknown) {
      logError('[Motorcycles] import failed', error);
      const message = getErrorMessage(error, 'فشل قراءة الملف أو الاتصال بالخادم');
      toast({ title: 'فشل الاستيراد', description: message, variant: 'destructive' });
      setHint({ kind: 'err', message });
    }
  };

  return { hint, tableRef, downloadTemplate, exportExcel, importFile, printTable };
}
