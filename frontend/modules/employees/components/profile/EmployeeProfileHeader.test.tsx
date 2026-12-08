import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { EmployeeProfileHeader } from './EmployeeProfileHeader';
import type { Employee } from './employeeProfile.types';

const employee: Employee = {
  id: 'employee-1',
  name: 'صلاح مصطفى',
  phone: '0597194940',
  national_id: '1234532456543',
  status: 'active',
  salary_type: 'shift',
  base_salary: 3000,
};

function renderHeader(overrides: Partial<Parameters<typeof EmployeeProfileHeader>[0]> = {}) {
  const props = {
    employee,
    photoUrl: null,
    apps: [{ id: 'ea-1', app_id: 'app-1', status: 'active', apps: { name: 'هنقرستيشن' } }],
    onBack: vi.fn(),
    onEdit: vi.fn(),
    onPrintStatement: vi.fn(),
    ...overrides,
  };
  render(<EmployeeProfileHeader {...props} />);
  return props;
}

describe('EmployeeProfileHeader', () => {
  it('titles the page and links back to the employees list through the breadcrumb', () => {
    const props = renderHeader();

    expect(screen.getByRole('heading', { level: 1, name: 'ملف المندوب' })).toBeInTheDocument();
    const breadcrumb = screen.getByRole('navigation', { name: 'مسار الصفحة' });
    fireEvent.click(within(breadcrumb).getByRole('button', { name: 'الموظفون' }));
    expect(props.onBack).toHaveBeenCalledOnce();
    expect(within(breadcrumb).getByText('صلاح مصطفى')).toBeInTheDocument();
  });

  it('shows the identity card with status, app, id and phone', () => {
    renderHeader();

    expect(screen.getByRole('heading', { level: 2, name: 'صلاح مصطفى' })).toBeInTheDocument();
    expect(screen.getByText('نشط')).toBeInTheDocument();
    expect(screen.getByText('هنقرستيشن')).toBeInTheDocument();
    expect(screen.getByText('1234532456543')).toBeInTheDocument();
    expect(screen.getByText('0597194940')).toHaveAttribute('dir', 'ltr');
  });

  it('opens WhatsApp on the normalised number', () => {
    renderHeader();
    expect(screen.getByRole('link', { name: 'واتساب' })).toHaveAttribute('href', 'https://wa.me/966597194940');
  });

  it('offers call and telegram test from the more menu', () => {
    const onTestTelegram = vi.fn();
    renderHeader({ onTestTelegram });

    fireEvent.click(screen.getByRole('button', { name: 'المزيد' }));
    expect(screen.getByRole('menuitem', { name: 'اتصال' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('menuitem', { name: 'اختبار التليجرام' }));
    expect(onTestTelegram).toHaveBeenCalledOnce();
  });

  it('hides WhatsApp and call without a usable phone', () => {
    renderHeader({ employee: { ...employee, phone: null }, onTestTelegram: undefined });

    expect(screen.queryByRole('link', { name: 'واتساب' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'المزيد' })).not.toBeInTheDocument();
  });

  it('prints the account statement and edits only when allowed', () => {
    const props = renderHeader({ onEdit: undefined });

    expect(screen.queryByRole('button', { name: 'تعديل' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'كشف حساب' }));
    expect(props.onPrintStatement).toHaveBeenCalledOnce();
  });
});
