import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ReactAriaRootProvider } from '@app/providers/ReactAriaProvider';
import { LanguageProvider } from '@app/providers/LanguageContext';
import { APP_LANGUAGE_STORAGE_KEY } from '@app/i18n/language';
import type { TelegramDeliveryHistory } from '@services/telegramService';
import {
  TelegramOperationsPanel,
  TelegramRiderSimulatorPanel,
  TelegramSentHistoryPanel,
} from './TelegramControlCenterPanels';

const {
  getHistoryMock,
  getDetailsMock,
  getAudienceMock,
  getAlertConfigMock,
  getActorCandidatesMock,
  getActorMappingsMock,
  simulateMock,
  toastMock,
} = vi.hoisted(() => ({
  getHistoryMock: vi.fn(),
  getDetailsMock: vi.fn(),
  getAudienceMock: vi.fn(),
  getAlertConfigMock: vi.fn(),
  getActorCandidatesMock: vi.fn(),
  getActorMappingsMock: vi.fn(),
  simulateMock: vi.fn(),
  toastMock: vi.fn(),
}));

vi.mock('@services/telegramService', async (importOriginal) => {
  const original = await importOriginal<typeof import('@services/telegramService')>();
  return {
    ...original,
    getTelegramDeliveryHistory: getHistoryMock,
    getTelegramDeliveryDetails: getDetailsMock,
    getTelegramAudience: getAudienceMock,
    getTelegramAlertConfig: getAlertConfigMock,
    getTelegramActorCandidates: getActorCandidatesMock,
    getTelegramActorMappings: getActorMappingsMock,
    simulateTelegramRider: simulateMock,
  };
});

vi.mock('@shared/hooks/use-toast', () => ({ useToast: () => ({ toast: toastMock }) }));

function renderPanel(node: React.ReactNode) {
  return render(
    <MemoryRouter>
      <LanguageProvider>
        <ReactAriaRootProvider>{node}</ReactAriaRootProvider>
      </LanguageProvider>
    </MemoryRouter>,
  );
}

describe('Telegram control-center remediation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    globalThis.localStorage.setItem(APP_LANGUAGE_STORAGE_KEY, 'en');
    getHistoryMock.mockImplementation(async ({ page = 1, page_size = 25 }) => ({
      rows: [{
        id: `delivery-${page}`, bot_role: 'rider', recipient_type: 'rider', employee_id: 'rider-1',
        message_category: 'generic', delivery_source: 'test', locale: 'en', safe_preview_text: 'Safe preview',
        telegram_message_id: 10, status: 'sent', attempt_count: 1, last_error_code: null,
        created_at: '2026-08-21T12:00:00.000Z',
      }],
      page, page_size, total: 26,
    }));
    getAudienceMock.mockResolvedValue({ rows: [{ employee_id: 'rider-1', employee_name: 'Rider One' }] });
    getAlertConfigMock.mockResolvedValue({ is_enabled: true, thresholds: [30, 7, 0] });
    getActorCandidatesMock.mockResolvedValue({ rows: [] });
    getActorMappingsMock.mockResolvedValue({ rows: [] });
    getDetailsMock.mockResolvedValue({
      delivery: {
        id: 'delivery-1', bot_role: 'rider', recipient_type: 'rider', employee_id: 'rider-1',
        message_category: 'generic', delivery_source: 'test', locale: 'en', safe_preview_text: 'Safe preview',
        telegram_message_id: null, status: 'failed', attempt_count: 1, last_error_code: 'transport_error',
        created_at: '2026-08-21T12:00:00.000Z',
      },
      attempts: [{
        attempt_no: 1, status: 'failed', telegram_message_id: null, error_code: 'transport_error',
        started_at: '2026-08-21T12:00:00.000Z', completed_at: '2026-08-21T12:00:01.000Z',
      }],
    });
  });

  it('paginates server-side while retaining the active filters', async () => {
    renderPanel(<TelegramSentHistoryPanel canEdit />);
    await waitFor(() => expect(screen.getAllByText('Safe preview')).toHaveLength(2));

    fireEvent.change(screen.getByLabelText('Message type'), { target: { value: 'generic' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }));
    await waitFor(() => expect(getHistoryMock).toHaveBeenLastCalledWith(expect.objectContaining({
      page: 1, page_size: 25, category: 'generic',
    })));

    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    await waitFor(() => expect(getHistoryMock).toHaveBeenLastCalledWith(expect.objectContaining({
      page: 2, page_size: 25, category: 'generic',
    })));
    expect(screen.getByText('Page 2 of 2')).toBeInTheDocument();
  });

  it('returns to the last valid page when the final page becomes empty', async () => {
    getHistoryMock.mockImplementation(async ({ page = 1, page_size = 25 }) => ({
      rows: page === 2 ? [] : [{
        id: 'delivery-1', bot_role: 'rider', recipient_type: 'rider', employee_id: 'rider-1',
        message_category: 'generic', delivery_source: 'test', locale: 'en', safe_preview_text: 'Safe preview',
        telegram_message_id: 10, status: 'sent', attempt_count: 1, last_error_code: null,
        created_at: '2026-08-21T12:00:00.000Z',
      }],
      page, page_size, total: page === 2 ? 25 : 26,
    }));
    renderPanel(<TelegramSentHistoryPanel canEdit />);
    await waitFor(() => expect(screen.getAllByText('Safe preview')).toHaveLength(2));

    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    await waitFor(() => expect(getHistoryMock).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1 })));
    expect(screen.getByText('Page 1 of 2')).toBeInTheDocument();
  });

  it('keeps the latest filtered result when an older request resolves afterward', async () => {
    let resolveInitial: ((value: TelegramDeliveryHistory) => void) | undefined;
    const initialRequest = new Promise<TelegramDeliveryHistory>((resolve) => { resolveInitial = resolve; });
    getHistoryMock.mockImplementation(({ category, page = 1, page_size = 25 }) => {
      if (!category) return initialRequest;
      return Promise.resolve({
        rows: [{
          id: 'filtered-delivery', bot_role: 'rider', recipient_type: 'rider', employee_id: 'rider-1',
          message_category: 'generic', delivery_source: 'test', locale: 'en', safe_preview_text: 'Filtered preview',
          telegram_message_id: 11, status: 'sent', attempt_count: 1, last_error_code: null,
          created_at: '2026-08-21T13:00:00.000Z',
        }],
        page, page_size, total: 1,
      });
    });
    renderPanel(<TelegramSentHistoryPanel canEdit />);
    await waitFor(() => expect(getHistoryMock).toHaveBeenCalledTimes(1));

    fireEvent.change(screen.getByLabelText('Message type'), { target: { value: 'generic' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }));
    expect(await screen.findByText('Filtered preview')).toBeInTheDocument();

    await act(async () => {
      resolveInitial?.({
        rows: [{
          id: 'stale-delivery', bot_role: 'rider', recipient_type: 'rider', employee_id: 'rider-1',
          message_category: 'generic', delivery_source: 'test', locale: 'en', safe_preview_text: 'Stale preview',
          telegram_message_id: 10, status: 'sent', attempt_count: 1, last_error_code: null,
          created_at: '2026-08-21T12:00:00.000Z',
        }],
        page: 1, page_size: 25, total: 1,
      });
    });
    expect(screen.getByText('Filtered preview')).toBeInTheDocument();
    expect(screen.queryByText('Stale preview')).not.toBeInTheDocument();
  });

  it('localizes delivery failures instead of exposing internal error enums', async () => {
    renderPanel(<TelegramSentHistoryPanel canEdit />);
    await screen.findAllByText('Safe preview');
    fireEvent.click(screen.getByRole('button', { name: 'Details' }));

    expect(await screen.findByText(/Delivery could not be completed\. Check the audit log for details\./u)).toBeInTheDocument();
    expect(screen.queryByText(/transport_error/u)).not.toBeInTheDocument();
  });

  it('keeps a localized simulation badge, rider, and language visible with the preview', async () => {
    simulateMock.mockResolvedValue({
      simulated: true, read_only: true, locale: 'en', screen: 'salary_slip_resend', text: 'Simulation only',
      employee: { id: 'rider-1', name: 'Rider One', status: 'active' }, data_as_of: '2026-08-21T12:00:00.000Z',
    });
    renderPanel(<TelegramRiderSimulatorPanel />);

    expect(await screen.findByText('Simulation')).toBeInTheDocument();
    expect(screen.getByText('Read-only: no data changes and no Telegram messages.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Rider$/u }));
    fireEvent.click(await screen.findByRole('option', { name: 'Rider One' }));
    const screenSelector = await waitFor(() => screen.getByRole('button', { name: /Screen$/u }));
    fireEvent.click(screenSelector);
    fireEvent.click(await screen.findByRole('option', { name: 'Salary-slip resend' }));
    const previewButton = await waitFor(() => screen.getByRole('button', { name: 'Preview' }));
    fireEvent.click(previewButton);

    expect(await screen.findByText('Simulation only')).toBeInTheDocument();
    expect(screen.getByText('Rider: Rider One · Language: English')).toBeInTheDocument();
    expect(simulateMock).toHaveBeenCalledWith({ employeeId: 'rider-1', locale: 'en', screen: 'salary_slip_resend' });
  });

  it('does not allow alert settings to overwrite defaults after their initial load fails', async () => {
    getAlertConfigMock.mockRejectedValue(new Error('Alert settings unavailable'));
    renderPanel(<TelegramOperationsPanel canEdit />);

    await waitFor(() => expect(toastMock).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Alert settings unavailable', variant: 'destructive',
    })));
    expect(screen.getByRole('button', { name: 'Save alerts' })).toBeDisabled();
    expect(screen.getByRole('switch', { name: 'Operations and alerts' })).toBeDisabled();
  });
});
