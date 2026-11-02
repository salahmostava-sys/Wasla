import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import PageGuard from '@shared/components/PageGuard';
// Shared MSW fixtures are outside the production path aliases.
// eslint-disable-next-line no-restricted-imports
import { server } from '../../tests/mocks/server';

// Authentication bootstrap is outside this regression. Keep the real permission
// service, React Query hook, and guard; only establish the signed-in caller.
vi.mock('@app/providers/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'permission-recovery-user' }, role: 'admin', isSuperAdmin: false }),
}));

function permissionRow(canView: boolean) {
  return { permission_key: 'salaries', can_view: canView, can_edit: false, can_delete: false, can_approve: false, can_pay: false };
}

function renderPayrollGuard(queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })) {
  return render(
    <QueryClientProvider client={queryClient}>
      <PageGuard pageKey="salaries"><h1>Payroll workspace</h1></PageGuard>
    </QueryClientProvider>,
  );
}

describe('permission load recovery (UX-11)', () => {
  it('shows a recoverable service failure and opens the protected content after retry succeeds', async () => {
    let unavailable = true;
    server.use(
      http.get('*/api/data', ({ request }) => {
        const path = new URL(request.url).searchParams.get('path') ?? '';
        if (!path.startsWith('/rest/v1/user_permissions?')) return undefined;
        return unavailable
          ? HttpResponse.json({ message: 'Permission service unavailable' }, { status: 400 })
          : HttpResponse.json([permissionRow(true)]);
      }),
    );
    renderPayrollGuard();

    const retry = await screen.findByRole('button', { name: 'إعادة المحاولة' });
    expect(screen.queryByText('ليس لديك صلاحية لعرض هذه الصفحة')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Payroll workspace' })).not.toBeInTheDocument();

    unavailable = false;
    fireEvent.click(retry);

    expect(await screen.findByRole('heading', { name: 'Payroll workspace' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'إعادة المحاولة' })).not.toBeInTheDocument();
  });

  it('keeps the open page when a later background refresh of permissions fails', async () => {
    let unavailable = false;
    server.use(
      http.get('*/api/data', ({ request }) => {
        const path = new URL(request.url).searchParams.get('path') ?? '';
        if (!path.startsWith('/rest/v1/user_permissions?')) return undefined;
        return unavailable
          ? HttpResponse.json({ message: 'Permission service unavailable' }, { status: 400 })
          : HttpResponse.json([permissionRow(true)]);
      }),
    );
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    renderPayrollGuard(queryClient);
    expect(await screen.findByRole('heading', { name: 'Payroll workspace' })).toBeVisible();

    unavailable = true;
    await act(async () => { await queryClient.refetchQueries({ queryKey: ['permissions'] }); });

    expect(queryClient.getQueryState(['permissions', 'permission-recovery-user', 'admin', false])?.status).toBe('error');
    expect(screen.getByRole('heading', { name: 'Payroll workspace' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'إعادة المحاولة' })).not.toBeInTheDocument();
  });

  it('keeps a successful explicit denial distinct from a retryable service failure', async () => {
    server.use(
      http.get('*/api/data', ({ request }) => {
        const path = new URL(request.url).searchParams.get('path') ?? '';
        return path.startsWith('/rest/v1/user_permissions?') ? HttpResponse.json([permissionRow(false)]) : undefined;
      }),
    );
    renderPayrollGuard();

    expect(await screen.findByText('ليس لديك صلاحية لعرض هذه الصفحة')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'إعادة المحاولة' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Payroll workspace' })).not.toBeInTheDocument();
  });
});
