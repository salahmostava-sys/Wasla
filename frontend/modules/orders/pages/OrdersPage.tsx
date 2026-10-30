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
  const { authLoading } = useAuthQueryGate();
  const { permissions, loading: permsLoading } = usePermissions('orders');
  const { permissions: walletPermissions, loading: walletPermsLoading } = usePermissions('wallet');
  const { tab, onTabChange } = useUrlTab(isOrderTab, 'grid');
  const [gridActionsContainer, setGridActionsContainer] = useState<HTMLDivElement | null>(null);

  if (authLoading || permsLoading || walletPermsLoading) {
    return <PageLoadingState />;
  }

  if (tab !== 'wallet' && !permissions.can_view) {
    return <PageAccessDeniedState message={t('ordersAccessDenied')} dir={isRTL ? 'rtl' : 'ltr'} />;
  }

  if (tab === 'wallet' && !walletPermissions.can_view) {
    return <PageAccessDeniedState message={t('accessDeniedDefault')} dir={isRTL ? 'rtl' : 'ltr'} />;
  }

  return (
    <OrdersErrorBoundary>
      <div className="flex flex-col gap-3 w-full" dir={isRTL ? 'rtl' : 'ltr'}>
        <PageHeader
          className="flex-shrink-0"
          breadcrumbs={[t('home'), t('dailyOrders'), ...(tab === 'wallet' ? [t('wallet')] : [])]}
          breadcrumbLabel={t('currentPagePath')}
          title={<><Package size={18} aria-hidden /> {t(tab === 'wallet' ? 'wallet' : 'dailyOrders')}</>}
        />

        <Tabs value={tab} onValueChange={onTabChange} dir={isRTL ? 'rtl' : 'ltr'} className="w-full">
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-border/80 bg-card px-3 py-1.5 shadow-2xs">
            <ResponsiveTabBar
              value={tab}
              onValueChange={onTabChange}
              selectAriaLabel={t('ordersSection')}
              tabsListClassName="h-9 items-stretch rounded-none border-0 bg-transparent p-0 shadow-none"
              options={[
                ...(permissions.can_view ? [
                  { value: 'grid', label: t('orders'), selectLabel: t('orders') },
                  { value: 'shifts', label: t('shifts'), selectLabel: t('shifts') },
                  { value: 'app-report', label: t('platformReport'), selectLabel: t('platformReport') },
                  { value: 'summary', label: t('monthSummary'), selectLabel: t('monthSummary') },
                ] : []),
                ...(walletPermissions.can_view
                  ? [{ value: 'wallet', label: t('wallet'), selectLabel: t('wallet') }]
                  : []),
              ]}
            />
            <div
              ref={setGridActionsContainer}
              role="group"
              aria-label={t('ordersTopActionsLabel')}
              className="flex w-full min-w-0 items-center justify-end md:ms-auto md:w-auto"
            />
          </div>
          <TabsContent value="grid" className="mt-2 outline-hidden">
            <Suspense fallback={<TabLoader />}>
              <SpreadsheetGridTab actionsContainer={gridActionsContainer} />
            </Suspense>
          </TabsContent>
          <TabsContent value="shifts" className="mt-2 outline-hidden">
            <Suspense fallback={<TabLoader />}>
              <ShiftsTabWrapper actionsContainer={gridActionsContainer} />
            </Suspense>
          </TabsContent>
          <TabsContent value="app-report" className="mt-2 outline-hidden">
            <Suspense fallback={<TabLoader />}>
              <DailyAppReportTab actionsContainer={gridActionsContainer} />
            </Suspense>
          </TabsContent>
          <TabsContent value="summary" className="mt-2 overflow-x-auto outline-hidden">
            <Suspense fallback={<TabLoader />}>
              <MonthSummaryTab actionsContainer={gridActionsContainer} />
            </Suspense>
          </TabsContent>
          {walletPermissions.can_view && (
            <TabsContent value="wallet" className="mt-2 outline-hidden">
              <Suspense fallback={<TabLoader />}>
                <WalletTabWrapper />
              </Suspense>
            </TabsContent>
          )}
        </Tabs>
      </div>
    </OrdersErrorBoundary>
  );
};

export default OrdersPage;
