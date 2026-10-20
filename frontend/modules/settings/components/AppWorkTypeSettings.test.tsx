import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@app/i18n';
import { AppWorkTypeSettings } from './AppWorkTypeSettings';

const mocks = vi.hoisted(() => ({
  deleteRule: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock('@services/hybridRuleService', () => ({
  hybridRuleService: {
    delete: mocks.deleteRule,
    upsert: vi.fn(),
    getByAppId: vi.fn().mockResolvedValue(null),
  },
}));
vi.mock('@shared/components/ui/sonner', () => ({
  toast: { success: mocks.toastSuccess, error: mocks.toastError },
}));

describe('AppWorkTypeSettings hybrid rule removal', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await i18n.changeLanguage('ar');
  });

  it('surfaces a failed hybrid rule delete instead of reporting success', async () => {
    mocks.deleteRule.mockRejectedValue(new Error('delete failed'));
    const onWorkTypeChange = vi.fn().mockResolvedValue(undefined);
    render(<AppWorkTypeSettings appId="app-1" appName="جاهز" currentWorkType="orders" onWorkTypeChange={onWorkTypeChange} />);

    fireEvent.click(screen.getByRole('button', { name: i18n.t('saveSettings') }));

    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith(i18n.t('errorSaving'), { description: 'delete failed' }));
    expect(mocks.deleteRule).toHaveBeenCalledWith('app-1');
    expect(mocks.toastSuccess).not.toHaveBeenCalled();
  });

  it('reports success when the rule delete succeeds (including when no rule existed)', async () => {
    mocks.deleteRule.mockResolvedValue(undefined);
    render(<AppWorkTypeSettings appId="app-1" appName="جاهز" currentWorkType="shift" onWorkTypeChange={vi.fn().mockResolvedValue(undefined)} />);

    fireEvent.click(screen.getByRole('button', { name: i18n.t('saveSettings') }));

    await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalledWith(i18n.t('settingsSavedSuccessfully')));
    expect(mocks.toastError).not.toHaveBeenCalled();
  });
});
