import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@app/i18n';
import { toast } from '@shared/components/ui/sonner';
import { downloadJsonWorkbook } from '@shared/lib/xlsx';
import ActivityLogContent from './ActivityLogContent';

const { settingsHubServiceMock } = vi.hoisted(() => ({
  settingsHubServiceMock: {
    getAuditUsers: vi.fn().mockResolvedValue([]),
    getAuditLogs: vi.fn(),
    getAuditProfilesByIds: vi.fn().mockResolvedValue([]),
    getAuditReferenceLabels: vi.fn().mockResolvedValue({}),
    getAuditLogsForExport: vi.fn().mockResolvedValue({ rows: [], truncated: false }),
  },
}));

vi.mock('@shared/lib/xlsx', () => ({ downloadJsonWorkbook: vi.fn(() => Promise.resolve()) }));

/** HeroUI menus open on a full pointer press, not a bare click. */
const press = (element: HTMLElement) => {
  const pointer = { button: 0, pointerId: 1, pointerType: 'mouse', isPrimary: true };
  fireEvent.pointerDown(element, pointer);
  fireEvent.pointerUp(element, pointer);
  fireEvent.click(element, { button: 0, detail: 1 });
};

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

  it('P23 exports with the table filters and warns when the export is truncated', async () => {
    const warning = vi.spyOn(toast, 'warning');
    settingsHubServiceMock.getAuditLogsForExport.mockResolvedValue({ rows: [customAuditLog], truncated: true });
    renderActivityLog();
    fireEvent.change(screen.getByRole('textbox', { name: 'البحث في سجل النشاط' }), { target: { value: 'rider' } });
    await waitFor(() => expect(settingsHubServiceMock.getAuditLogs).toHaveBeenCalledWith(0, 24, 'all', 'all', 'rider', 'all'), { timeout: 3000 });

    press(screen.getByRole('button', { name: i18n.t('fileActionsLabel') }));
    press(await screen.findByRole('menuitem', { name: i18n.t('exportExcel') }));

    await waitFor(() => expect(downloadJsonWorkbook).toHaveBeenCalledTimes(1));
    expect(settingsHubServiceMock.getAuditLogsForExport).toHaveBeenCalledWith('all', 'all', 'rider', 'all');
    expect(warning).toHaveBeenCalledWith(i18n.t('activityExportTruncated', { count: 1 }));
    warning.mockRestore();
  });

  it('distinguishes a failed load from an empty activity history', async () => {
    settingsHubServiceMock.getAuditLogs.mockRejectedValue(new Error('Network unavailable'));
    renderActivityLog();
    expect(await screen.findByRole('alert', {}, { timeout: 10000 })).toHaveTextContent('تعذر تحميل سجل النشاط');
    expect(screen.queryByText('لا توجد سجلات')).not.toBeInTheDocument();
    settingsHubServiceMock.getAuditLogs.mockResolvedValue({ rows: [customAuditLog], total: 1 });
    fireEvent.click(screen.getByRole('button', { name: 'إعادة المحاولة' }));
    expect(await screen.findByRole('button', { name: /عرض الكل/ })).toBeInTheDocument();
  });

  it('production regression: shows complete metadata for application-level audit actions', async () => {
    const { container } = renderActivityLog();

    // Waits on the row's own control rather than on the action text. HeroUI's Select
    // keeps a hidden native <select> for form integration, so every option label —
    // including "تعديل الصلاحيات" — is in the DOM before any row has loaded, and a
    // findByText on it would resolve against the filter instead of the table.
    fireEvent.click(await screen.findByRole('button', { name: /عرض الكل/ }, { timeout: 5000 }));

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

  it('resolves user profiles and reference labels in update details', async () => {
    const firstEmployeeId = '11111111-1111-4111-8111-111111111111';
    const secondEmployeeId = '22222222-2222-4222-8222-222222222222';
    settingsHubServiceMock.getAuditProfilesByIds.mockResolvedValue([
      { id: 'user-1', name: 'مريم أحمد', email: 'maryam@example.com' },
    ]);
    settingsHubServiceMock.getAuditReferenceLabels.mockResolvedValue({
      [firstEmployeeId]: 'أحمد علي',
      [secondEmployeeId]: 'محمد حسن',
    });
    settingsHubServiceMock.getAuditLogs.mockResolvedValue({
      rows: [{
        id: 'update-1',
        table_name: 'employees',
        action: 'UPDATE',
        user_id: 'user-1',
        record_id: secondEmployeeId,
        old_value: {
          employee_id: firstEmployeeId,
          amount: 1200,
          is_active: false,
          start_date: '2026-07-01T10:15:00.000Z',
          notes: null,
        },
        new_value: {
          employee_id: secondEmployeeId,
          amount: 3500,
          is_active: true,
          start_date: '2026-08-01T11:30:00.000Z',
          notes: '',
        },
        created_at: '2026-08-01T12:00:00.000Z',
      }],
      total: 1,
    });

    const { container } = renderActivityLog();

    expect(await screen.findByText('مريم أحمد')).toBeInTheDocument();
    expect(screen.getByText('maryam@example.com')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /عرض الكل/ }));

    const details = container.querySelector('#activity-log-details-update-1');
    expect(details).not.toBeNull();
    const detailQueries = within(details as HTMLElement);
    for (const value of [
      'أحمد علي',
      'محمد حسن',
      '1,200',
      '3,500',
      'لا',
      'نعم',
    ]) {
      expect(detailQueries.getByText(value)).toBeInTheDocument();
    }
    expect(detailQueries.getByText(/^2026-07-01 /)).toBeInTheDocument();
    expect(detailQueries.getByText(/^2026-08-01 /)).toBeInTheDocument();
    expect(detailQueries.getAllByText('غير محدد')).toHaveLength(2);
  });

  it.each([
    {
      scenario: 'a deleted user action',
      row: {
        id: 'delete-1',
        table_name: 'employees',
        action: 'DELETE',
        user_id: 'deleted-user-id',
        record_id: null,
        old_value: { name: 'مندوب محذوف' },
        new_value: null,
        created_at: '2026-08-01T12:00:00.000Z',
      },
      actorLabel: 'مستخدم محذوف',
      payloadHeading: 'البيانات التي تم حذفها',
      payloadValue: 'مندوب محذوف',
    },
    {
      scenario: 'an automated system action',
      row: {
        id: 'insert-1',
        table_name: 'alerts',
        action: 'INSERT',
        user_id: null,
        record_id: null,
        old_value: null,
        new_value: { notes: 'تنبيه آلي' },
        created_at: '2026-08-01T12:01:00.000Z',
      },
      actorLabel: 'النظام',
      payloadHeading: 'تفاصيل العملية كاملة',
      payloadValue: 'تنبيه آلي',
    },
  ])('renders $scenario with its complete payload', async ({ row, actorLabel, payloadHeading, payloadValue }) => {
    settingsHubServiceMock.getAuditLogs.mockResolvedValue({ rows: [row], total: 1 });

    const { container } = renderActivityLog();
    let actor: HTMLElement | undefined;
    await waitFor(() => {
      actor = screen.getAllByText(actorLabel).find((element) => element.closest('tbody'));
      expect(actor).toBeDefined();
    });
    const auditRow = actor?.closest('tr');
    expect(auditRow).not.toBeNull();

    fireEvent.click(within(auditRow as HTMLElement).getByRole('button', { name: /عرض الكل/ }));
    const details = within(container.querySelector(`#activity-log-details-${row.id}`) as HTMLElement);
    expect(details.getByText(payloadHeading)).toBeInTheDocument();
    expect(details.getByText(payloadValue)).toBeInTheDocument();
  });
});
