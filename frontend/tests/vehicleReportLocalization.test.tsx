import type { ReactNode } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { http, HttpResponse } from 'msw';
import type { Session } from '@supabase/supabase-js';
import { AuthProvider } from '@app/providers/AuthContext';
import { LanguageProvider } from '@app/providers/LanguageContext';
import { ReactAriaRootProvider } from '@app/providers/ReactAriaProvider';
import { APP_LANGUAGE_STORAGE_KEY } from '@app/i18n/language';
import type { VehicleReportRow } from '@services/vehicleReportService';
import { printHtmlDocument } from '@shared/lib/printing';
import { formatCurrency } from '@shared/lib/formatters';
import { server } from './mocks/server';
import VehicleReportPage from '@modules/maintenance/pages/VehicleReportPage';

vi.mock('@shared/lib/printing', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@shared/lib/printing')>()),
  printHtmlDocument: vi.fn(),
}));

const session: Session = {
  access_token: 'fixture',
  refresh_token: 'fixture',
  token_type: 'bearer',
  expires_in: 3600,
  user: {
    id: 'report-user',
    aud: 'authenticated',
    created_at: '2026-10-01T00:00:00Z',
    app_metadata: {},
    user_metadata: {},
  },
};
// Authentication is synthetic. Report queries use the real SDK and HTTP gateway.
vi.mock('@services/authService', () => ({
  authService: {
    getSession: vi.fn(() => Promise.resolve(session)),
    fetchUserRole: vi.fn().mockResolvedValue('admin'),
    fetchIsActive: vi.fn().mockResolvedValue(true),
    fetchIsSuperAdmin: vi.fn().mockResolvedValue(false),
    onAuthStateChange: vi.fn(() => ({ unsubscribe: vi.fn() })),
    subscribeToProfileActiveChanges: vi.fn(() => ({ unsubscribe: vi.fn() })),
    removeRealtimeChannel: vi.fn(),
    signOut: vi.fn(() => Promise.resolve()),
  },
}));
vi.mock('@services/permissionsService', () => ({
  permissionsService: {
    getUserPermissions: vi.fn().mockResolvedValue({ maintenance: { can_view: true } }),
  },
}));
const vehicle: VehicleReportRow = {
  id: 'v-1',
  plate_number: '1234 ABC',
  plate_number_en: null,
  type: 'motorcycle',
  brand: 'Test Brand',
  model: 'Model 1',
  year: 2025,
  status: 'active',
  has_fuel_chip: true,
  insurance_expiry: '2026-10-01',
  registration_expiry: null,
  authorization_expiry: null,
  serial_number: null,
  chassis_number: null,
  notes: null,
  rental_start_date: null,
  rental_monthly_amount: null,
  current_rider: 'Test Rider',
  total_maintenance_cost: 125.5,
  maintenance_count: 1,
  total_km: 100,
  total_fuel_cost: 30.25,
  documents: [],
  maintenance_logs: [
    {
      id: 'm-1',
      maintenance_date: '2026-10-02',
      type: 'غيار زيت',
      total_cost: 125.5,
      odometer_reading: 100,
      notes: 'ملاحظة المستخدم',
      parts: [],
    },
  ],
};
let client: QueryClient;
let vehicleRequests: URL[];
let vehicleRows: VehicleReportRow[];
function showPage(lang: 'ar' | 'en') {
  localStorage.setItem(APP_LANGUAGE_STORAGE_KEY, lang);
  return render(
    <ReportTestProviders>
      <VehicleReportPage />
    </ReportTestProviders>,
  );
}
describe('vehicle report page localization', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    vehicleRequests = [];
    vehicleRows = [vehicle];
    server.use(
      http.get('*/api/data', ({ request }) => {
        const path = new URL(
          new URL(request.url).searchParams.get('path') ?? '/',
          'http://fixture',
        );
        if (path.pathname === '/rest/v1/vehicles') {
          vehicleRequests.push(path);
          return HttpResponse.json(vehicleRows);
        }
        return reportFixtureRead(path.pathname);
      }),
      http.post('*/api/data', ({ request }) => {
        const path = new URL(request.url).searchParams.get('path') ?? '';
        return path.startsWith('/rest/v1/rpc/get_company_branding')
          ? HttpResponse.json([])
          : HttpResponse.json({ message: 'Unexpected fixture write' }, { status: 400 });
      }),
    );
  });
  afterEach(() => client.clear());

  it('renders English costs, expiry and document labels while preserving rider data', async () => {
    const page = showPage('en');
    const row = await screen.findByRole('button', { name: /1234 ABC/ });
    expect(
      screen.getByRole('heading', { name: 'Comprehensive vehicle report' }),
    ).toBeInTheDocument();
    expect(page.container.querySelector('[dir]')).toHaveAttribute('dir', 'ltr');
    expect(row).toHaveTextContent('Active');
    expect(row).toHaveTextContent('125.5');
    fireEvent.click(row);
    expect(screen.getByText(/Insurance:.*Oct/)).toBeInTheDocument();
    expect(screen.getByText('ملاحظة المستخدم')).toBeInTheDocument();
    expect(screen.getByText('غيار زيت')).toBeInTheDocument();
    expect(screen.getByText('Cost per km')).toBeInTheDocument();
  });

  it('sends the same status identifier from the translated filter', async () => {
    showPage('en');
    await screen.findByText('1234 ABC');
    fireEvent.click(screen.getByRole('button', { name: 'Filters' }));
    fireEvent.click(screen.getByLabelText('Status'));
    fireEvent.click(await screen.findByRole('option', { name: 'Maintenance' }));
    await waitFor(() =>
      expect(
        vehicleRequests.some((url) => url.searchParams.get('status') === 'eq.maintenance'),
      ).toBe(true),
    );
    expect(vehicleRequests.every((url) => !url.searchParams.has('type'))).toBe(true);
  });

  it('keeps Arabic available and filters by the original plate without mutating rows', async () => {
    const page = showPage('ar');
    await screen.findByRole('button', { name: /1234 ABC/ });
    expect(page.container.querySelector('[dir]')).toHaveAttribute('dir', 'rtl');
    fireEvent.change(screen.getByPlaceholderText('بحث بالمركبة أو السائق...'), {
      target: { value: 'missing' },
    });
    expect(screen.getByText('لا توجد مركبات')).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('بحث بالمركبة أو السائق...'), {
      target: { value: '1234 ABC' },
    });
    expect(screen.getByRole('button', { name: /1234 ABC/ })).toHaveTextContent('نشط');
    expect(vehicle.total_maintenance_cost).toBe(125.5);
    expect(vehicle.status).toBe('active');
  });

  it('P15/B-L6 prints totals of the searched rows only and escapes document dates and status fallback', async () => {
    vehicleRows = [vehicle, {
      ...vehicle, id: 'v-2', plate_number: '9999 XYZ', current_rider: null, maintenance_logs: [],
      status: '<b>raw-status</b>' as VehicleReportRow['status'], insurance_expiry: '<img src=x onerror=alert(1)>',
    }];
    showPage('ar');
    await screen.findByRole('button', { name: /9999 XYZ/ });
    fireEvent.change(screen.getByPlaceholderText('بحث بالمركبة أو السائق...'), { target: { value: '9999' } });
    fireEvent.click(screen.getByRole('button', { name: /طباعة \/ PDF/ }));

    expect(printHtmlDocument).toHaveBeenCalledTimes(1);
    const { bodyHtml } = vi.mocked(printHtmlDocument).mock.calls[0][0];
    expect(bodyHtml).toContain(`إجمالي تكاليف الصيانة: <strong>${formatCurrency(0)}</strong>`);
    expect(bodyHtml).toContain(`إجمالي تكاليف الوقود: <strong>${formatCurrency(0)}</strong>`);
    expect(bodyHtml).toContain('إجمالي الكيلومترات: <strong>0 كم</strong>');
    expect(bodyHtml).not.toContain('1234 ABC');
    expect(bodyHtml).not.toContain('<img');
    expect(bodyHtml).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(bodyHtml).not.toContain('<b>raw-status</b>');
    expect(bodyHtml).toContain('&lt;b&gt;raw-status&lt;/b&gt;');
  });
});

function ReportTestProviders({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <ReportAuthProviders>{children}</ReportAuthProviders>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

function ReportAuthProviders({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <AuthProvider>
      <LanguageProvider>
        <ReactAriaRootProvider>{children}</ReactAriaRootProvider>
      </LanguageProvider>
    </AuthProvider>
  );
}

function reportFixtureRead(pathname: string) {
  if (pathname === '/rest/v1/maintenance_logs')
    return HttpResponse.json([
      { ...vehicle.maintenance_logs[0], vehicle_id: vehicle.id, maintenance_parts: [] },
    ]);
  if (pathname === '/rest/v1/vehicle_assignments')
    return HttpResponse.json([
      {
        vehicle_id: vehicle.id,
        employee_id: 'rider-1',
        start_date: '2026-01-01',
        end_date: null,
        employees: {
          name: vehicle.current_rider,
          vehicle_mileage_daily: [{ date: '2026-10-02', km_total: 100, fuel_cost: 30.25 }],
        },
      },
    ]);
  if (pathname === '/rest/v1/vehicle_mileage_daily')
    return HttpResponse.json([
      { id: 'mileage-1', employee_id: 'rider-1', date: '2026-10-02', km_total: 100, fuel_cost: 30.25 },
    ]);
  if (['/rest/v1/vehicle_documents', '/rest/v1/system_settings'].includes(pathname))
    return HttpResponse.json([]);

  return HttpResponse.json({ message: 'Unexpected report fixture read' }, { status: 400 });
}
