import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import TelegramSettingsContent from './TelegramSettingsContent';
import { DEFAULT_RIDER_TEMPLATE } from '@services/telegramService';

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

describe('TelegramSettingsContent', () => {
  it('renders primary settings and a partial error when statistics fail', async () => {
    getSettings.mockResolvedValue({ bot_token: '', bot_token_configured: false, admin_group_id: '-100987654', rider_message_template: '', enabled: true });
    getStats.mockRejectedValue(new Error('Statistics unavailable'));
    render(<TelegramSettingsContent />);
    // The default form state is disabled, so a checked switch proves the loaded settings were applied.
    await waitFor(() => expect(screen.getByRole('switch')).toBeChecked());
    expect(screen.getByRole('alert')).toHaveTextContent('تم تحميل الإعدادات، لكن تعذر تحميل الإحصاءات.');
  });

  it('blocks saving defaults after primary settings fail and enables saving only after Retry succeeds', async () => {
    getSettings.mockReset().mockRejectedValueOnce(new Error('settings unavailable'))
      .mockResolvedValueOnce({ bot_token: '', bot_token_configured: false, admin_group_id: '-100987654', rider_message_template: DEFAULT_RIDER_TEMPLATE, enabled: true });
    getStats.mockReset().mockResolvedValue({ pending_rider_requests: 0 });
    render(<TelegramSettingsContent />);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('تعذر تحميل إعدادات تليجرام');
    fireEvent.click(screen.getByRole('tab', { name: 'إعدادات البوت والقوالب' }));
    const save = screen.getByRole('button', { name: 'حفظ التغييرات والقالب' });
    expect(save).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'إعادة المحاولة' }));
    await waitFor(() => expect(screen.queryByText('تعذر تحميل إعدادات تليجرام')).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByRole('button', { name: 'حفظ التغييرات والقالب' })).toBeEnabled());
    expect(getSettings).toHaveBeenCalledTimes(2);
  });

  describe('saving a new bot token', () => {
    const NEW_TOKEN = `123456789:${'A'.repeat(35)}`;
    const loaded = { bot_token: '', bot_token_configured: false, admin_group_id: '-100987654', rider_message_template: DEFAULT_RIDER_TEMPLATE, enabled: true };

    async function typeTokenAndSave() {
      render(<TelegramSettingsContent />);
      await waitFor(() => expect(screen.getByRole('switch')).toBeChecked());
      fireEvent.click(screen.getByRole('tab', { name: 'إعدادات البوت والقوالب' }));
      const tokenInput = screen.getByPlaceholderText('مثال: 123456789:ABCdefGHIjklMNOpqrsTUVwxyZ');
      fireEvent.change(tokenInput, { target: { value: `  ${NEW_TOKEN}  ` } });
      // The save chains several awaited calls; let them settle inside act.
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'حفظ التغييرات والقالب' }));
      });
      return tokenInput;
    }

    beforeEach(() => {
      getSettings.mockReset().mockResolvedValue(loaded);
      getStats.mockReset().mockResolvedValue({ pending_rider_requests: 0 });
      updateSettings.mockReset().mockResolvedValue({ ...loaded, bot_token_configured: true });
      saveBotToken.mockReset().mockResolvedValue({ roles: [] });
    });

    it('stores the token through save_bot_token for the rider bot, then saves the other settings', async () => {
      const tokenInput = await typeTokenAndSave();

      await waitFor(() => expect(updateSettings).toHaveBeenCalledTimes(1));
      expect(saveBotToken).toHaveBeenCalledWith('rider', NEW_TOKEN);
      expect(saveBotToken.mock.invocationCallOrder[0]).toBeLessThan(updateSettings.mock.invocationCallOrder[0] ?? 0);
      await waitFor(() => expect(tokenInput).toHaveValue(''));
      // Saving refreshes the statistics; let that settle inside the test.
      await waitFor(() => expect(getStats).toHaveBeenCalledTimes(2));
      await waitFor(() => expect(screen.getByRole('button', { name: 'حفظ التغييرات والقالب' })).toBeEnabled());
    });

    it('does not save the other settings when storing the token fails', async () => {
      saveBotToken.mockRejectedValue(new Error('token rejected'));
      const tokenInput = await typeTokenAndSave();

      await waitFor(() => expect(saveBotToken).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(screen.getByRole('button', { name: 'حفظ التغييرات والقالب' })).toBeEnabled());
      expect(updateSettings).not.toHaveBeenCalled();
      expect(tokenInput).toHaveValue(`  ${NEW_TOKEN}  `);
    });

    it('does not call save_bot_token when the token field is left blank', async () => {
      render(<TelegramSettingsContent />);
      await waitFor(() => expect(screen.getByRole('switch')).toBeChecked());
      fireEvent.click(screen.getByRole('tab', { name: 'إعدادات البوت والقوالب' }));
      fireEvent.click(screen.getByRole('button', { name: 'حفظ التغييرات والقالب' }));

      await waitFor(() => expect(updateSettings).toHaveBeenCalledTimes(1));
      expect(saveBotToken).not.toHaveBeenCalled();
    });
  });
});
