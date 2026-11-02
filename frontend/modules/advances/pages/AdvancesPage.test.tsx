import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { Session } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@app/i18n';
import { AuthProvider } from '@app/providers/AuthContext';
import { authService } from '@services/authService';
import { salaryQueryKeys } from '@modules/salaries/lib/queryKeys';
import type { Advance } from '../types/advance.types';
import Advances from './AdvancesPage';

const mocks = vi.hoisted(() => ({ canEdit: false, canDelete: false, getAll: vi.fn(), getEmployees: vi.fn(), deleteMany: vi.fn() }));
vi.mock('@services/advanceService', () => ({ advanceService: { getAll: mocks.getAll, getEmployees: mocks.getEmployees, deleteMany: mocks.deleteMany } }));
vi.mock('@services/permissionsService', () => ({ permissionsService: { getUserPermissions: vi.fn(() => Promise.resolve({ advances: { can_view: true, can_edit: mocks.canEdit, can_delete: mocks.canDelete } })) } }));
vi.mock('@services/authService', () => ({
  authService: {
    getSession: vi.fn(),
    fetchIsActive: vi.fn().mockResolvedValue(true),
    fetchUserRole: vi.fn().mockResolvedValue('viewer'),
    fetchIsSuperAdmin: vi.fn().mockResolvedValue(false),
    onAuthStateChange: vi.fn(() => ({ unsubscribe: vi.fn() })),
    subscribeToProfileActiveChanges: vi.fn(() => ({})),
    removeRealtimeChannel: vi.fn(),
  },
}));

const session: Session = {
  access_token: 'fixture-access-token', refresh_token: 'fixture-refresh-token', token_type: 'bearer', expires_in: 3600,
  user: { id: 'user-1', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-10-01T00:00:00Z' },
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(<MemoryRouter><QueryClientProvider client={client}><AuthProvider><Advances /></AuthProvider></QueryClientProvider></MemoryRouter>);
  return { ...view, client };
}

describe('advances page language and permissions', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('ar');
    mocks.canEdit = false;
    mocks.canDelete = false;
    vi.mocked(authService.getSession).mockResolvedValue(session);
    mocks.getEmployees.mockResolvedValue([{ id: 'rider-1', name: 'محمد علي', sponsorship_status: 'absconded' }]);
    mocks.getAll.mockResolvedValue([{
      id: 'advance-1', employee_id: 'rider-1', employees: { name: 'محمد علي', national_id: 'DEMO-001' },
      amount: 100, monthly_amount: 100, total_installments: 1, disbursement_date: '2026-10-01',
      first_deduction_month: '2026-10', note: null, created_at: '2026-10-01T00:00:00Z',
      status: 'active', is_written_off: false, advance_installments: [],
    } satisfies Advance]);
  });

  it('keeps the debt warning visible without offering a write-off to a read-only user', async () => {
    renderPage();
    await screen.findByText(/مندوب هارب لديه ديون غير معدومة/);
    expect(screen.queryByRole('button', { name: /إعدام ديون|إعدام الديون/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'مندوب جديد' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'عرض سلف محمد علي' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'إجراءات الملفات والبيانات' }));
    await screen.findByRole('menuitem', { name: 'تصدير Excel (القائمة المفلترة)' });
    expect(screen.queryByRole('menuitem', { name: 'استيراد Excel' })).not.toBeInTheDocument();
  });

  it('localizes the English page, uses LTR and names the permitted write-off target', async () => {
    await i18n.changeLanguage('en');
    mocks.canEdit = true;
    renderPage();
    const heading = screen.getByRole('heading', { name: 'Advances and residency fines' });
    expect(heading.closest('[dir]')).toHaveAttribute('dir', 'ltr');
    expect(screen.getByRole('navigation', { name: 'Page breadcrumb' })).toHaveTextContent('Home');
    expect(screen.getByText('Total debt')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Write off debts for محمد علي' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add rider' })).toBeInTheDocument();
    expect(screen.getAllByText('100.00 SAR').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'File and data actions' }));
    expect(await screen.findByRole('menuitem', { name: 'Import Excel' })).toBeInTheDocument();
  });

  it('refreshes every month of payroll after all advances of a rider are deleted', async () => {
    await i18n.changeLanguage('en');
    mocks.canEdit = true;
    mocks.canDelete = true;
    mocks.deleteMany.mockResolvedValue(undefined);
    // Opening the delete dialog prefetches the lazy dialogs; load them up front so none resolve after teardown.
    await Promise.all([
      import('@modules/advances/components/AdvanceTransactionsModal'),
      import('@modules/advances/components/AdvanceManagementDialogs'),
      import('@modules/advances/components/AdvanceWriteOffDialogs'),
      import('@modules/advances/components/AdvanceEditDialog'),
    ]);
    const { client } = renderPage();
    const context = salaryQueryKeys.context('user-1', '2026-10');
    const otherMonth = salaryQueryKeys.preview('user-1', '2026-11');
    client.setQueryData(context, { seeded: true });
    client.setQueryData(otherMonth, { seeded: true });

    fireEvent.click(await screen.findByRole('button', { name: 'Delete all advances for محمد علي' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete permanently' }));

    await waitFor(() => expect(mocks.deleteMany).toHaveBeenCalledWith(['advance-1']));
    await waitFor(() => expect(client.getQueryState(context)?.isInvalidated).toBe(true));
    expect(client.getQueryState(otherMonth)?.isInvalidated).toBe(true);
  });
});
