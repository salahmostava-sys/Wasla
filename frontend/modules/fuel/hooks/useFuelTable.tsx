import { useRef, useState } from 'react';
import { downloadJsonWorkbook } from '@shared/lib/xlsx';
import type { DailyRow, MonthlyRow } from '@modules/fuel/types/fuel.types';
import { DAY_NAMES } from '@modules/fuel/types/fuel.types';

interface UseFuelTableProps {
  view?: 'monthly' | 'daily' | 'spreadsheet';
  filteredMonthly: MonthlyRow[];
  filteredDaily: DailyRow[];
  selectedMonth: string | number;
  selectedYear: string | number;
}

export function useFuelTable({
  filteredMonthly,
  filteredDaily,
  selectedMonth,
  selectedYear,
}: UseFuelTableProps) {
  const tableRef = useRef<HTMLTableElement>(null);
  const [fastDailyPage, setFastDailyPage] = useState(1);
  const [fastDailyPageSize] = useState(25);
  const [fastDailyFilters, setFastDailyFilters] = useState<{ search?: string }>({});

  const handleExportMonthly = async () => {
    const data = filteredMonthly.map(r => ({
      'الاسم': r.employee_name,
      'أيام مسجلة': r.daily_count,
      'الكيلومترات': r.km_total,
      'تكلفة البنزين (ر.س)': r.fuel_cost,
      'تكلفة/كم (ر.س)': r.km_total > 0 ? (r.fuel_cost / r.km_total).toFixed(3) : '',
      'عدد الطلبات': r.orders_count,
    }));
    await downloadJsonWorkbook(data, { sheetName: 'ملخص شهري', fileName: `ملخص_الاستهلاك_${selectedMonth}_${selectedYear}.xlsx` });
  };

  const handleExportDaily = async () => {
    const data = filteredDaily.map(r => ({
      'التاريخ': r.date,
      'اليوم': DAY_NAMES[new Date(r.date + 'T12:00:00').getDay()],
      'الاسم': r.employee?.name ?? '',
      'الكيلومترات': r.km_total,
      'تكلفة البنزين (ر.س)': r.fuel_cost,
      'ملاحظات': r.notes ?? '',
    }));
    await downloadJsonWorkbook(data, { sheetName: 'إدخالات يومية', fileName: `إدخالات_يومية_${selectedMonth}_${selectedYear}.xlsx` });
  };

  return {
    tableRef,
    handleExportMonthly,
    handleExportDaily,
    fastDailyPage,
    setFastDailyPage,
    fastDailyPageSize,
    fastDailyFilters,
    setFastDailyFilters,
  };
}
