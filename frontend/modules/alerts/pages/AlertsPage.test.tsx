import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AlertsPage from './AlertsPage';

const queryState = vi.hoisted(() => ({
    data: [] as import('@shared/lib/alertsBuilder').Alert[] | undefined,
    error: null,
    isError: false,
    isFetching: false,
    isLoading: false,
    refetch: vi.fn().mockResolvedValue(undefined),
    uid: 'test-user',
}));
const permissions = vi.hoisted(() => ({ can_edit: false }));
const saveWorkflow = vi.hoisted(() => vi.fn().mockResolvedValue({ id: 'saved' }));

vi.mock('@shared/hooks/useAlerts', () => ({
  useAlerts: () => queryState,
}));

vi.mock('@app/providers/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'test-user' } }),
}));

vi.mock('@app/providers/LanguageContext', () => ({
  useLanguage: () => ({ isRTL: true }),
}));

vi.mock('@shared/hooks/usePermissions', () => ({
  usePermissions: () => ({ permissions }),
}));

vi.mock('@services/alertsService', () => ({ alertsService: {
  fetchAssignableUsers: vi.fn().mockResolvedValue([]),
  saveWorkflow,
} }));

vi.mock('@shared/hooks/use-toast', () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

describe('AlertsPage filters', () => {
  beforeEach(() => {
    localStorage.clear();
    Object.assign(queryState, { data: [], error: null, isError: false, isLoading: false, isFetching: false });
    permissions.can_edit = false;
    saveWorkflow.mockClear();
  });

  it('keeps search compact and places the result count in a small second row', () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <AlertsPage />
      </QueryClientProvider>,
    );

    const filtersRegion = screen.getByRole('region', { name: 'فلاتر التنبيهات' });
    const searchbox = screen.getByRole('textbox', { name: 'البحث في التنبيهات' });
    const searchContainer = searchbox.closest('[class*="sm:col-span-2"]');
    const count = screen.getByText('0 من 0 تنبيه نشط');
    const countRow = count.parentElement;
    const filterLayout = filtersRegion.firstElementChild;

    expect(searchContainer).toHaveClass('min-w-0', 'xl:col-span-3');
    expect(filterLayout).not.toHaveClass('xl:flex-row');
    expect(countRow).toHaveClass('w-full', 'border-t', 'pt-1.5');
    expect(count).toHaveAttribute('role', 'status');
  });

  it('does not present a failed first load as zero active alerts or a successful empty state', () => {
    Object.assign(queryState, { data: undefined, isError: true, error: new Error('network failure') });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={queryClient}><AlertsPage /></QueryClientProvider>);

    expect(screen.getByText('تعذر تحميل بيانات التنبيهات')).toBeInTheDocument();
    expect(screen.queryByText('لا توجد تنبيهات مفعّلة')).not.toBeInTheDocument();
    expect(screen.queryByText('0 تنبيه نشط — 0 متأخر')).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'ملخص التنبيهات' })).not.toBeInTheDocument();
  });

  it('shows a loading state without inventing zero summary counts', () => {
    Object.assign(queryState, { data: undefined, isLoading: true, isFetching: true });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={queryClient}><AlertsPage /></QueryClientProvider>);

    expect(screen.getByRole('status', { name: 'جارٍ تحميل التنبيهات' })).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByRole('region', { name: 'ملخص التنبيهات' })).not.toBeInTheDocument();
    expect(screen.queryByText('0 من 0 تنبيه نشط')).not.toBeInTheDocument();
  });

  it('keeps previously loaded alerts visible when a background refresh fails', () => {
    Object.assign(queryState, {
      isError: true, error: new Error('refresh failure'),
      data: [{ id: 'cached', type: 'insurance', entityName: 'مركبة محفوظة', dueDate: '2026-10-05', daysLeft: 1, severity: 'urgent', resolved: false }],
    });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={queryClient}><AlertsPage /></QueryClientProvider>);

    expect(screen.getByText('تعذر تحميل بيانات التنبيهات')).toBeInTheDocument();
    expect(screen.getByRole('article')).toHaveTextContent('مركبة محفوظة');
  });

  it('closes a successfully saved follow-up without waiting for the background data refresh', async () => {
    permissions.can_edit = true;
    queryState.data = [{ id: 'cached', type: 'insurance', entityName: 'مركبة محفوظة', dueDate: '2026-10-05', daysLeft: 1, severity: 'urgent', resolved: false }];
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    vi.spyOn(queryClient, 'invalidateQueries').mockImplementation(() => new Promise<void>(() => {}));
    render(<QueryClientProvider client={queryClient}><AlertsPage /></QueryClientProvider>);

    fireEvent.click(screen.getByRole('button', { name: 'إدارة' }));
    fireEvent.click(screen.getByRole('button', { name: 'حفظ المتابعة' }));
    await waitFor(() => expect(saveWorkflow).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});
