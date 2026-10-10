import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@app/i18n';
import Advances from './AdvancesPage';

const mocks = vi.hoisted(() => ({ canEdit: false, getAll: vi.fn(), getEmployees: vi.fn() }));
vi.mock('@shared/hooks/usePermissions', () => ({ usePermissions: () => ({ permissions: { can_edit: mocks.canEdit } }) }));
vi.mock('@shared/hooks/useAuthQueryGate', () => ({ useAuthQueryGate: () => ({ enabled: true, userId: 'user-1' }), authQueryUserId: (id: string) => id }));
vi.mock('@services/advanceService', () => ({ advanceService: { getAll: mocks.getAll, getEmployees: mocks.getEmployees } }));

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<MemoryRouter><QueryClientProvider client={client}><Advances /></QueryClientProvider></MemoryRouter>);
}

describe('advances page language and permissions', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('ar');
    mocks.canEdit = false;
    mocks.getEmployees.mockResolvedValue([{ id: 'rider-1', name: 'محمد علي', sponsorship_status: 'absconded' }]);
    mocks.getAll.mockResolvedValue([{ id: 'advance-1', employee_id: 'rider-1', employees: { name: 'محمد علي' }, amount: 100, status: 'active', is_written_off: false, advance_installments: [] }]);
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
    const heading = screen.getByRole('heading', { name: 'Advances' });
    expect(heading.closest('[dir]')).toHaveAttribute('dir', 'ltr');
    expect(screen.getByRole('navigation', { name: 'Page breadcrumb' })).toHaveTextContent('Home');
    await waitFor(() => expect(screen.getByText('Total debt')).toBeInTheDocument());
    expect(await screen.findByRole('button', { name: 'Write off debts for محمد علي' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'New rider' })).toBeInTheDocument();
    expect(screen.getAllByText('100.00 SAR').length).toBeGreaterThan(0);
  });
});
