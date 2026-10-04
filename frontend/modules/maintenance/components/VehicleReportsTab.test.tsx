import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MaintenanceLogWithDetails } from '@services/maintenanceService';
import { VehicleReportsTab } from './VehicleReportsTab';

vi.mock('@shared/hooks/useAuthQueryGate', () => ({
  useAuthQueryGate: () => ({ enabled: false, userId: 'report-user' }),
  authQueryUserId: (id: string) => id,
}));

const logs: MaintenanceLogWithDetails[] = [
  {
    id: 'log-1', vehicle_id: 'vehicle-1', maintenance_date: '2026-10-02',
    type: 'غيار زيت', total_cost: 100, status: 'completed', notes: 'ملاحظة كاملة <آمنة>',
    odometer_reading: 12345, employees: { name: 'سائق التقرير' },
    vehicles: { plate_number: 'أ ب 9767', type: 'motorcycle' },
    maintenance_parts: [{ id: 'part-1', part_id: 'oil-1', quantity_used: 2, cost_at_time: 50,
      spare_parts: { name_ar: 'زيت محرك طويل الاسم', unit: 'لتر', invoice_number: 'INV-100' } }],
  },
  {
    id: 'log-2', vehicle_id: 'vehicle-2', maintenance_date: '2026-10-03',
    type: 'فرامل', total_cost: 70, status: 'completed', notes: 'عملية المركبة الثانية',
    vehicles: { plate_number: 'د أ 2495', type: 'car' }, maintenance_parts: [],
  },
];

function renderReport() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(['maintenance_logs', 'report-user'], logs);
  return render(<QueryClientProvider client={client}><VehicleReportsTab /></QueryClientProvider>);
}

describe('VehicleReportsTab printing', () => {
  beforeEach(() => { localStorage.clear(); vi.useFakeTimers(); });
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    document.querySelectorAll('iframe').forEach((frame) => frame.remove());
  });

  it('offers printing directly and includes every filtered vehicle and its detailed maintenance data', () => {
    renderReport();
    fireEvent.click(screen.getByRole('button', { name: 'طباعة التقارير' }));
    const printDocument = document.querySelector('iframe')?.contentDocument;
    expect(printDocument?.body).toHaveTextContent('أ ب 9767');
    expect(printDocument?.body).toHaveTextContent('د أ 2495');
    expect(printDocument?.body).toHaveTextContent('INV-100');
    expect(printDocument?.body).toHaveTextContent('سائق التقرير');
    expect(printDocument?.body).toHaveTextContent('12,345');
    expect(printDocument?.body).toHaveTextContent('زيت محرك طويل الاسم');
    expect(printDocument?.body).toHaveTextContent('ملاحظة كاملة <آمنة>');
  });

  it('prints only the vehicles matching the search and disables printing when there are no matches', () => {
    renderReport();
    const search = screen.getByPlaceholderText('بحث برقم اللوحة...');
    fireEvent.change(search, { target: { value: '9767' } });
    fireEvent.click(screen.getByRole('button', { name: 'طباعة التقارير' }));
    const printDocument = document.querySelector('iframe')?.contentDocument;
    expect(printDocument?.body).toHaveTextContent('أ ب 9767');
    expect(printDocument?.body).not.toHaveTextContent('د أ 2495');
    fireEvent.change(search, { target: { value: 'missing-plate' } });
    expect(screen.getByRole('button', { name: 'طباعة التقارير' })).toBeDisabled();
  });
});
