import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Alert } from '@shared/lib/alertsBuilder';
import NotificationCenter from './NotificationCenter';

const alert: Alert = {
  id: 'x', type: 'insurance', entityName: 'دباب 1234', dueDate: '2026-11-01',
  daysLeft: 5, severity: 'warning', resolved: false,
};

vi.mock('@app/providers/LanguageContext', () => ({ useLanguage: () => ({ isRTL: true }) }));
vi.mock('@app/providers/AuthContext', () => ({ useAuth: () => ({ user: { id: 'user-1' } }) }));
vi.mock('@shared/hooks/useAlerts', () => ({
  useOpenAlerts: () => ({ openAlerts: [alert], isLoading: false, isFetching: false, isSuccess: true }),
}));
vi.mock('@shared/lib/logger', () => ({ logError: vi.fn() }));

const STORAGE_KEY = 'nc_dismissed_user-1';

function openCenter() {
  render(<MemoryRouter><NotificationCenter /></MemoryRouter>);
  fireEvent.click(screen.getByTitle('الإشعارات'));
}

describe('B-L5 NotificationCenter dismissed storage', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('ignores a stored non-array value instead of treating its characters as dismissed ids', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify('x'));
    openCenter();
    expect(screen.getByText('دباب 1234')).toBeInTheDocument();
  });

  it('still dismisses in-session when localStorage.setItem throws', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('quota exceeded', 'QuotaExceededError');
    });
    openCenter();
    fireEvent.click(screen.getByTitle('إخفاء'));
    expect(screen.queryByText('دباب 1234')).not.toBeInTheDocument();
    expect(screen.getByText('لا توجد تنبيهات نشطة')).toBeInTheDocument();
  });

  it('shows the same count as the alerts page on the closed bell', () => {
    render(<MemoryRouter><NotificationCenter /></MemoryRouter>);
    expect(screen.getByText('1')).toBeInTheDocument();
  });

  it('names the bell for screen readers without relying on its tooltip', () => {
    render(<MemoryRouter><NotificationCenter /></MemoryRouter>);
    expect(screen.getByRole('button', { name: 'الإشعارات' })).toHaveAttribute('aria-haspopup', 'dialog');
  });
});
