import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import TelegramSettingsContent from './TelegramSettingsContent';
import { DEFAULT_RIDER_TEMPLATE } from '@services/telegramService';

const { getSettings, getStats } = vi.hoisted(() => ({
  getSettings: vi.fn(),
  getStats: vi.fn(),
}));
vi.mock('@services/telegramService', async (importOriginal) => ({
  ...await importOriginal<typeof import('@services/telegramService')>(),
  getTelegramSettings: getSettings,
  getTelegramDashboardStats: getStats,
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
});
