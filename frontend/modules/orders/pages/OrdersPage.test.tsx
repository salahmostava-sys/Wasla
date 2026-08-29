import { render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import OrdersPage from './OrdersPage';

const usePermissionsMock = vi.hoisted(() => vi.fn());
const useUrlTabMock = vi.hoisted(() => vi.fn());

vi.mock('@shared/hooks/usePermissions', () => ({ usePermissions: usePermissionsMock }));
vi.mock('@shared/hooks/useAuthQueryGate', () => ({
  useAuthQueryGate: () => ({ authLoading: false }),
}));
vi.mock('@shared/hooks/useUrlTab', () => ({ useUrlTab: useUrlTabMock }));
vi.mock('@app/providers/LanguageContext', () => ({ useLanguage: () => ({ isRTL: false }) }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('@shared/components/ResponsiveTabBar', () => ({
  ResponsiveTabBar: ({
    options,
    tabsListClassName,
  }: {
    options: Array<{ value: string }>;
    tabsListClassName?: string;
  }) => (
    <div className={tabsListClassName} data-testid="orders-tab-strip">
      {options.map((option) => <span key={option.value}>{option.value}</span>)}
    </div>
  ),
}));
vi.mock('@shared/components/PageAccessState', () => ({
  PageLoadingState: () => <div>loading</div>,
  PageAccessDeniedState: ({ message }: { message: string }) => <div>{message}</div>,
}));
vi.mock('@shared/components/layout/PageScaffold', () => ({ PageHeader: () => null }));
vi.mock('@shared/components/ui/tabs', () => ({
  Tabs: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  TabsContent: ({ value, children }: { value: string; children: React.ReactNode }) => (
    <div data-testid={`tab-${value}`}>{children}</div>
  ),
}));

vi.mock('@modules/orders/components/SpreadsheetGridTab', () => ({ SpreadsheetGridTab: () => null }));
vi.mock('@modules/orders/components/MonthSummaryTab', () => ({ MonthSummaryTab: () => null }));
vi.mock('@modules/orders/components/DailyAppReportTab', () => ({ DailyAppReportTab: () => null }));
vi.mock('@modules/orders/components/ShiftsTabWrapper', () => ({ ShiftsTabWrapper: () => null }));
vi.mock('@modules/wallet/pages/WalletPage', () => ({ default: () => <div>wallet-content</div> }));

describe('OrdersPage wallet permission', () => {
  beforeEach(() => {
    useUrlTabMock.mockReturnValue({ tab: 'grid', onTabChange: vi.fn() });
    usePermissionsMock.mockImplementation((pageKey: string) => ({
      permissions: { can_view: pageKey === 'orders' },
      loading: false,
    }));
  });

  it('does not offer or render the wallet tab when wallet view access is denied', () => {
    render(<OrdersPage />);

    expect(screen.queryByText('wallet')).not.toBeInTheDocument();
    expect(screen.queryByTestId('tab-wallet')).not.toBeInTheDocument();
  });

  it('denies direct wallet-tab access when wallet view access is denied', () => {
    useUrlTabMock.mockReturnValue({ tab: 'wallet', onTabChange: vi.fn() });

    render(<OrdersPage />);

    expect(screen.getByText('accessDeniedDefault')).toBeInTheDocument();
    expect(screen.queryByText('wallet-content')).not.toBeInTheDocument();
  });

  it('places the grid action area in the same responsive row as the daily-orders tabs', () => {
    render(<OrdersPage />);

    const tabStrip = screen.getByTestId('orders-tab-strip');
    const gridActions = screen.getByRole('group', { name: 'ordersTopActionsLabel' });

    expect(gridActions.parentElement).toBe(tabStrip.parentElement);
  });

  it('uses a white tab row without the long outlined tabs container', () => {
    render(<OrdersPage />);

    const tabStrip = screen.getByTestId('orders-tab-strip');

    expect(tabStrip.parentElement).toHaveClass('bg-card');
    expect(tabStrip).toHaveClass('border-0', 'bg-transparent', 'rounded-none', 'shadow-none');
  });
});
