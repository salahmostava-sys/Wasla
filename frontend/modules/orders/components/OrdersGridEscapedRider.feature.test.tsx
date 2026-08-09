/**
 * FEATURE — "a rider who escaped mid-month still has a row in the orders grid".
 *
 * Runs the real roster through the real visibility filter and renders the real
 * grid, so this covers the path a user actually sees: employees come back from
 * the service, get filtered for the displayed month, and become rows.
 *
 * The regression this guards: marking هروب on the employees page removed the
 * rider from the whole month on the orders page, hiding the orders they had
 * already recorded before they left.
 */
import { render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { OrdersGridTable } from './OrdersGridTable';
import { filterEmployeesForOrdersMonth } from '@shared/lib/employeeVisibility';
import type { Employee } from '@modules/orders/types';

vi.mock('@shared/hooks/useAppColors', () => ({
  getAppColor: () => ({ bg: '#11111122', text: '#111111', cellBg: '#ffffff', val: '#111111' }),
}));

const ROSTER: Employee[] = [
  { id: 'active-rider', name: 'مندوب نشط', status: 'active', sponsorship_status: 'active' },
  {
    id: 'escaped-rider',
    name: 'مندوب هارب',
    status: 'ended',
    sponsorship_status: 'absconded',
    probation_end_date: '2026-05-14',
  },
  {
    id: 'escaped-last-month',
    name: 'هارب الشهر الماضي',
    status: 'ended',
    sponsorship_status: 'absconded',
    probation_end_date: '2026-04-02',
  },
];

/** Orders recorded in the displayed month, per rider. */
const ORDERS_IN_MONTH: Record<string, number> = {
  'active-rider': 100,
  'escaped-rider': 376,
};

const renderGridForMonth = (roster: Employee[], ridersWithOrders: ReadonlySet<string>) => {
  const filteredEmployees = filterEmployeesForOrdersMonth(roster, ridersWithOrders);

  render(
    <OrdersGridTable
      loading={false}
      tableRef={createRef<HTMLTableElement>()}
      seqColMin={36}
      repColMin={132}
      days={2}
      year={2026}
      month={5}
      today={-1}
      filteredEmployees={filteredEmployees}
      visibleApps={[{ id: 'app-keeta', name: 'Keeta' }]}
      appColorsList={[]}
      expandedEmp={new Set<string>()}
      cellPopover={null}
      canEditMonth
      dayArr={[1, 2]}
      getVal={vi.fn(() => 0)}
      getActiveApps={vi.fn(() => [{ id: 'app-keeta', name: 'Keeta' }])}
      empDayTotal={vi.fn(() => 0)}
      empMonthTotal={vi.fn((id: string) => ORDERS_IN_MONTH[id] ?? 0)}
      empAppMonthTotal={vi.fn(() => 0)}
      shortName={(name: string) => name}
      toggleExpand={vi.fn()}
      handleCellClick={vi.fn()}
    />,
  );

  return filteredEmployees;
};

describe('FEATURE: orders grid after a mid-month escape', () => {
  it('keeps the escaped rider row for the month they worked in', () => {
    renderGridForMonth(ROSTER, new Set(Object.keys(ORDERS_IN_MONTH)));

    expect(screen.getByText('مندوب هارب')).toBeInTheDocument();
  });

  it('keeps the orders they recorded before leaving visible on that row', () => {
    renderGridForMonth(ROSTER, new Set(Object.keys(ORDERS_IN_MONTH)));

    expect(screen.getByText('376')).toBeInTheDocument();
  });

  it('still shows active riders alongside them', () => {
    renderGridForMonth(ROSTER, new Set(Object.keys(ORDERS_IN_MONTH)));

    expect(screen.getByText('مندوب نشط')).toBeInTheDocument();
  });

  it('leaves out a rider who escaped in an earlier month with no orders here', () => {
    renderGridForMonth(ROSTER, new Set(Object.keys(ORDERS_IN_MONTH)));

    expect(screen.queryByText('هارب الشهر الماضي')).not.toBeInTheDocument();
  });

  it('drops the escaped rider entirely once the month holds no orders for them', () => {
    renderGridForMonth(ROSTER, new Set(['active-rider']));

    expect(screen.queryByText('مندوب هارب')).not.toBeInTheDocument();
    expect(screen.getByText('مندوب نشط')).toBeInTheDocument();
  });

  it('falls back to the empty state when nobody qualifies for the month', () => {
    renderGridForMonth(
      ROSTER.filter((e) => e.sponsorship_status === 'absconded'),
      new Set(),
    );

    expect(screen.getByText('لا يوجد مناديب')).toBeInTheDocument();
  });
});
