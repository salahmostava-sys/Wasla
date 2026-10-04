import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { LeaveRequestDialog } from './LeaveRequestDialog';
import { employeeService } from '@services/employeeService';
import { leaveService } from '@services/leaveService';

vi.mock('@services/employeeService', () => ({
  employeeService: {
    getActiveEmployees: vi.fn(),
  },
}));

vi.mock('@services/leaveService', () => ({
  leaveService: {
    getLeaveTypes: vi.fn(),
    createLeaveRequest: vi.fn(),
  },
}));

const createWrapper = () => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
};

describe('LeaveRequestDialog', () => {
  it('renders dialog header when open', async () => {
    vi.mocked(employeeService.getActiveEmployees).mockResolvedValueOnce([]);
    vi.mocked(leaveService.getLeaveTypes).mockResolvedValueOnce([]);

    render(
      <LeaveRequestDialog
        open={true}
        onOpenChange={vi.fn()}
        onCreated={vi.fn()}
        policy={null}
        balances={[]}
      />,
      { wrapper: createWrapper() }
    );

    await waitFor(() => {
      expect(screen.getByText(/طلب إجازة جديد/i)).toBeInTheDocument();
    });
    expect(screen.getByRole('combobox', { name: 'المندوب' })).toBe(screen.getByLabelText('المندوب'));
    expect(screen.getByRole('button', { name: /نوع الإجازة/ })).toBe(screen.getByLabelText('نوع الإجازة'));
  });

  it('calls onOpenChange(false) when cancel button is clicked', async () => {
    vi.mocked(employeeService.getActiveEmployees).mockResolvedValueOnce([]);
    vi.mocked(leaveService.getLeaveTypes).mockResolvedValueOnce([]);

    const onOpenChange = vi.fn();

    render(
      <LeaveRequestDialog
        open={true}
        onOpenChange={onOpenChange}
        onCreated={vi.fn()}
        policy={null}
        balances={[]}
      />,
      { wrapper: createWrapper() }
    );

    fireEvent.click(screen.getByRole('button', { name: /إلغاء/i }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
