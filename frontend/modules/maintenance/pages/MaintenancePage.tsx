import { Wrench, Package, BarChart3, ReceiptText } from 'lucide-react';
import { Tabs, TabsContent } from '@shared/components/ui/tabs';
import { Card, CardContent } from '@shared/components/ui/card';
import { ResponsiveTabBar } from '@shared/components/ResponsiveTabBar';
import { MaintenanceLogsTab } from '@modules/maintenance/components/MaintenanceLogsTab';
import { SparePartsTab } from '@modules/maintenance/components/SparePartsTab';
import { VehicleReportsTab } from '@modules/maintenance/components/VehicleReportsTab';
import { InvoicesWorkspaceTab } from '@modules/maintenance/components/InvoicesWorkspaceTab';
import { useAuthQueryGate } from '@shared/hooks/useAuthQueryGate';
import { usePermissions } from '@shared/hooks/usePermissions';
import { useUrlTab } from '@shared/hooks/useUrlTab';
import { PageLoadingState, PageAccessDeniedState } from '@shared/components/PageAccessState';
import { useTranslation } from 'react-i18next';
import { useLanguage } from '@app/providers/LanguageContext';
import { PageHeader } from '@shared/components/layout/PageScaffold';

const MAINT_TABS = ['logs', 'inventory', 'invoices', 'vehicle-reports'] as const;
type MaintTab = (typeof MAINT_TABS)[number];

const isMaintTab = (v: string | null): v is MaintTab =>
  v !== null && MAINT_TABS.includes(v as MaintTab);

const MaintenancePage = () => {
  const { t } = useTranslation();
  const { isRTL } = useLanguage();
  const { authLoading } = useAuthQueryGate();
  const { permissions, loading: permsLoading } = usePermissions('maintenance');
  const { tab, onTabChange } = useUrlTab(isMaintTab, 'logs');

  if (authLoading || permsLoading) {
    return <PageLoadingState />;
  }

  if (!permissions.can_view) {
    return <PageAccessDeniedState message={t('maintenanceAccessDenied')} />;
  }

  return (
    <div className="flex flex-col gap-4 w-full max-w-[1600px]" dir={isRTL ? 'rtl' : 'ltr'}>
      <PageHeader
        breadcrumbs={[t('home'), t('maintenanceInventory')]}
        breadcrumbLabel={t('currentPagePath')}
        title={<><Wrench size={18} aria-hidden />{t('maintenanceInventory')}</>}
        description={t('maintenanceDescription')}
      />

      <Card className="border-border/60 shadow-sm overflow-hidden">
        <CardContent className="p-3 sm:p-5 pt-4 sm:pt-5">
          <Tabs value={tab} onValueChange={onTabChange} dir={isRTL ? 'rtl' : 'ltr'} className="w-full">
            <ResponsiveTabBar
              value={tab}
              onValueChange={onTabChange}
              selectAriaLabel={t('maintenanceInventory')}
              options={[
                { value: 'logs', label: <span className="flex items-center gap-1.5"><Wrench size={14} aria-hidden />{t('maintenanceLog')}</span>, selectLabel: t('maintenanceLog') },
                { value: 'inventory', label: <span className="flex items-center gap-1.5"><Package size={14} aria-hidden />{t('inventorySpareParts')}</span>, selectLabel: t('inventorySpareParts') },
                { value: 'invoices', label: <span className="flex items-center gap-1.5"><ReceiptText size={14} aria-hidden />{t('maintenanceInvoicesAndPrices')}</span>, selectLabel: t('maintenanceInvoicesAndPrices') },
                { value: 'vehicle-reports', label: <span className="flex items-center gap-1.5"><BarChart3 size={14} aria-hidden />{t('vehicleReports')}</span>, selectLabel: t('vehicleReports') },
              ]}
            />
            <TabsContent value="logs" className="mt-4 sm:mt-5 outline-hidden">
              <MaintenanceLogsTab />
            </TabsContent>
            <TabsContent value="inventory" className="mt-4 sm:mt-5 outline-hidden">
              <SparePartsTab />
            </TabsContent>
            <TabsContent value="invoices" className="mt-4 sm:mt-5 outline-hidden">
              <InvoicesWorkspaceTab />
            </TabsContent>
            <TabsContent value="vehicle-reports" className="mt-4 sm:mt-5 outline-hidden">
              <VehicleReportsTab />
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </div>
  );
};

export default MaintenancePage;
