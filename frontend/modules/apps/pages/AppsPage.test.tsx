import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useSearchParams } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@app/i18n';
import { LanguageProvider } from '@app/providers/LanguageContext';
import { Toaster } from '@shared/components/ui/sonner';
import type { AppData } from '@modules/apps/types';
import AppsPage from './AppsPage';
import { useAppsPage } from '../hooks/useAppsPage';
import { createQueryClientWrapper } from '@shared/test/authedQuerySetup';

const remote = vi.hoisted(() => ({
  getMonthlyApps: vi.fn(),
  getAppTargetForMonth: vi.fn().mockResolvedValue({ employeeTargetOrders: 80 }),
  getActiveAssignmentsWithEmployees: vi.fn().mockResolvedValue([]),
  getMonthOrdersForOverview: vi.fn().mockResolvedValue([]),
  getAppDependencies: vi.fn().mockResolvedValue({ hasAnyDependencies: false }),
  delete: vi.fn(),
  permanentDelete: vi.fn(),
  update: vi.fn(),
  updateHoursSettings: vi.fn(),
}));

vi.mock('@services/appService', () => ({ appService: remote }));
vi.mock('@services/orderService', () => ({ orderService: remote }));
vi.mock('@shared/hooks/usePermissions', () => ({
  usePermissions: () => ({ permissions: { can_edit: true } }),
}));
vi.mock('@shared/hooks/useAuthQueryGate', () => ({
  authQueryUserId: () => 'user-1',
  useAuthQueryGate: () => ({ enabled: true, userId: 'user-1' }),
}));
vi.mock('@app/providers/TemporalContext', () => ({
  useTemporalContext: () => ({ selectedMonth: '2026-10' }),
}));

const app: AppData = {
  id: 'app-1', name: 'Amazon', name_en: 'Amazon', brand_color: '#00ddee',
  text_color: '#000000', is_active: true, is_active_this_month: true,
  employeeCount: 0, ordersCount: 0, custom_columns: [], work_type: 'hybrid',
};

async function openRemovalDialog() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <MemoryRouter>
      <QueryClientProvider client={client}>
        <LanguageProvider><AppsPage /><Toaster /></LanguageProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
  await screen.findByRole('heading', { name: 'Amazon' });
  fireEvent.click(screen.getByTitle(i18n.t('archivePermanently')));
  await screen.findByRole('dialog');
}

describe('platform removal', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    vi.stubGlobal('matchMedia', (media: string) => ({
      matches: false, media, onchange: null,
      addListener: vi.fn(), removeListener: vi.fn(),
      addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn(),
    }));
    await i18n.changeLanguage('ar');
    remote.getMonthlyApps.mockResolvedValue([app]);
    remote.delete.mockImplementation(() => Promise.resolve());
    remote.permanentDelete.mockImplementation(() => Promise.resolve());
  });

  afterEach(() => vi.unstubAllGlobals());

  it('reuses assignments and order totals when switching platforms', async () => {
    const second = { ...app, id: 'app-2', name: 'Other' };
    remote.getMonthlyApps.mockResolvedValueOnce([app, second]);
    remote.getActiveAssignmentsWithEmployees.mockResolvedValueOnce([app, second].map(a => ({
      app_id: a.id, employee_id: 'e1', employees: { id: 'e1', name: 'Rider', status: 'active', sponsorship_status: null },
    })));
    remote.getMonthOrdersForOverview.mockResolvedValueOnce([
      { app_id: app.id, employee_id: 'e1', orders_count: 3 },
      { app_id: second.id, employee_id: 'e1', orders_count: 15 },
      { app_id: app.id, employee_id: 'e1', orders_count: 4 },
    ]);
    const { result } = renderHook(useAppsPage, { wrapper: createQueryClientWrapper() });
    await waitFor(() => expect(result.current.apps).toHaveLength(2));
    for (const [item, total] of [[app, 7], [second, 15], [app, 7]] as const) {
      act(() => result.current.toggleSelectApp(item));
      await waitFor(() => expect(result.current.appEmployees[0]).toMatchObject({ monthOrders: total, targetShare: 80 }));
    }
    expect(remote.getAppTargetForMonth).toHaveBeenCalledTimes(2);
    expect(remote.getMonthOrdersForOverview).toHaveBeenCalledTimes(1);
    expect(remote.getActiveAssignmentsWithEmployees).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['deletePermanently', 'permanentDelete', 'delete', 'deleting'],
    ['archive', 'delete', 'permanentDelete', 'archiving'],
  ] as const)('runs %s and keeps confirmation open until the request succeeds', async (label, method, otherMethod, pendingLabel) => {
    let finish!: () => void;
    remote[method].mockImplementationOnce(() => new Promise<void>((resolve) => { finish = resolve; }));
    await openRemovalDialog();

    fireEvent.click(screen.getByRole('button', { name: i18n.t(label) }));

    await waitFor(() => expect(remote[method]).toHaveBeenCalledWith(app.id));
    expect(remote[otherMethod]).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: i18n.t(pendingLabel) })).toBeDisabled();

    remote.getMonthlyApps.mockResolvedValue([]);
    act(() => { finish(); });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.queryByRole('heading', { name: 'Amazon' })).not.toBeInTheDocument();
  });

  it('P16 ignores dependencies from a previously closed dialog for the same app', async () => {
    let resolveFirst!: (value: unknown) => void;
    remote.getAppDependencies.mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve; }))
      .mockResolvedValueOnce({ hasAnyDependencies: false });
    await openRemovalDialog();
    fireEvent.click(screen.getByRole('button', { name: i18n.t('cancel') }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    fireEvent.click(screen.getByTitle(i18n.t('archivePermanently')));
    await screen.findByRole('dialog');
    await waitFor(() => expect(remote.getAppDependencies).toHaveBeenCalledTimes(2));
    await act(() => { resolveFirst({ hasAnyDependencies: true, employeeAppsCount: 3 }); });
    expect(screen.getByRole('dialog')).not.toHaveTextContent(i18n.t('relatedData'));
  });

  it('lists every table the permanent delete removes, including shifts, hybrid rules, activations and tiers', async () => {
    remote.getAppDependencies.mockResolvedValueOnce({
      hasAnyDependencies: true,
      employeeAppsCount: 0, dailyOrdersCount: 0, appTargetsCount: 0, pricingRulesCount: 0,
      dailyShiftsCount: 12, hybridRulesCount: 1, monthlyActivationsCount: 6, salaryTiersCount: 4,
    });
    await openRemovalDialog();

    const dialog = screen.getByRole('dialog');
    await waitFor(() => expect(dialog).toHaveTextContent(i18n.t('relatedShiftRecordsCount', { count: 12 })));
    expect(dialog).toHaveTextContent(i18n.t('relatedHybridRulesCount', { count: 1 }));
    expect(dialog).toHaveTextContent(i18n.t('relatedMonthlyActivationsCount', { count: 6 }));
    expect(dialog).toHaveTextContent(i18n.t('relatedSalaryTiersCount', { count: 4 }));
  });

  it('keeps permanent delete disabled and explains why when related data fails to load', async () => {
    remote.getAppDependencies.mockRejectedValueOnce(new Error('network'));
    await openRemovalDialog();

    await screen.findByText(i18n.t('relatedDataLoadFailed'));
    const hard = screen.getByRole('button', { name: i18n.t('deletePermanently') });
    expect(hard).toBeDisabled();
    fireEvent.click(hard);
    expect(remote.permanentDelete).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: i18n.t('archive') })).toBeEnabled();
  });

  it('keeps permanent delete disabled while related data is still loading', async () => {
    let resolveDeps!: (value: unknown) => void;
    remote.getAppDependencies.mockImplementationOnce(() => new Promise((resolve) => { resolveDeps = resolve; }));
    await openRemovalDialog();

    expect(screen.getByRole('button', { name: i18n.t('deletePermanently') })).toBeDisabled();
    await act(() => { resolveDeps({ hasAnyDependencies: false }); });
    expect(screen.getByRole('button', { name: i18n.t('deletePermanently') })).toBeEnabled();
  });

  it('keeps a failed permanent deletion open, explains the error and allows retry', async () => {
    remote.permanentDelete.mockRejectedValueOnce(new Error('Unable to delete platform'));
    await openRemovalDialog();

    fireEvent.click(screen.getByRole('button', { name: i18n.t('deletePermanently') }));

    await screen.findByText(/Unable to delete platform/);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: i18n.t('deletePermanently') })).toBeEnabled();
    expect(remote.delete).not.toHaveBeenCalled();

    remote.getMonthlyApps.mockResolvedValue([]);
    fireEvent.click(screen.getByRole('button', { name: i18n.t('deletePermanently') }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.queryByRole('heading', { name: 'Amazon' })).not.toBeInTheDocument();
  });
});

describe('hours-based shift on the platform card', () => {
  const hoursApp: AppData = {
    ...app, id: 'app-h', name: 'Hours', work_type: 'shift', track_hours: true, monthly_hours_target: 260, default_shift_hours: 10,
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    vi.stubGlobal('matchMedia', (media: string) => ({
      matches: false, media, onchange: null,
      addListener: vi.fn(), removeListener: vi.fn(),
      addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn(),
    }));
    await i18n.changeLanguage('ar');
    remote.update.mockResolvedValue(undefined);
    remote.updateHoursSettings.mockResolvedValue(undefined);
  });

  afterEach(() => vi.unstubAllGlobals());

  function renderCards(apps: AppData[]) {
    remote.getMonthlyApps.mockResolvedValue(apps);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <MemoryRouter initialEntries={['/apps']}>
        <QueryClientProvider client={client}>
          <LanguageProvider>
            <Routes>
              <Route path="/apps" element={<AppsPage />} />
              <Route path="/apps/settings" element={<SettingsProbe />} />
            </Routes>
            <Toaster />
          </LanguageProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    );
  }

  function SettingsProbe() {
    const [params] = useSearchParams();
    return <p>settings for {params.get('app')}</p>;
  }

  const openWorkTypeMenu = async (name: string) => {
    await screen.findByRole('heading', { name });
    fireEvent.click(screen.getByRole('button', { name: new RegExp(i18n.t('workType')) }));
  };

  it('labels an hours app with its monthly target', async () => {
    renderCards([hoursApp]);
    await screen.findByRole('heading', { name: 'Hours' });
    expect(screen.getAllByText('دوام بالساعات · 260 س').length).toBeGreaterThan(0);
  });

  it('clears the hours settings before moving an hours app to plain shifts', async () => {
    const calls: string[] = [];
    remote.updateHoursSettings.mockImplementation(async () => { calls.push('hours'); });
    remote.update.mockImplementation(async (_id: string, payload: { work_type: string }) => { calls.push(`type:${payload.work_type}`); });
    renderCards([hoursApp]);
    await openWorkTypeMenu('Hours');

    fireEvent.click(await screen.findByRole('option', { name: i18n.t('workTypeShift') }));

    await waitFor(() => expect(calls).toEqual(['hours', 'type:shift']));
    expect(remote.updateHoursSettings).toHaveBeenCalledWith('app-h', {
      track_hours: false, monthly_hours_target: null, default_shift_hours: null,
    });
  });

  it('sends a new hours app to the settings page, since it needs a target', async () => {
    renderCards([app]);
    await openWorkTypeMenu('Amazon');

    fireEvent.click(await screen.findByRole('option', { name: /دوام بالساعات/ }));

    expect(await screen.findByText('settings for app-1')).toBeInTheDocument();
    expect(remote.update).not.toHaveBeenCalled();
    expect(remote.updateHoursSettings).not.toHaveBeenCalled();
  });
});
