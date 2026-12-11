import { useState, useEffect, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Save, Loader2 } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import { Checkbox } from '@shared/components/ui/checkbox';
import { Card, CardContent, CardHeader, CardTitle } from '@shared/components/ui/card';
import { ScrollArea } from '@shared/components/ui/scroll-area';
import { toast } from '@shared/components/ui/sonner';
import { QueryErrorRetry } from '@shared/components/QueryErrorRetry';
import { salarySlipTemplateService, salarySlipSettingsKey } from '@services/salarySlipTemplateService';
import { getErrorMessage } from '@services/serviceError';
import { buildSalarySlipHTML } from '../lib/buildSalarySlipHTML';
import { previewSlipInIframe } from '../lib/salarySlipActions';
import { useCompanyBranding } from '@shared/hooks/useCompanyBranding';
import { authQueryUserId, useAuthQueryGate } from '@shared/hooks/useAuthQueryGate';
import { tl, useTl } from '@app/i18n/literals';
import { SkeletonPage } from '@shared/components/ui/skeleton';

const MOCK_PREVIEW_DATA = {
  employee: {
    name: 'أحمد محمد',
    nationalId: '1234567890',
    jobTitle: 'مندوب توصيل',
    city: 'الرياض',
    month: 'مارس 2026',
    status: 'approved' as const,
    paymentMethod: 'تحويل بنكي',
  },
  fields: [
    { key: 'name', get label() { return tl('الاسم'); }, value: 'أحمد محمد', type: 'info' as const },
    { key: 'nationalId', get label() { return tl('رقم الهوية'); }, value: '1234567890', type: 'info' as const },
    { key: 'city', get label() { return tl('المدينة'); }, value: 'الرياض', type: 'info' as const },
    { key: 'month', get label() { return tl('الشهر'); }, value: 'مارس 2026', type: 'info' as const },
    { key: 'status', get label() { return tl('الحالة'); }, value: 'معتمد', type: 'info' as const },
    { key: 'paymentMethod', get label() { return tl('طريقة الصرف'); }, value: 'تحويل بنكي', type: 'info' as const },
    { key: 'baseSalary', get label() { return tl('إجمالي المنصات'); }, value: 2250, type: 'earning' as const },
    { key: 'incentives', get label() { return tl('الحوافز'); }, value: 500, type: 'earning' as const },
    { key: 'sickAllowance', get label() { return tl('بدل مرضي'); }, value: 0, type: 'earning' as const },
    { key: 'advanceInstallment', get label() { return tl('قسط سلفة'); }, value: 200, type: 'deduction' as const },
    { key: 'violations', get label() { return tl('المخالفات'); }, value: 50, type: 'deduction' as const },
    { key: 'netSalary', get label() { return tl('الصافي'); }, value: 2500, type: 'net' as const },
    { key: 'transfer', get label() { return tl('التحويل'); }, value: 2500, type: 'total' as const },
  ],
  platforms: [
    { name: 'HungerStation', orders: 100, salary: 1500 },
    { name: 'Jahez', orders: 50, salary: 750 },
  ],
};

const AVAILABLE_COLUMNS = [
  { key: 'name', get label() { return tl('الاسم'); } },
  { key: 'nationalId', get label() { return tl('رقم الهوية'); } },
  { key: 'jobTitle', get label() { return tl('المسمى الوظيفي'); } },
  { key: 'city', get label() { return tl('المدينة'); } },
  { key: 'month', get label() { return tl('الشهر'); } },
  { key: 'status', get label() { return tl('الحالة'); } },
  { key: 'paymentMethod', get label() { return tl('طريقة الصرف'); } },
  { key: 'phone', get label() { return tl('الجوال'); } },
  { key: 'bankAccount', get label() { return tl('الآيبان / الحساب'); } },
  { key: 'workDays', get label() { return tl('أيام العمل'); } },
  { key: 'fuelCost', get label() { return tl('تكلفة البنزين'); } },
  { key: 'kilometers', get label() { return tl('الكيلومترات'); } },
  { key: 'platformIncome', get label() { return tl('دخل المنصات'); } },
  { key: 'orders', get label() { return tl('الطلبات'); } },
  { key: 'platformTotal', get label() { return tl('إجمالي المنصات'); } },
  { key: 'incentives', get label() { return tl('الحوافز'); } },
  { key: 'sickAllowance', get label() { return tl('بدل مرضي'); } },
  { key: 'advanceInstallment', get label() { return tl('قسط سلفة'); } },
  { key: 'externalDeduction', get label() { return tl('خصومات خارجية'); } },
  { key: 'violations', get label() { return tl('المخالفات'); } },
  { key: 'netSalary', get label() { return tl('الصافي'); } },
  { key: 'transfer', get label() { return tl('التحويل'); } },
];

const DEFAULT_COLUMNS = AVAILABLE_COLUMNS.map(({ key }) => key);

export function SalarySlipTemplateEditor({ canEdit = true }: Readonly<{ canEdit?: boolean }>) {
  const tl = useTl();
  const { t } = useTranslation();
  const { enabled, userId } = useAuthQueryGate();
  const queryClient = useQueryClient();
  const queryKey = salarySlipSettingsKey(authQueryUserId(userId));
  const { branding } = useCompanyBranding();
  const previewRef = useRef<HTMLDivElement>(null);
  const [draftColumns, setDraftColumns] = useState<string[] | null>(null);

  const settings = useQuery({
    queryKey,
    queryFn: salarySlipTemplateService.getDefault,
    enabled,
    staleTime: 5 * 60_000,
  });
  const savedColumns = settings.data?.selected_columns ?? DEFAULT_COLUMNS;
  const selectedColumns = draftColumns ?? savedColumns;
  const hasChanges = selectedColumns.length !== savedColumns.length
    || selectedColumns.some((column) => !savedColumns.includes(column));
  const save = useMutation({
    mutationFn: () => salarySlipTemplateService.saveDefaultColumns(settings.data?.id, selectedColumns),
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKey, updated);
      setDraftColumns(null);
      toast.success(t('settingsSaved'));
    },
    onError: (error) => toast.error(t('payslipSettingsSaveError'), { description: getErrorMessage(error) }),
  });

  useEffect(() => {
    if (!previewRef.current || settings.data === undefined) return;
    previewSlipInIframe(previewRef.current, buildSalarySlipHTML({
      ...MOCK_PREVIEW_DATA,
      branding,
      template: { selected_columns: selectedColumns },
    }));
  }, [branding, selectedColumns, settings.data, t]);

  if (settings.isError && settings.data === undefined) {
    return <QueryErrorRetry error={settings.error} onRetry={settings.refetch} title={t('payslipSettingsLoadError')} />;
  }
  if (settings.data === undefined) {
    return <SkeletonPage label={tl('جاري التحميل…')} variant="section" />;
  }

  const changeColumn = (key: string) => {
    setDraftColumns(
      selectedColumns.includes(key) ? selectedColumns.filter((column) => column !== key) : [...selectedColumns, key],
    );
  };

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(12rem,0.75fr)_minmax(0,2fr)]">
      <Card className="min-w-0">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">{tl('الأعمدة المختارة')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <ScrollArea className="h-[340px]">
            <fieldset disabled={!canEdit || save.isPending} className="grid grid-cols-1 gap-2 pe-3 sm:grid-cols-2 lg:grid-cols-1">
              {AVAILABLE_COLUMNS.map((column) => (
                <Checkbox
                  key={column.key}
                  id={`col-${column.key}`}
                  checked={selectedColumns.includes(column.key)}
                  onCheckedChange={() => changeColumn(column.key)}
                >
                  <span className="text-sm">{column.label}</span>
                </Checkbox>
              ))}
            </fieldset>
          </ScrollArea>
          {canEdit && (
            <Button type="button" size="sm" className="w-full gap-2" onClick={() => save.mutate()} disabled={!hasChanges || save.isPending}>
              {save.isPending ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
              {tl('حفظ التغييرات')}
            </Button>
          )}
        </CardContent>
      </Card>
      <Card className="min-w-0 overflow-hidden">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">{tl('المعاينة')}</CardTitle>
        </CardHeader>
        <CardContent className="bg-muted/30 p-2 sm:p-4">
          <div ref={previewRef} className="mx-auto min-h-[600px] max-w-[800px] overflow-hidden rounded-lg border bg-white" />
        </CardContent>
      </Card>
    </div>
  );
}
