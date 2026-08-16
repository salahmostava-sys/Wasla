import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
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

describe('PendingAttendanceRequestsBanner', () => {
  beforeEach(() => {
    telegramMocks.getTelegramRiderRequests.mockReset();
    telegramMocks.resolveTelegramRiderRequest.mockReset();
    telegramMocks.getTelegramRequestPhoto.mockReset();
  });

  it('keeps the attendance requests section visible when there are no pending requests', async () => {
    telegramMocks.getTelegramRiderRequests.mockResolvedValue([]);

    render(<PendingAttendanceRequestsBanner canEdit={true} />);

    expect(await screen.findByRole('heading', { name: 'طلبات الحضور والانصراف' })).toBeInTheDocument();
    expect(screen.getByText('لا توجد طلبات حضور أو انصراف معلّقة حالياً.')).toBeInTheDocument();
  });

  it('shows a loading state while attendance requests are being fetched', () => {
    telegramMocks.getTelegramRiderRequests.mockReturnValue(new Promise(() => undefined));

    render(<PendingAttendanceRequestsBanner canEdit={true} />);

    expect(screen.getByRole('status', { name: 'جارٍ تحميل طلبات الحضور والانصراف' })).toBeInTheDocument();
  });

  it('shows a retry action when attendance requests cannot be loaded', async () => {
    telegramMocks.getTelegramRiderRequests
      .mockRejectedValueOnce(new Error('network unavailable'))
      .mockResolvedValueOnce([]);

    render(<PendingAttendanceRequestsBanner canEdit={true} />);

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('تعذر تحميل طلبات الحضور والانصراف.');
    });
    fireEvent.click(screen.getByRole('button', { name: 'إعادة المحاولة' }));

    expect(await screen.findByText('لا توجد طلبات حضور أو انصراف معلّقة حالياً.')).toBeInTheDocument();
  });
});
