import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import WalletPage from './WalletPage';

vi.mock('@app/providers/LanguageContext', () => ({ useLanguage: () => ({ isRTL: true }) }));
vi.mock('@shared/hooks/useAuthQueryGate', () => ({
  authQueryUserId: () => 'test-user', useAuthQueryGate: () => ({ enabled: true, userId: 'test-user' }),
}));
vi.mock('@tanstack/react-query', () => ({ useQuery: () => ({
  data: [
    { employee_id: 'debt', employee_name: 'Former debtor', employee_status: 'inactive', balance: -25 },
    { employee_id: 'zero', employee_name: 'Former zero', employee_status: 'inactive', balance: 0 },
  ], isLoading: false, error: null, refetch: vi.fn(),
}) }));
vi.mock('../components/WalletTransactionModal', () => ({ default: () => null }));
vi.mock('../components/WalletHistoryModal', () => ({ default: () => null }));

describe('P06 wallet balances', () => {
  it('shows an inactive employee with negative balance but not an inactive zero balance', () => {
    render(<WalletPage />);
    expect(screen.getByText('Former debtor')).toBeInTheDocument();
    expect(screen.queryByText('Former zero')).not.toBeInTheDocument();
  });
});
