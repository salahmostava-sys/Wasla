import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import i18n from '@app/i18n';
import { EmployeeProfileOverview } from './EmployeeProfileOverview';
import type { DailyOrder, Employee, ProfileActivity, ProfileVehicleAssignment, SalaryRecord } from './employeeProfile.types';

const employee: Employee = {
  id: 'employee-1',
  name: 'أحمد محمد',
  phone: '0500000000',
  national_id: '1234567890',
  nationality: 'مصري',
  residency_expiry: '2030-01-01',
  health_insurance_expiry: null,
  license_expiry: '2030-03-01',
  license_status: 'has_license',
  status: 'active',
  salary_type: 'shift',
  base_salary: 3000,
};

const order = (id: string, date: string, count: number): DailyOrder => ({ id, date, orders_count: count, app_id: 'app-1', apps: { name: 'هنقرستيشن' } });
const orders = [order('a', '2026-12-02', 10), order('b', '2026-12-03', 20), order('c', '2026-11-20', 15)];

const assignment = (id: string, plate: string, open: boolean): ProfileVehicleAssignment => ({
  id,
  start_date: '2026-01-01',
  end_date: open ? null : '2026-06-01',
  returned_at: null,
  vehicles: { plate_number: plate, brand: 'هوندا' },
});

function renderOverview(overrides: Partial<{ vehicleAssignments: ProfileVehicleAssignment[]; activity: ProfileActivity[]; onOpenTab: (tab: string) => void }> = {}) {
  return render(
    <EmployeeProfileOverview
      employee={employee}
      advances={[]}
      salaries={[]}
      employeeApps={[]}
      dailyOrders={orders}
      loading={false}
      vehicleAssignments={overrides.vehicleAssignments ?? []}
      activity={overrides.activity ?? []}
      activityLoading={false}
      onOpenTab={overrides.onOpenTab ?? (() => {})}
    />,
  );
}

afterEach(async () => {
  await i18n.changeLanguage('ar');
});

describe('rider profile overview grid', () => {
  it('lays out the five cards', () => {
    renderOverview();
    for (const name of ['أداء الشهر', 'حالة الوثائق', 'مستحقات الشهر', 'المركبة والعهدة', 'آخر النشاط']) {
      expect(screen.getByRole('region', { name })).toBeInTheDocument();
    }
  });

  it('compares the latest month of orders with the one before it', () => {
    renderOverview();
    const card = screen.getByRole('region', { name: 'أداء الشهر' });
    expect(within(card).getByText('30')).toHaveClass('kpi-value');
    expect(within(card).getByText('15')).toBeInTheDocument();
    expect(within(card).getByText('الشهر السابق')).toBeInTheDocument();
  });

  it('breaks the month down by app when the rider works more than one', () => {
    const second: DailyOrder = { id: 'd', date: '2026-12-04', orders_count: 5, app_id: 'app-2', apps: { name: 'جاهز' } };
    render(
      <EmployeeProfileOverview employee={employee} advances={[]} salaries={[]} employeeApps={[]} dailyOrders={[...orders, second]} loading={false}
        vehicleAssignments={[]} activity={[]} activityLoading={false} onOpenTab={() => {}} />,
    );
    const card = screen.getByRole('region', { name: 'أداء الشهر' });
    expect(within(card).getByText('هنقرستيشن')).toBeInTheDocument();
    expect(within(card).getByText('جاهز')).toBeInTheDocument();
  });

  it('shows a placeholder, not "no orders", while orders are loading', () => {
    render(
      <EmployeeProfileOverview employee={employee} advances={[]} salaries={[]} employeeApps={[]} dailyOrders={[]} loading
        vehicleAssignments={[]} activity={[]} activityLoading={false} onOpenTab={() => {}} />,
    );
    const card = screen.getByRole('region', { name: 'أداء الشهر' });
    expect(within(card).queryByText('لا توجد طلبات مسجلة')).not.toBeInTheDocument();
    expect(within(card).getByText('…')).toBeInTheDocument();
  });

  it('lists the three documents with a status each', () => {
    renderOverview();
    const card = screen.getByRole('region', { name: 'حالة الوثائق' });
    for (const label of ['الإقامة', 'التأمين الصحي', 'رخصة القيادة']) {
      expect(within(card).getByText(label)).toBeInTheDocument();
    }
    expect(within(card).getAllByText('ساري')).toHaveLength(2);
    expect(within(card).getByText('بدون تحديد')).toBeInTheDocument();
  });

  it('shows the open vehicle assignment only', () => {
    renderOverview({ vehicleAssignments: [assignment('old', 'أ ب 1', false), assignment('now', 'ر س 2', true)] });
    const card = screen.getByRole('region', { name: 'المركبة والعهدة' });
    expect(within(card).getByText('ر س 2 · هوندا')).toBeInTheDocument();
    expect(within(card).queryByText(/أ ب 1/)).not.toBeInTheDocument();
  });

  it('says so when no vehicle is assigned', () => {
    renderOverview({ vehicleAssignments: [assignment('old', 'أ ب 1', false)] });
    const card = screen.getByRole('region', { name: 'المركبة والعهدة' });
    expect(within(card).getByText('لا توجد مركبة مسلّمة لهذا المندوب')).toBeInTheDocument();
  });

  it('lists recent activity, or says there is none', () => {
    const { unmount } = renderOverview();
    expect(within(screen.getByRole('region', { name: 'آخر النشاط' })).getByText('لا يوجد نشاط مسجل')).toBeInTheDocument();
    unmount();
    renderOverview({ activity: [{ id: 'log-1', action: 'UPDATE', created_at: '2026-12-05T10:00:00Z', user_id: null }] });
    const card = screen.getByRole('region', { name: 'آخر النشاط' });
    expect(within(card).getByText('تعديل البيانات')).toBeInTheDocument();
    expect(within(card).getByText('2026-12-05')).toBeInTheDocument();
  });

  it('names app-logged actions the way the activity log does, never as a raw key', () => {
    renderOverview({ activity: [{ id: 'log-2', action: 'employees.update', created_at: '2026-11-18T10:00:00Z', user_id: null }] });
    const card = screen.getByRole('region', { name: 'آخر النشاط' });
    expect(within(card).getByText('تعديل موظف')).toBeInTheDocument();
    expect(within(card).queryByText('employees.update')).not.toBeInTheDocument();
  });

  it('writes amounts with the currency of the interface language', async () => {
    await i18n.changeLanguage('en');
    const salary = { id: 'salary-1', month_year: '2026-08', net_salary: 3328 } as SalaryRecord;
    render(
      <EmployeeProfileOverview employee={employee} advances={[]} salaries={[salary]} employeeApps={[]} dailyOrders={orders} loading={false}
        vehicleAssignments={[]} activity={[]} activityLoading={false} onOpenTab={() => {}} />,
    );
    const card = screen.getByRole('region', { name: 'Month dues' });
    expect(within(card).getByText('3,328.00 SAR')).toBeInTheDocument();
    expect(within(card).queryByText(/ر\.س/)).not.toBeInTheDocument();
  });

  it('opens the matching tab from a card header', () => {
    const onOpenTab = vi.fn();
    renderOverview({ onOpenTab });
    fireEvent.click(within(screen.getByRole('region', { name: 'أداء الشهر' })).getByRole('button', { name: 'عرض الكل' }));
    fireEvent.click(within(screen.getByRole('region', { name: 'مستحقات الشهر' })).getByRole('button', { name: 'عرض الكل' }));
    expect(onOpenTab.mock.calls).toEqual([['performance'], ['dues']]);
  });
});
