import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@app/i18n';
import ProjectSettings from './ProjectSettings';

const { importTableRows } = vi.hoisted(() => ({ importTableRows: vi.fn() }));

vi.mock('@app/providers/LanguageContext', () => ({ useLanguage: () => ({ isRTL: true }) }));
vi.mock('@app/providers/ThemeContext', () => ({ useTheme: () => ({ isDark: false, toggleTheme: vi.fn() }) }));
vi.mock('@app/providers/SystemSettingsContext', () => ({ useSystemSettings: () => ({ settings: null, refresh: vi.fn() }) }));
vi.mock('@app/providers/AuthContext', () => ({ useAuth: () => ({ user: { id: 'admin-1' } }) }));
vi.mock('@shared/hooks/usePermissions', () => ({
  usePermissions: () => ({ permissions: { can_view: true, can_edit: true, can_delete: true } }),
}));
vi.mock('@services/settingsHubService', () => ({
  BACKUP_TABLES: ['employees'],
  settingsHubService: { importTableRows },
}));
vi.mock('@shared/components/ui/sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

function chooseBackupFile() {
  const file = new File([JSON.stringify({ employees: [{ id: 'emp-1' }] })], 'backup.json', { type: 'application/json' });
  fireEvent.change(screen.getByLabelText('اختيار ملف نسخة احتياطية'), { target: { files: [file] } });
}

describe('ProjectSettings backup restore', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('ar');
    importTableRows.mockReset().mockResolvedValue(1);
  });

  it('U-M1 confirms a restore in the app dialog instead of window.confirm', async () => {
    const confirmSpy = vi.spyOn(globalThis, 'confirm');
    render(<ProjectSettings />);

    chooseBackupFile();
    const dialog = await screen.findByRole('alertdialog', { name: i18n.t('confirmRestoreTitle') });
    expect(importTableRows).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole('button', { name: i18n.t('cancel') }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(importTableRows).not.toHaveBeenCalled();

    chooseBackupFile();
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: i18n.t('confirmRestoreAction') }));
    await waitFor(() => expect(importTableRows).toHaveBeenCalledWith('employees', [{ id: 'emp-1' }]));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(confirmSpy).not.toHaveBeenCalled();
    confirmSpy.mockRestore();
  });
});
