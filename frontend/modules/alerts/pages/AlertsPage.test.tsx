import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AlertsPage from './AlertsPage';

vi.mock('@shared/hooks/useAlerts', () => ({
  useAlerts: () => ({
    data: [],
    error: null,
    isError: false,
    isFetching: false,
    isLoading: false,
    refetch: vi.fn().mockResolvedValue(undefined),
    uid: 'test-user',
  }),
}));

vi.mock('@app/providers/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'test-user' } }),
}));

vi.mock('@app/providers/LanguageContext', () => ({
  useLanguage: () => ({ isRTL: true }),
}));

vi.mock('@shared/hooks/usePermissions', () => ({
  usePermissions: () => ({ permissions: { can_edit: false } }),
}));

vi.mock('@shared/hooks/use-toast', () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

describe('AlertsPage filters', () => {
  beforeEach(() => {
    localStorage.clear();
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

    expect(searchContainer).toHaveClass('xl:w-72', 'xl:flex-none');
    expect(filterLayout).not.toHaveClass('xl:flex-row');
    expect(countRow).toHaveClass('w-full', 'border-t', 'pt-1.5');
  });
});
