import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@app/i18n';
import { APP_LANGUAGE_STORAGE_KEY } from '@app/i18n/language';
import { LanguageProvider } from '@app/providers/LanguageContext';
import type { TelegramRiderRequestItem } from '@services/telegramService';
import { ServerFunctionError } from '@services/serverFunction';
import PendingAttendanceRequestsBanner from './PendingAttendanceRequestsBanner';

const telegramMocks = vi.hoisted(() => ({
  getTelegramRiderRequests: vi.fn(),
  resolveTelegramRiderRequest: vi.fn(),
  getTelegramRequestPhoto: vi.fn(),
}));

vi.mock('@services/telegramService', () => telegramMocks);

vi.mock('@shared/hooks/use-toast', () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

const setLanguage = async (language: 'ar' | 'en') => {
  localStorage.setItem(APP_LANGUAGE_STORAGE_KEY, language);
  await i18n.changeLanguage(language);
};

const renderBanner = (props: Partial<React.ComponentProps<typeof PendingAttendanceRequestsBanner>> = {}) => render(
  <LanguageProvider>
    <PendingAttendanceRequestsBanner canEdit={true} {...props} />
  </LanguageProvider>,
);

const attendanceRequest = (
  id: string,
  requestType: TelegramRiderRequestItem['request_type'] = 'check_in',
): TelegramRiderRequestItem => ({
  id,
  employee_id: 'employee-1',
  vehicle_id: null,
  request_type: requestType,
  status: 'pending',
  requested_date: '2026-08-17',
  description: 'طلب حضور',
  new_iban: null,
  telegram_chat_id: '123',
  telegram_message_id: 456,
  telegram_photo_file_id: 'photo-1',
  resolution_note: null,
  created_at: '2026-08-17T08:00:00.000Z',
  employees: {
    name: 'أحمد محمد',
    phone_number: null,
    telegram_username: null,
  },
});

describe('PendingAttendanceRequestsBanner', () => {
  beforeEach(async () => {
    await setLanguage('ar');
    telegramMocks.getTelegramRiderRequests.mockReset();
    telegramMocks.resolveTelegramRiderRequest.mockReset();
    telegramMocks.getTelegramRequestPhoto.mockReset();
  });

  afterAll(async () => {
    await setLanguage('ar');
  });

  it('keeps a toolbar trigger visible and opens the requests drawer on demand', async () => {
    telegramMocks.getTelegramRiderRequests.mockResolvedValue([]);

    renderBanner();

    const trigger = await screen.findByRole('button', {
      name: 'طلبات الحضور والانصراف، 0 بانتظار الاعتماد',
    });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');
    expect(screen.queryByRole('heading', { name: 'طلبات الحضور والانصراف' })).not.toBeInTheDocument();

    fireEvent.click(trigger);

    expect(await screen.findByRole('heading', { name: 'طلبات الحضور والانصراف' })).toBeInTheDocument();
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('لا توجد طلبات حضور أو انصراف معلّقة حالياً.')).toBeInTheDocument();

    expect(screen.getByRole('dialog')).toHaveAttribute('dir', 'rtl');
    fireEvent.click(screen.getByRole('button', { name: 'إغلاق' }));

    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: 'طلبات الحضور والانصراف' })).not.toBeInTheDocument();
    });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });

  it('shows a loading state while attendance requests are being fetched', () => {
    telegramMocks.getTelegramRiderRequests.mockReturnValue(new Promise(() => undefined));

    renderBanner();
    fireEvent.click(screen.getByRole('button', { name: /طلبات الحضور والانصراف/ }));

    expect(screen.getByRole('status', { name: 'جارٍ تحميل طلبات الحضور والانصراف…' })).toBeInTheDocument();
  });

  it('shows a retry action when attendance requests cannot be loaded', async () => {
    telegramMocks.getTelegramRiderRequests
      .mockRejectedValueOnce(new Error('network unavailable'))
      .mockResolvedValueOnce([]);

    renderBanner();
    fireEvent.click(screen.getByRole('button', { name: /طلبات الحضور والانصراف/ }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('تعذر تحميل طلبات الحضور والانصراف.');
    });
    fireEvent.click(screen.getByRole('button', { name: 'إعادة المحاولة' }));

    expect(await screen.findByText('لا توجد طلبات حضور أو انصراف معلّقة حالياً.')).toBeInTheDocument();
  });

  it('renders translated LTR drawer controls in English', async () => {
    await setLanguage('en');
    telegramMocks.getTelegramRiderRequests.mockResolvedValue([]);

    renderBanner();

    const trigger = await screen.findByRole('button', {
      name: 'Attendance requests, 0 pending',
    });
    fireEvent.click(trigger);

    expect(await screen.findByRole('heading', { name: 'Attendance requests' })).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toHaveAttribute('dir', 'ltr');
    expect(screen.getByText('There are no pending attendance requests.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument();
  });

  it('includes the current pending count in the accessible trigger name', async () => {
    await setLanguage('en');
    telegramMocks.getTelegramRiderRequests.mockResolvedValue([
      attendanceRequest('request-1'),
      attendanceRequest('request-2', 'check_out'),
      attendanceRequest('request-3', 'attendance_correction'),
      attendanceRequest('request-4'),
    ]);

    renderBanner();

    expect(await screen.findByRole('button', {
      name: 'Attendance requests, 4 pending',
    })).toBeInTheDocument();
  });

  it.each([
    ['approve', 'اعتماد'],
    ['reject', 'رفض'],
  ] as const)('keeps the %s request action connected to the existing resolver', async (decision, label) => {
    telegramMocks.getTelegramRiderRequests
      .mockResolvedValueOnce([attendanceRequest('request-1')])
      .mockResolvedValue([]);
    telegramMocks.resolveTelegramRiderRequest.mockResolvedValue({ success: true, status: 'resolved' });
    const onAttendanceChanged = vi.fn();

    renderBanner({ onAttendanceChanged });
    fireEvent.click(await screen.findByRole('button', { name: /1 بانتظار الاعتماد/ }));
    fireEvent.click(screen.getByRole('button', { name: label }));

    await waitFor(() => {
      expect(telegramMocks.resolveTelegramRiderRequest).toHaveBeenCalledWith('request-1', decision);
      expect(onAttendanceChanged).toHaveBeenCalledTimes(1);
    });
  });

  it('keeps photo preview behavior available from the drawer', async () => {
    telegramMocks.getTelegramRiderRequests.mockResolvedValue([attendanceRequest('request-1')]);
    telegramMocks.getTelegramRequestPhoto.mockResolvedValue({
      data_url: 'data:image/png;base64,cGhvdG8=',
    });

    renderBanner();
    fireEvent.click(await screen.findByRole('button', { name: /1 بانتظار الاعتماد/ }));
    fireEvent.click(screen.getByRole('button', { name: 'عرض الصورة' }));

    expect(await screen.findByRole('img', { name: 'إثبات حضور أحمد محمد' })).toBeInTheDocument();
  });

  it('ignores a late photo response for a request that is no longer the one being previewed', async () => {
    const second = attendanceRequest('request-2');
    second.employees = { name: 'خالد علي', phone_number: null, telegram_username: null };
    telegramMocks.getTelegramRiderRequests.mockResolvedValue([attendanceRequest('request-1'), second]);
    let resolveFirst: (value: { data_url: string }) => void = () => {};
    telegramMocks.getTelegramRequestPhoto.mockImplementation((id: string) => (
      id === 'request-1'
        ? new Promise((resolve) => { resolveFirst = resolve; })
        : Promise.resolve({ data_url: 'data:image/png;base64,Ym9i' })
    ));

    renderBanner();
    fireEvent.click(await screen.findByRole('button', { name: /2 بانتظار الاعتماد/ }));
    const photoButtons = screen.getAllByRole('button', { name: 'عرض الصورة', hidden: true });
    fireEvent.click(photoButtons[0]);
    fireEvent.click(photoButtons[1]);
    expect(await screen.findByRole('img', { name: 'إثبات حضور خالد علي' })).toHaveAttribute('src', 'data:image/png;base64,Ym9i');

    resolveFirst({ data_url: 'data:image/png;base64,YWxpY2U=' });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(screen.getByRole('img', { name: 'إثبات حضور خالد علي' })).toHaveAttribute('src', 'data:image/png;base64,Ym9i');
  });

  it('hides itself without retrying on focus when the Telegram server refuses (403)', async () => {
    telegramMocks.getTelegramRiderRequests.mockRejectedValue(
      new ServerFunctionError('You do not have permission to use this Telegram action', 403),
    );

    const { container } = renderBanner();

    await waitFor(() => expect(telegramMocks.getTelegramRiderRequests).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(container).toBeEmptyDOMElement());
    expect(screen.queryByText(/permission/i)).not.toBeInTheDocument();

    fireEvent.focus(window);
    expect(telegramMocks.getTelegramRiderRequests).toHaveBeenCalledTimes(1);
  });
});
