import type { ReactNode } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@app/i18n';
import { APP_LANGUAGE_STORAGE_KEY } from '@app/i18n/language';
import { LanguageProvider } from '@app/providers/LanguageContext';
import { ReactAriaRootProvider } from '@app/providers/ReactAriaProvider';
import { LeaveRequestDialog } from '@modules/leaves/components/LeaveRequestDialog';
import { LeaveSettlementDialog } from '@modules/leaves/components/LeaveSettlementDialog';
import { leaveQueryKeys } from '@modules/leaves/lib/queryKeys';
import { leaveService } from '@services/leaveService';
import type { LeaveBalance } from '@modules/leaves/types/leave.types';
import { server } from './mocks/server';

const employeeId = 'employee-unchanged-id';
const leaveTypeId = 'annual-type-unchanged-id';
const balance: LeaveBalance = {
  employee_id: employeeId, employee_name: 'Sam Rider',
  opening_days: 10, accrued_days: 20, carryover_days: 0, adjustment_days: 0,
  used_days: 0, encashed_days: 0, settled_days: 30, pending_days: 0,
  available_days: 30, join_date: '2020-06-01', last_ticket_date: null,
};

const clients: QueryClient[] = [];
let savedLanguage: string | null;

function renderDialog(children: ReactNode, withStaleHolidays = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, retryDelay: 0, gcTime: 0 } } });
  if (withStaleHolidays) client.setQueryData(leaveQueryKeys.holidays('__none__'), [], { updatedAt: Date.now() - 600_000 });
  clients.push(client);
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter><LanguageProvider><ReactAriaRootProvider>{children}</ReactAriaRootProvider></LanguageProvider></MemoryRouter>
    </QueryClientProvider>,
  );
}

async function setLanguage(language: 'ar' | 'en') {
  localStorage.setItem(APP_LANGUAGE_STORAGE_KEY, language);
  await i18n.changeLanguage(language);
}

function installReadResponses(holidayResponse: () => Response | Promise<Response> = () => HttpResponse.json([])) {
  server.use(http.get('*/api/data', ({ request }) => {
    const path = new URL(request.url).searchParams.get('path') ?? '';
    if (path.startsWith('/rest/v1/employees')) return HttpResponse.json([{
      id: employeeId, name: 'Sam Rider', status: 'active', sponsorship_status: 'active',
      probation_end_date: null, job_title: 'Rider', personal_photo_url: null, city: null,
    }]);
    if (path.startsWith('/rest/v1/leave_types')) return HttpResponse.json([{
      id: leaveTypeId, code: 'annual', name_ar: 'إجازة سنوية', name_en: 'Annual leave',
      is_paid: true, affects_balance: true, requires_attachment: false,
      max_days_per_year: null, is_active: true, sort_order: 1,
    }]);
    if (path.startsWith('/rest/v1/public_holidays')) return holidayResponse();
    return HttpResponse.json({ message: 'Unexpected fixture read' }, { status: 400 });
  }));
}

async function chooseEmployeeAndType(language: 'ar' | 'en') {
  const representative = screen.getByRole('combobox', { name: language === 'en' ? 'Representative' : 'المندوب' });
  fireEvent.focus(representative);
  fireEvent.change(representative, { target: { value: 'Sam' } });
  fireEvent.click(await screen.findByRole('option', { name: 'Sam Rider' }));
  const type = screen.getByRole('button', { name: new RegExp(language === 'en' ? 'Leave type' : 'نوع الإجازة') });
  fireEvent.click(type);
  fireEvent.click(await screen.findByRole('option', { name: language === 'en' ? 'Annual leave' : 'إجازة سنوية' }));
  await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());
  expect(representative).toHaveValue('Sam Rider');
}

function enterDate(label: string, iso: string) {
  const group = screen.getByRole('group', { name: label });
  const [year, month, day] = iso.split('-');
  for (const [name, value] of [['month', month], ['day', day], ['year', year]]) {
    const segment = within(group).getByRole('spinbutton', { name: new RegExp(name, 'i') });
    act(() => segment.focus());
    for (const digit of value) fireEvent(segment, new InputEvent('beforeinput', {
      data: digit, inputType: 'insertText', bubbles: true, cancelable: true,
    }));
  }
}

describe('localized leave dialogs preserve financial HTTP contracts', () => {
  beforeEach(() => {
    savedLanguage = localStorage.getItem(APP_LANGUAGE_STORAGE_KEY);
    vi.stubGlobal('ResizeObserver', class {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    });
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 9, 10, 12, 0, 0));
    installReadResponses();
  });

  afterEach(async () => {
    clients.splice(0).forEach(client => client.clear());
    if (savedLanguage === null) localStorage.removeItem(APP_LANGUAGE_STORAGE_KEY);
    else localStorage.setItem(APP_LANGUAGE_STORAGE_KEY, savedLanguage);
    vi.useRealTimers();
    vi.unstubAllGlobals();
    await i18n.changeLanguage('ar');
  });

  it.each([
    ['approveRequest', 'approve_leave_request'],
    ['rejectRequest', 'reject_leave_request'],
    ['cancelRequest', 'cancel_leave_request'],
  ] as const)('%s reaches its RPC with unchanged request identifiers and notes', async (action, rpcName) => {
    const writes: Array<{ path: string | null; body: unknown }> = [];
    server.use(http.post('*/api/data', async ({ request }) => {
      writes.push({ path: new URL(request.url).searchParams.get('path'), body: await request.json() });
      return new HttpResponse(null, { status: 204 });
    }));
    await leaveService[action]('original-request-id', 'Reviewed');
    expect(writes).toEqual([{
      path: `/rest/v1/rpc/${rpcName}`,
      body: { p_request_id: 'original-request-id', p_note: 'Reviewed' },
    }]);
  });

  it.each([
    ['en', 'New leave request', 'ltr', 'Cancel'],
    ['ar', 'طلب إجازة جديد', 'rtl', 'إلغاء'],
  ] as const)('uses %s dialog names, direction and localized leave type names', async (language, title, direction, cancel) => {
    await setLanguage(language);
    const onOpenChange = vi.fn();
    renderDialog(<LeaveRequestDialog open onOpenChange={onOpenChange} onCreated={vi.fn()} policy={null} balances={[balance]} />);
    const dialog = await screen.findByRole('dialog', { name: title });
    expect(dialog).toHaveAttribute('dir', direction);
    await chooseEmployeeAndType(language);
    if (language === 'en') expect(dialog.textContent).not.toMatch(/[\u0600-\u06ff]/u);
    fireEvent.click(within(dialog).getByRole('button', { name: cancel }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('records English annual leave with unchanged identifiers, ISO dates, deducted days and flight details', async () => {
    await setLanguage('en');
    const writes: Array<{ path: string | null; body: unknown }> = [];
    server.use(http.post('*/api/data', async ({ request }) => {
      writes.push({ path: new URL(request.url).searchParams.get('path'), body: await request.json() });
      return new HttpResponse(null, { status: 201 });
    }));
    const onCreated = vi.fn();
    const onOpenChange = vi.fn();
    renderDialog(<LeaveRequestDialog open onOpenChange={onOpenChange} onCreated={onCreated} policy={null} balances={[balance]} />);
    await chooseEmployeeAndType('en');
    enterDate('From', '2026-10-11');
    enterDate('To', '2026-10-13');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Request a flight ticket with leave' }));
    fireEvent.change(screen.getByLabelText('Flight ticket notes'), { target: { value: 'Jeddah return' } });
    // A ticket implies travel: the traveller box follows it, and the visa fields open.
    expect(screen.getByRole('checkbox', { name: 'Travelling abroad (exit/re-entry)' })).toBeChecked();
    fireEvent.change(screen.getByLabelText('Exit/re-entry visa number'), { target: { value: 'ER-1' } });
    enterDate('Visa expiry date', '2026-10-12');
    expect(screen.getByText('The visa expires before the expected return (2026-10-14)')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Reason (optional)'), { target: { value: 'Family visit' } });
    const save = screen.getByRole('button', { name: 'Record request' });
    expect(save).toBeEnabled();
    fireEvent.click(save);
    await waitFor(() => expect(onCreated).toHaveBeenCalledOnce());
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(writes).toEqual([{
      path: '/rest/v1/leave_requests',
      body: {
        employee_id: employeeId, leave_type_id: leaveTypeId,
        start_date: '2026-10-11', end_date: '2026-10-13', calendar_days: 3,
        holiday_extension_days: 0, deducted_days: 3,
        reason: '[تذكرة طيران: مطلوبة] (ملاحظة التذكرة: Jeddah return) Family visit',
        includes_flight_ticket: true, flight_ticket_status: 'requested',
        flight_ticket_notes: 'Jeddah return', flight_ticket_issued_at: null,
        is_travel: true, exit_reentry_visa_no: 'ER-1', exit_reentry_visa_expiry: '2026-10-12',
      },
    }]);
  });

  it('sends no visa when the traveller box is unticked after choosing a ticket', async () => {
    await setLanguage('en');
    const writes: Array<{ path: string | null; body: unknown }> = [];
    server.use(http.post('*/api/data', async ({ request }) => {
      writes.push({ path: new URL(request.url).searchParams.get('path'), body: await request.json() });
      return new HttpResponse(null, { status: 201 });
    }));
    const onCreated = vi.fn();
    renderDialog(<LeaveRequestDialog open onOpenChange={vi.fn()} onCreated={onCreated} policy={null} balances={[balance]} />);
    await chooseEmployeeAndType('en');
    enterDate('From', '2026-10-11');
    enterDate('To', '2026-10-13');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Request a flight ticket with leave' }));
    fireEvent.change(screen.getByLabelText('Exit/re-entry visa number'), { target: { value: 'ER-1' } });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Travelling abroad (exit/re-entry)' }));
    expect(screen.queryByLabelText('Exit/re-entry visa number')).not.toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Request a flight ticket with leave' })).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Record request' }));
    await waitFor(() => expect(onCreated).toHaveBeenCalledOnce());
    expect(writes[0]?.body).toMatchObject({
      includes_flight_ticket: true, is_travel: false, exit_reentry_visa_no: null, exit_reentry_visa_expiry: null,
    });
  });

  it.each([false, true])('blocks recording when holiday data fails, including stale cached holidays: %s', async withStaleHolidays => {
    await setLanguage('en');
    let failHolidayRead = true;
    installReadResponses(() => failHolidayRead
      ? HttpResponse.json({ message: 'Holiday calendar unavailable' }, { status: 500 })
      : HttpResponse.json([{ id: 'holiday', name_ar: 'عطلة', start_date: '2026-10-12', end_date: '2026-10-12', is_active: true }]));
    const writes: unknown[] = [];
    server.use(http.post('*/api/data', async ({ request }) => {
      writes.push(await request.json());
      return new HttpResponse(null, { status: 201 });
    }));
    renderDialog(<LeaveRequestDialog open onOpenChange={vi.fn()} onCreated={vi.fn()} policy={null} balances={[balance]} />, withStaleHolidays);
    await chooseEmployeeAndType('en');
    enterDate('From', '2026-10-11');
    enterDate('To', '2026-10-13');

    const error = await screen.findByRole('alert');
    expect(error).toHaveTextContent('Unable to load leave request data');
    expect(screen.getByRole('button', { name: 'Record request' })).toBeDisabled();
    expect(writes).toEqual([]);

    failHolidayRead = false;
    fireEvent.click(within(error).getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Record request' })).toBeEnabled();
    expect(screen.getByText('Holidays not deducted').parentElement).toHaveTextContent('−1');
    expect(screen.getByText('Deducted from balance').parentElement).toHaveTextContent('2');
    expect(writes).toEqual([]);
  });

  it('blocks recording while the holiday calendar is still loading', async () => {
    await setLanguage('en');
    let release!: () => void;
    const heldResponse = new Promise<void>(resolve => { release = resolve; });
    let holidayRequested = false;
    installReadResponses(async () => {
      holidayRequested = true;
      await heldResponse;
      return HttpResponse.json([]);
    });
    const writes: unknown[] = [];
    server.use(http.post('*/api/data', async ({ request }) => {
      writes.push(await request.json());
      return new HttpResponse(null, { status: 201 });
    }));
    renderDialog(<LeaveRequestDialog open onOpenChange={vi.fn()} onCreated={vi.fn()} policy={null} balances={[balance]} />);
    try {
      await chooseEmployeeAndType('en');
      enterDate('From', '2026-10-11');
      enterDate('To', '2026-10-13');
      await waitFor(() => expect(holidayRequested).toBe(true));
      expect(screen.getByRole('button', { name: 'Record request' })).toBeDisabled();
      expect(screen.getByRole('dialog', { name: 'New leave request' })).toHaveAttribute('aria-busy', 'true');
      expect(writes).toEqual([]);
    } finally { release(); }
    await waitFor(() => expect(screen.getByRole('button', { name: 'Record request' })).toBeEnabled());
  });

  it.each(['loading', 'error'] as const)('blocks recording when parent balance or policy context is %s', async state => {
    await setLanguage('en');
    const writes: unknown[] = [];
    server.use(http.post('*/api/data', async ({ request }) => {
      writes.push(await request.json());
      return new HttpResponse(null, { status: 201 });
    }));
    const onRetryContext = vi.fn();
    renderDialog(<LeaveRequestDialog open onOpenChange={vi.fn()} onCreated={vi.fn()}
      policy={null} balances={[balance]} contextLoading={state === 'loading'}
      contextError={state === 'error' ? new Error('Policy unavailable') : undefined}
      onRetryContext={onRetryContext} />);
    await chooseEmployeeAndType('en');
    enterDate('From', '2026-10-11');
    enterDate('To', '2026-10-13');
    const save = screen.getByRole('button', { name: 'Record request' });
    expect(save).toBeDisabled();
    fireEvent.click(save);
    if (state === 'error') {
      const error = await screen.findByRole('alert');
      expect(error).toHaveTextContent('Unable to load leave request data');
      fireEvent.click(within(error).getByRole('button', { name: 'Retry' }));
      expect(onRetryContext).toHaveBeenCalledOnce();
    } else {
      expect(screen.getByRole('dialog', { name: 'New leave request' })).toHaveAttribute('aria-busy', 'true');
    }
    expect(writes).toEqual([]);
  });

  it.each([
    ['en', 'Settle leave balance', 'ltr', 'Last monthly salary (SAR)', 'Complete settlement'],
    ['ar', 'تصفية رصيد الإجازات', 'rtl', 'آخر راتب شهري (ر.س)', 'تنفيذ التصفية'],
  ] as const)('settles a negative balance in %s with the same employee and daily wage', async (language, title, direction, salary, submit) => {
    await setLanguage(language);
    const writes: Array<{ path: string | null; body: unknown }> = [];
    server.use(http.post('*/api/data', async ({ request }) => {
      writes.push({ path: new URL(request.url).searchParams.get('path'), body: await request.json() });
      return HttpResponse.json(-250);
    }));
    const onSettled = vi.fn();
    const onClose = vi.fn();
    renderDialog(<LeaveSettlementDialog balance={{ ...balance, settled_days: -2.5, available_days: -2.5 }} onSettled={onSettled} onClose={onClose} />);
    const dialog = await screen.findByRole('dialog', { name: title });
    expect(dialog).toHaveAttribute('dir', direction);
    if (language === 'en') {
      expect(dialog).toHaveTextContent('The balance is negative. The resulting amount is deducted from the employee’s entitlements and is not paid to them.');
      expect(dialog.textContent).not.toMatch(/[\u0600-\u06ff]/u);
    }
    fireEvent.change(screen.getByRole('spinbutton', { name: salary }), { target: { value: '3000' } });
    fireEvent.click(screen.getByRole('button', { name: submit }));
    await waitFor(() => expect(onSettled).toHaveBeenCalledOnce());
    expect(onClose).toHaveBeenCalledOnce();
    expect(writes).toEqual([{
      path: '/rest/v1/rpc/settle_leave_balance',
      body: { p_employee_id: employeeId, p_daily_wage: 100, p_note: null },
    }]);
  });
});
