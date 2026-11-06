import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import TelegramSettingsContent from './TelegramSettingsContent';
import { DEFAULT_RIDER_TEMPLATE } from '@services/telegramService';
import { createQueryClientWrapper } from '@shared/test/authedQuerySetup';

const { getSettings, getStats, updateSettings, saveBotToken } = vi.hoisted(() => ({
  getSettings: vi.fn(),
  getStats: vi.fn(),
  updateSettings: vi.fn(),
  saveBotToken: vi.fn(),
}));
vi.mock('@services/telegramService', async (importOriginal) => ({
  ...await importOriginal<typeof import('@services/telegramService')>(),
  getTelegramSettings: getSettings,
  getTelegramDashboardStats: getStats,
  updateTelegramSettings: updateSettings,
  saveTelegramBotToken: saveBotToken,
}));
vi.mock('@shared/hooks/usePermissions', () => ({ usePermissions: () => ({ permissions: { can_edit: true } }) }));
vi.mock('@app/providers/LanguageContext', () => ({ useLanguage: () => ({ isRTL: true }) }));
vi.mock('./TelegramBotRolesPanel', () => ({ default: () => <div>Bot roles</div> }));
vi.mock('@app/providers/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user-1' }, session: { access_token: 'token' } }),
}));
vi.mock('@shared/hooks/useAuthQueryGate', () => ({
  useAuthQueryGate: () => ({ userId: 'user-1', authReady: true, enabled: true }),
  authQueryUserId: (id: string) => id,
}));

/** Each render gets its own query cache, as a fresh page load would. */
const renderContent = () => render(<TelegramSettingsContent />, { wrapper: createQueryClientWrapper() });

describe('TelegramSettingsContent', () => {
  it('renders primary settings and a partial error when statistics fail', async () => {
    getSettings.mockResolvedValue({ bot_token: '', bot_token_configured: false, admin_group_id: '-100987654', rider_message_template: '', enabled: true });
    getStats.mockRejectedValue(new Error('Statistics unavailable'));
    renderContent();
    // The default form state is disabled, so a checked switch proves the loaded settings were applied.
    await waitFor(() => expect(screen.getByRole('switch')).toBeChecked());
    expect(screen.getAllByRole('alert').some((alert) => alert.textContent?.includes('تم تحميل الإعدادات، لكن تعذر تحميل الإحصاءات.'))).toBe(true);
  });

  it('blocks saving defaults after primary settings fail and enables saving only after Retry succeeds', async () => {
    getSettings.mockReset().mockRejectedValueOnce(new Error('settings unavailable'))
      .mockResolvedValueOnce({ bot_token: '', bot_token_configured: false, admin_group_id: '-100987654', rider_message_template: DEFAULT_RIDER_TEMPLATE, enabled: true });
    getStats.mockReset().mockResolvedValue({ pending_rider_requests: 0 });
    renderContent();
    expect(await screen.findByText('تعذر تحميل إعدادات تليجرام')).toBeInTheDocument();
    const save = screen.getByRole('button', { name: 'حفظ التغييرات والقالب' });
    expect(save).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'إعادة المحاولة' }));
    await waitFor(() => expect(screen.queryByText('تعذر تحميل إعدادات تليجرام')).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByRole('button', { name: 'حفظ التغييرات والقالب' })).toBeEnabled());
    expect(getSettings).toHaveBeenCalledTimes(2);
  });

  describe('bots and setup tab', () => {
    const loaded = { bot_token: '', bot_token_configured: true, admin_group_id: '-100987654', rider_message_template: DEFAULT_RIDER_TEMPLATE, enabled: true };

    beforeEach(() => {
      getSettings.mockReset().mockResolvedValue(loaded);
      getStats.mockReset().mockResolvedValue({ pending_rider_requests: 0 });
      updateSettings.mockReset().mockResolvedValue(loaded);
      saveBotToken.mockReset();
    });

    it('opens on the bot setup with the shared settings below it, and no second token field', async () => {
      renderContent();
      await waitFor(() => expect(screen.getByRole('switch')).toBeChecked());

      expect(screen.getByRole('tab', { name: 'البوتات والإعداد' })).toHaveAttribute('aria-selected', 'true');
      expect(screen.getByText('Bot roles')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'حفظ التغييرات والقالب' })).toBeInTheDocument();
      expect(screen.queryByPlaceholderText('مثال: 123456789:ABCdefGHIjklMNOpqrsTUVwxyZ')).not.toBeInTheDocument();
      expect(screen.queryByRole('tab', { name: 'إعدادات البوت والقوالب' })).not.toBeInTheDocument();
    });

    it('saves the shared settings without ever sending a token', async () => {
      renderContent();
      await waitFor(() => expect(screen.getByRole('switch')).toBeChecked());
      act(() => {
        fireEvent.click(screen.getByRole('button', { name: 'حفظ التغييرات والقالب' }));
      });

      await waitFor(() => expect(updateSettings).toHaveBeenCalledTimes(1));
      expect(saveBotToken).not.toHaveBeenCalled();
    });

    it('shows operations alerts and executive access together on one tab', async () => {
      renderContent();
      await waitFor(() => expect(screen.getByRole('switch')).toBeChecked());
      fireEvent.click(screen.getByRole('tab', { name: 'العمليات والإدارة' }));

      expect(await screen.findByText('العمليات والتنبيهات')).toBeInTheDocument();
      expect(screen.getByText('وصول الإدارة التنفيذية')).toBeInTheDocument();
      expect(screen.queryByRole('tab', { name: 'وصول الإدارة التنفيذية' })).not.toBeInTheDocument();
    });
  });
});

describe('TelegramSettingsContent caching', () => {
  it('reuses the loaded settings and stats when the page is opened again', async () => {
    const loaded = { bot_token: '', bot_token_configured: true, admin_group_id: '-100987654', rider_message_template: DEFAULT_RIDER_TEMPLATE, enabled: true };
    getSettings.mockReset().mockResolvedValue(loaded);
    getStats.mockReset().mockResolvedValue({ pending_rider_requests: 0 });
    const wrapper = createQueryClientWrapper();

    const first = render(<TelegramSettingsContent />, { wrapper });
    await waitFor(() => expect(screen.getByRole('switch')).toBeChecked());
    first.unmount();
    render(<TelegramSettingsContent />, { wrapper });

    expect(screen.getByRole('switch')).toBeChecked();
    expect(getSettings).toHaveBeenCalledTimes(1);
    expect(getStats).toHaveBeenCalledTimes(1);
  });
});
