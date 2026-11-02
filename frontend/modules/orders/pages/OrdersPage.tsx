import { Suspense, lazy, Component, useState, type ErrorInfo, type ReactNode } from 'react';
import { Package, AlertTriangle } from 'lucide-react';
import { Tabs, TabsContent } from '@shared/components/ui/tabs';
import { ResponsiveTabBar } from '@shared/components/ResponsiveTabBar';
import Loading from '@shared/components/Loading';
import { useAuthQueryGate } from '@shared/hooks/useAuthQueryGate';
import { usePermissions } from '@shared/hooks/usePermissions';
import { useUrlTab } from '@shared/hooks/useUrlTab';
import { PageLoadingState, PageAccessDeniedState } from '@shared/components/PageAccessState';
import { Button } from '@shared/components/ui/button';
import { logError } from '@shared/lib/logger';
import { useTranslation } from 'react-i18next';
import { useLanguage } from '@app/providers/LanguageContext';
import i18n from '@app/i18n';
import { PageHeader } from '@shared/components/layout/PageScaffold';

/* ── Simple error boundary for page-level errors ── */
class OrdersErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; error: Error | null }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    logError('[OrdersPage] Error boundary caught', error, { meta: { componentStack: info.componentStack } });
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex flex-col items-center justify-center py-20 gap-3 text-center" dir={i18n.dir()}>
          <AlertTriangle size={40} className="text-destructive" />
          <p className="text-lg font-semibold">{i18n.t('pageRuntimeError')}</p>
          <p className="text-sm text-muted-foreground">{this.state.error?.message || i18n.t('runtimeErrorHint')}</p>
          <Button variant="outline" onClick={() => window.location.reload()}>
            {i18n.t('retry')}
          </Button>
        </div>
      );
    }
    return this.props.children;
  }
}

const SpreadsheetGridTab = lazy(() =>
  import('@modules/orders/components/SpreadsheetGridTab').then((module) => ({
    default: module.SpreadsheetGridTab,
  })),
);
const MonthSummaryTab = lazy(() =>
  import('@modules/orders/components/MonthSummaryTab').then((module) => ({
    default: module.MonthSummaryTab,
  })),
);
const DailyAppReportTab = lazy(() =>
  import('@modules/orders/components/DailyAppReportTab').then((module) => ({
    default: module.DailyAppReportTab,
  })),
);
const ShiftsTabWrapper = lazy(() =>
  import('@modules/orders/components/ShiftsTabWrapper').then((module) => ({
    default: module.ShiftsTabWrapper,
  })),
);
const WalletTabWrapper = lazy(() =>
  import('@modules/wallet/pages/WalletPage').then((module) => ({
    default: module.default,
  })),
);
const ORDER_TABS = ['grid', 'shifts', 'app-report', 'summary', 'wallet'] as const;
type OrderTab = (typeof ORDER_TABS)[number];

const isOrderTab = (v: string | null): v is OrderTab =>
  v !== null && ORDER_TABS.includes(v as OrderTab);

const TabLoader = () => <Loading minHeightClassName="min-h-[240px]" />;

const OrdersPage = () => {
  const { t } = useTranslation();
  const { isRTL } = useLanguage();
  const dir = isRTL ? 'rtl' : 'ltr';
  const { loading, canViewOrders, canViewWallet } = useOrdersAccess();
  const { tab, onTabChange } = useUrlTab(isOrderTab, 'grid');

  if (loading) return <PageLoadingState />;

  const deniedKey = deniedMessageKey(tab, canViewOrders, canViewWallet);
  if (deniedKey) return <PageAccessDeniedState message={t(deniedKey)} dir={dir} />;

  return (
    <OrdersErrorBoundary>
      <div className="flex flex-col gap-3 w-full" dir={dir}>
        <OrdersPageHeader tab={tab} />
        <OrdersTabs tab={tab} onTabChange={onTabChange} dir={dir} canViewOrders={canViewOrders} canViewWallet={canViewWallet} />
      </div>
    </OrdersErrorBoundary>
  );
};

function useOrdersAccess() {
  const { authLoading } = useAuthQueryGate();
  const { permissions, loading: permsLoading } = usePermissions('orders');
  const { permissions: walletPermissions, loading: walletPermsLoading } = usePermissions('wallet');
  return {
    loading: authLoading || permsLoading || walletPermsLoading,
    canViewOrders: permissions.can_view,
    canViewWallet: walletPermissions.can_view,
  };
}

/** The wallet tab has its own permission; every other tab needs the orders one. */
function deniedMessageKey(tab: OrderTab, canViewOrders: boolean, canViewWallet: boolean) {
  if (tab === 'wallet') return canViewWallet ? null : 'accessDeniedDefault';
  return canViewOrders ? null : 'ordersAccessDenied';
}

function OrdersPageHeader({ tab }: Readonly<{ tab: OrderTab }>) {
  const { t } = useTranslation();
  const isWallet = tab === 'wallet';
  return (
    <PageHeader
      className="flex-shrink-0"
      breadcrumbs={[t('home'), t('dailyOrders'), ...(isWallet ? [t('wallet')] : [])]}
      breadcrumbLabel={t('currentPagePath')}
      title={<><Package size={18} aria-hidden /> {t(isWallet ? 'wallet' : 'dailyOrders')}</>}
    />
  );
}

function orderTabOptions(t: ReturnType<typeof useTranslation>['t'], canViewOrders: boolean, canViewWallet: boolean) {
  const orderTabs = [
    { value: 'grid', label: t('orders'), selectLabel: t('orders') },
    { value: 'shifts', label: t('shifts'), selectLabel: t('shifts') },
    { value: 'app-report', label: t('platformReport'), selectLabel: t('platformReport') },
    { value: 'summary', label: t('monthSummary'), selectLabel: t('monthSummary') },
  ];
  const walletTab = { value: 'wallet', label: t('wallet'), selectLabel: t('wallet') };
  return [...(canViewOrders ? orderTabs : []), ...(canViewWallet ? [walletTab] : [])];
}

function OrderTabPanel({ value, className = 'mt-2 outline-hidden', children }: Readonly<{ value: OrderTab; className?: string; children: ReactNode }>) {
  return (
    <TabsContent value={value} className={className}>
      <Suspense fallback={<TabLoader />}>{children}</Suspense>
    </TabsContent>
  );
}

function OrdersTabs({ tab, onTabChange, dir, canViewOrders, canViewWallet }: Readonly<{
  tab: OrderTab;
  onTabChange: (value: string) => void;
  dir: 'rtl' | 'ltr';
  canViewOrders: boolean;
  canViewWallet: boolean;
}>) {
  const { t } = useTranslation();
  const [gridActionsContainer, setGridActionsContainer] = useState<HTMLDivElement | null>(null);
  return (
    <Tabs value={tab} onValueChange={onTabChange} dir={dir} className="w-full">
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-border/80 bg-card px-3 py-1.5 shadow-2xs">
        <ResponsiveTabBar
          value={tab}
          onValueChange={onTabChange}
          selectAriaLabel={t('ordersSection')}
          tabsListClassName="h-9 items-stretch rounded-none border-0 bg-transparent p-0 shadow-none"
          options={orderTabOptions(t, canViewOrders, canViewWallet)}
        />
        <div
          ref={setGridActionsContainer}
          role="group"
          aria-label={t('ordersTopActionsLabel')}
          className="flex w-full min-w-0 items-center justify-end md:ms-auto md:w-auto"
        />
      </div>
      <OrderTabPanel value="grid"><SpreadsheetGridTab actionsContainer={gridActionsContainer} /></OrderTabPanel>
      <OrderTabPanel value="shifts"><ShiftsTabWrapper actionsContainer={gridActionsContainer} /></OrderTabPanel>
      <OrderTabPanel value="app-report"><DailyAppReportTab actionsContainer={gridActionsContainer} /></OrderTabPanel>
      <OrderTabPanel value="summary" className="mt-2 overflow-x-auto outline-hidden">
        <MonthSummaryTab actionsContainer={gridActionsContainer} />
      </OrderTabPanel>
      {canViewWallet && <OrderTabPanel value="wallet"><WalletTabWrapper /></OrderTabPanel>}
    </Tabs>
  );
}

export default OrdersPage;
