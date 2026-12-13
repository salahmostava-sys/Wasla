import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Employee } from '@modules/employees/types/employee.types';
import { EmployeeStatusOverview } from './EmployeeStatusOverview';

const rider = (id: string, status: string, residency_expiry: string | null = null) =>
  ({ id, name: id, status, residency_expiry }) as unknown as Employee;

const employees = [
  rider('a', 'active', '2026-06-25'),
  rider('b', 'active', '2026-06-10'),
  rider('c', 'active', '2027-01-01'),
  rider('d', 'inactive'),
  rider('e', 'ended'),
];
/** The default table hides departed employees; their chips count the full list. */
const defaultRows = employees.filter((employee) => employee.status === 'active');

describe('EmployeeStatusOverview', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-06-15T10:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows four tinted tiles: active, suspended, residency expiring in 30 days, residency expired', () => {
    const { container } = render(<EmployeeStatusOverview employees={defaultRows} allEmployees={employees} statusFilter="all" onStatusChange={vi.fn()} />);
    const tiles = [...container.querySelectorAll('[data-summary-tone]')];
    expect(tiles.map((tile) => tile.getAttribute('data-summary-tone'))).toEqual(['success', 'neutral', 'warning', 'destructive']);
    expect(tiles.map((tile) => tile.querySelector('.kpi-value')?.textContent)).toEqual(['3', '1', '1', '1']);
  });

  it('filters by status with counted chips', () => {
    const onStatusChange = vi.fn();
    render(<EmployeeStatusOverview employees={defaultRows} allEmployees={employees} statusFilter="active" onStatusChange={onStatusChange} />);
    const group = screen.getByRole('group', { name: 'تصفية حسب الحالة' });
    const chips = within(group).getAllByRole('button');
    expect(chips.map((chip) => chip.textContent)).toEqual(['الظاهرين هذا الشهر3', 'نشط3', 'موقوف1', 'منتهي1']);
    expect(within(group).getByRole('button', { name: /نشط/ })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(within(group).getByRole('button', { name: /منتهي/ }));
    expect(onStatusChange).toHaveBeenCalledWith('ended');
  });
});
