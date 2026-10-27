import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ReactAriaRootProvider } from '@app/providers/ReactAriaProvider';
import { LanguageProvider } from '@app/providers/LanguageContext';
import type { TelegramRiderRequestItem } from '@services/telegramService';
import TelegramRequestsTable from './TelegramRequestsTable';

const {
  getTelegramRiderRequestsMock,
  resolveTelegramRiderRequestMock,
  getTelegramRequestPhotoMock,
  toastMock,
} = vi.hoisted(() => ({
  getTelegramRiderRequestsMock: vi.fn(),
  resolveTelegramRiderRequestMock: vi.fn(),
  getTelegramRequestPhotoMock: vi.fn(),
  toastMock: vi.fn(),
}));

vi.mock('@services/telegramService', async (importOriginal) => {
  const original = await importOriginal<typeof import('@services/telegramService')>();
  return {
    ...original,
    getTelegramRiderRequests: getTelegramRiderRequestsMock,
    resolveTelegramRiderRequest: resolveTelegramRiderRequestMock,
    getTelegramRequestPhoto: getTelegramRequestPhotoMock,
  };
});

vi.mock('@shared/hooks/use-toast', () => ({
  useToast: () => ({ toast: toastMock }),
}));

const requests: TelegramRiderRequestItem[] = [
  {
    id: 'req-1',
    employee_id: 'emp-1',
    vehicle_id: null,
    request_type: 'name_change',
    status: 'pending',
    requested_date: null,
    description: 'طلب تغيير الاسم',
    new_iban: null,
    proposed_name: 'أحمد علي الجديد',
    telegram_chat_id: '111',
    telegram_message_id: 1,
    telegram_photo_file_id: null,
    campaign_id: 'camp-1',
    resolution_note: null,
    created_at: '2026-08-01T08:00:00.000Z',
    employees: { name: 'أحمد علي', phone_number: '0500000000', telegram_username: 'ahmed' },
  },
  {
    id: 'req-2',
    employee_id: 'emp-2',
    vehicle_id: null,
    request_type: 'document_update_iqama',
    status: 'pending',
    requested_date: null,
    description: 'تحديث صورة الإقامة',
    new_iban: null,
    telegram_chat_id: '222',
    telegram_message_id: 2,
    telegram_photo_file_id: 'file-abc',
    telegram_document_mime_type: 'application/pdf',
    resolution_note: null,
    created_at: '2026-08-02T08:00:00.000Z',
    employees: { name: 'محمد حسن', phone_number: null, telegram_username: null },
  },
];

function renderTable() {
  return render(
    <MemoryRouter>
      <LanguageProvider>
        <ReactAriaRootProvider>
          <TelegramRequestsTable canEdit />
        </ReactAriaRootProvider>
      </LanguageProvider>
    </MemoryRouter>,
  );
}

describe('TelegramRequestsTable — T3 request types', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getTelegramRiderRequestsMock.mockResolvedValue(requests);
  });

  it('shows a distinct badge, the proposed value, and the campaign badge for a name_change request', async () => {
    renderTable();

    expect(await screen.findByText('تغيير اسم')).toBeInTheDocument();
    expect(screen.getByText('أحمد علي الجديد')).toBeInTheDocument();
    expect(screen.getByText('من حملة')).toBeInTheDocument();
  });

  it('provides a named refresh action that reloads the requests', async () => {
    renderTable();
    await screen.findByText('أحمد علي الجديد');
    const before = getTelegramRiderRequestsMock.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: 'تحديث طلبات المندوبين' }));
    await waitFor(() => expect(getTelegramRiderRequestsMock.mock.calls.length).toBe(before + 1));
  });

  it('opens the PDF preview link for a document_update_iqama request via getTelegramRequestPhoto', async () => {
    getTelegramRequestPhotoMock.mockResolvedValue({
      ok: true,
      content_type: 'application/pdf',
      data_url: 'data:application/pdf;base64,AAAA',
    });
    renderTable();

    expect(await screen.findByText('تحديث إقامة')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'معاينة' }));

    await waitFor(() => expect(getTelegramRequestPhotoMock).toHaveBeenCalledWith('req-2'));
    const pdfLink = await screen.findByRole('link', { name: /فتح PDF/ });
    expect(pdfLink).toHaveAttribute('href', 'data:application/pdf;base64,AAAA');
  });
});
