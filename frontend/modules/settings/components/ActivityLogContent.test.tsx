import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ActivityLogContent from './ActivityLogContent';

const { settingsHubServiceMock } = vi.hoisted(() => ({
  settingsHubServiceMock: {
    getAuditUsers: vi.fn().mockResolvedValue([]),
    getAuditLogs: vi.fn(),
    getAuditProfilesByIds: vi.fn().mockResolvedValue([]),
    getAuditReferenceLabels: vi.fn().mockResolvedValue({}),
    getAuditLogsForExport: vi.fn().mockResolvedValue([]),
  },
}));

vi.mock('@app/providers/LanguageContext', () => ({
  useLanguage: () => ({ isRTL: true }),
}));

vi.mock('@shared/hooks/useAuthQueryGate', () => ({
  useAuthQueryGate: () => ({ enabled: true, userId: 'admin-1' }),
  authQueryUserId: (userId?: string | null) => userId ?? '__none__',
}));

vi.mock('@shared/hooks/usePermissions', () => ({
  usePermissions: () => ({ permissions: { can_view: true, can_edit: true, can_delete: true } }),
}));

vi.mock('@services/settingsHubService', () => ({
  settingsHubService: settingsHubServiceMock,
}));

const customAuditLog = {
  id: 'audit-1',
  table_name: 'user_permissions',
  action: 'permissions.update',
  user_id: null,
  record_id: '123e4567-e89b-42d3-a456-426614174000',
  old_value: null,
  new_value: {
    meta: {
      target_user_role: 'operations',
      operations: ['orders.view', 'orders.edit'],
      email: 'rider@example.com',
      permission_key: 'attendance',
    },
  },
  created_at: '2026-08-01T00:44:42.000Z',
};

function renderActivityLog() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <ActivityLogContent />
    </QueryClientProvider>,
  );
}

describe('ActivityLogContent', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    settingsHubServiceMock.getAuditUsers.mockResolvedValue([]);
    settingsHubServiceMock.getAuditProfilesByIds.mockResolvedValue([]);
    settingsHubServiceMock.getAuditReferenceLabels.mockResolvedValue({});
    settingsHubServiceMock.getAuditLogs.mockResolvedValue({
      rows: [customAuditLog],
      total: 13_600,
      page: 1,
      pageSize: 25,
      totalPages: 544,
    });
  });

  it('production regression: shows complete metadata for application-level audit actions', async () => {
    const { container } = renderActivityLog();

    // Waits on the row's own control rather than on the action text. HeroUI's Select
    // keeps a hidden native <select> for form integration, so every option label —
    // including "تعديل الصلاحيات" — is in the DOM before any row has loaded, and a
    // findByText on it would resolve against the filter instead of the table.
    fireEvent.click(await screen.findByRole('button', { name: /عرض الكل/ }));

    const details = container.querySelector('#activity-log-details-audit-1');
    expect(details).not.toBeNull();
    const detailsQueries = within(details as HTMLElement);

    expect(detailsQueries.getByText('دور المستخدم')).toBeInTheDocument();
    expect(detailsQueries.getByText('العمليات')).toBeInTheDocument();
    expect(detailsQueries.getByText('البريد الإلكتروني')).toBeInTheDocument();
    expect(detailsQueries.getByText('الصفحة')).toBeInTheDocument();
    expect(detailsQueries.getByText('attendance')).toBeInTheDocument();
    expect(detailsQueries.getByText('معرّف السجل الكامل')).toBeInTheDocument();
    expect(detailsQueries.getByText(customAuditLog.record_id)).toBeInTheDocument();
  });

  it('can jump directly to a distant page without loading all rows', async () => {
    renderActivityLog();

    await waitFor(() => {
      expect(settingsHubServiceMock.getAuditLogs).toHaveBeenCalledWith(
        0,
        24,
        'all',
        'all',
        '',
        'all',
      );
    });

    let lastPageButton: HTMLElement | undefined;
    await waitFor(() => {
      lastPageButton = screen
        .getAllByRole('button', { name: 'الصفحة الأخيرة' })
        .find((button) => !button.hasAttribute('disabled'));
      expect(lastPageButton).toBeDefined();
    });
    if (!lastPageButton) throw new Error('Expected an enabled last-page button');
    fireEvent.click(lastPageButton);
    await waitFor(() => {
      expect(screen.getAllByRole('spinbutton', { name: 'رقم الصفحة' }).some((input) => input.getAttribute('value') === '544')).toBe(true);
    });

    await waitFor(() => {
      expect(settingsHubServiceMock.getAuditLogs).toHaveBeenCalledWith(
        13_575,
        13_599,
        'all',
        'all',
        '',
        'all',
      );
    });
  });
});
