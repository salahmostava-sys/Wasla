import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import TelegramCampaignsPanel from './TelegramCampaignsPanel';

const remote = vi.hoisted(() => ({ employees: vi.fn(), campaigns: vi.fn() }));
vi.mock('@services/employeeService', () => ({ employeeService: { getActiveEmployees: remote.employees } }));
vi.mock('@services/telegramService', () => ({ getTelegramCampaigns: remote.campaigns }));
vi.mock('@shared/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('@shared/components/ui/multi-select', () => ({ MultiSelect: () => <div>employee selector</div> }));

describe('TelegramCampaignsPanel employee loading', () => {
  beforeEach(() => { vi.clearAllMocks(); remote.campaigns.mockResolvedValue([]); });
  it('does not retry failed employee requests until the user explicitly retries', async () => {
    remote.employees.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([{ id: '1', name: 'Ali' }]);
    render(<TelegramCampaignsPanel canEdit canView />);
    fireEvent.click(await screen.findByRole('button', { name: 'محددون' }));
    await screen.findByText(/تعذر تحميل الموظفين/);
    expect(remote.employees).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: /إعادة المحاولة/ }));
    await waitFor(() => expect(remote.employees).toHaveBeenCalledTimes(2));
  });
});
