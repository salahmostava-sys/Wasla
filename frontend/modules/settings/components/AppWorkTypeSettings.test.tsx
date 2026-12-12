import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@app/i18n';
import { AppWorkTypeSettings } from './AppWorkTypeSettings';

const mocks = vi.hoisted(() => ({
  deleteRule: vi.fn(),
  updateHoursSettings: vi.fn(),
  hasAnyForApp: vi.fn(),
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
vi.mock('@services/appService', () => ({
  appService: { updateHoursSettings: mocks.updateHoursSettings },
}));
vi.mock('@services/shiftService', () => ({
  shiftService: { hasAnyForApp: mocks.hasAnyForApp },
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

describe('AppWorkTypeSettings hours-based shift', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    mocks.deleteRule.mockResolvedValue(undefined);
    mocks.updateHoursSettings.mockResolvedValue(undefined);
    mocks.hasAnyForApp.mockResolvedValue(false);
    await i18n.changeLanguage('ar');
  });

  const save = () => fireEvent.click(screen.getByRole('button', { name: i18n.t('saveSettings') }));
  const chooseHours = () => fireEvent.click(screen.getByRole('radio', { name: /دوام بالساعات/ }));

  it('offers an hours-based option that reveals the target fields', () => {
    render(<AppWorkTypeSettings appId="app-1" appName="امازون" currentWorkType="orders" onWorkTypeChange={vi.fn()} />);
    expect(screen.queryByLabelText('تارجت الساعات الشهري')).toBeNull();

    chooseHours();

    expect(screen.getByLabelText('تارجت الساعات الشهري')).toBeInTheDocument();
    expect(screen.getByLabelText('ساعات اليوم الافتراضية')).toBeInTheDocument();
  });

  it('requires a monthly hours target', async () => {
    const onWorkTypeChange = vi.fn().mockResolvedValue(undefined);
    render(<AppWorkTypeSettings appId="app-1" appName="امازون" currentWorkType="orders" onWorkTypeChange={onWorkTypeChange} />);
    chooseHours();

    save();

    expect(await screen.findByText('تارجت الساعات مطلوب')).toBeInTheDocument();
    expect(onWorkTypeChange).not.toHaveBeenCalled();
    expect(mocks.updateHoursSettings).not.toHaveBeenCalled();
  });

  it('saves the app as a shift app, then its hours settings', async () => {
    const calls: string[] = [];
    const onWorkTypeChange = vi.fn(async (workType: string) => { calls.push(`type:${workType}`); });
    mocks.updateHoursSettings.mockImplementation(async () => { calls.push('hours'); });
    const onHoursSettingsSaved = vi.fn();
    render(
      <AppWorkTypeSettings appId="app-1" appName="امازون" currentWorkType="orders"
        onWorkTypeChange={onWorkTypeChange} onHoursSettingsSaved={onHoursSettingsSaved} />,
    );
    chooseHours();
    fireEvent.change(screen.getByLabelText('تارجت الساعات الشهري'), { target: { value: '260' } });
    fireEvent.change(screen.getByLabelText('ساعات اليوم الافتراضية'), { target: { value: '10' } });

    save();

    await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalled());
    expect(mocks.hasAnyForApp).toHaveBeenCalledWith('app-1');
    expect(calls).toEqual(['type:shift', 'hours']);
    expect(mocks.updateHoursSettings).toHaveBeenCalledWith('app-1', {
      track_hours: true, monthly_hours_target: 260, default_shift_hours: 10,
    });
    expect(onHoursSettingsSaved).toHaveBeenCalled();
  });

  it('refuses to switch an app with recorded shifts to hours', async () => {
    mocks.hasAnyForApp.mockResolvedValue(true);
    const onWorkTypeChange = vi.fn().mockResolvedValue(undefined);
    render(<AppWorkTypeSettings appId="app-1" appName="امازون" currentWorkType="shift" onWorkTypeChange={onWorkTypeChange} />);
    chooseHours();
    fireEvent.change(screen.getByLabelText('تارجت الساعات الشهري'), { target: { value: '260' } });

    save();

    await waitFor(() => expect(mocks.toastError).toHaveBeenCalled());
    expect(String(mocks.toastError.mock.calls[0][0])).toContain('المنصة عليها دوام مسجّل');
    expect(onWorkTypeChange).not.toHaveBeenCalled();
    expect(mocks.updateHoursSettings).not.toHaveBeenCalled();
    expect(mocks.toastSuccess).not.toHaveBeenCalled();
  });

  it('pre-selects the hours option with the saved target', () => {
    render(
      <AppWorkTypeSettings appId="app-1" appName="امازون" currentWorkType="shift" trackHours
        monthlyHoursTarget={260} defaultShiftHours={null} onWorkTypeChange={vi.fn()} />,
    );
    expect(screen.getByRole('radio', { name: /دوام بالساعات/ })).toBeChecked();
    expect(screen.getByLabelText('تارجت الساعات الشهري')).toHaveValue(260);
  });

  it('changing the target of an hours app skips the recorded-shifts check', async () => {
    mocks.hasAnyForApp.mockResolvedValue(true);
    render(
      <AppWorkTypeSettings appId="app-1" appName="امازون" currentWorkType="shift" trackHours
        monthlyHoursTarget={260} defaultShiftHours={10} onWorkTypeChange={vi.fn().mockResolvedValue(undefined)} />,
    );
    fireEvent.change(screen.getByLabelText('تارجت الساعات الشهري'), { target: { value: '250' } });

    save();

    await waitFor(() => expect(mocks.updateHoursSettings).toHaveBeenCalledWith('app-1', {
      track_hours: true, monthly_hours_target: 250, default_shift_hours: 10,
    }));
    expect(mocks.hasAnyForApp).not.toHaveBeenCalled();
  });

  it('clears the hours settings before leaving hours mode', async () => {
    const calls: string[] = [];
    const onWorkTypeChange = vi.fn(async (workType: string) => { calls.push(`type:${workType}`); });
    mocks.updateHoursSettings.mockImplementation(async () => { calls.push('hours'); });
    render(
      <AppWorkTypeSettings appId="app-1" appName="امازون" currentWorkType="shift" trackHours
        monthlyHoursTarget={260} defaultShiftHours={10} onWorkTypeChange={onWorkTypeChange} />,
    );
    fireEvent.click(screen.getByRole('radio', { name: new RegExp(i18n.t('ordersOnly')) }));

    save();

    await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalled());
    expect(mocks.updateHoursSettings).toHaveBeenCalledWith('app-1', {
      track_hours: false, monthly_hours_target: null, default_shift_hours: null,
    });
    expect(calls).toEqual(['hours', 'type:orders']);
  });
});
