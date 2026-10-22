import { useState, useEffect, useRef, useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Save, Plus, Trash2, Eye, Layout, Type, Columns, CheckCircle2, Loader2, Settings2 } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { ResizableTextarea } from '@shared/components/ui/resizable-textarea';
import { Checkbox } from '@shared/components/ui/checkbox';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@shared/components/ui/card';
import { ScrollArea } from '@shared/components/ui/scroll-area';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@shared/components/ui/tabs';
import { toast } from '@shared/components/ui/sonner';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@shared/components/ui/alert-dialog';
import { salarySlipTemplateService, SalarySlipTemplate } from '@services/salarySlipTemplateService';
import { buildSalarySlipHTML } from '../lib/buildSalarySlipHTML';
import { previewSlipInIframe } from '../lib/salarySlipActions';
import { useCompanyBranding } from '@shared/hooks/useCompanyBranding';
import { tl, useTl, tl as tlNow } from '@app/i18n/literals';
import { SkeletonPage } from '@shared/components/ui/skeleton';
import { FieldError, fieldErrorProps } from '@shared/components/ui/field-error';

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
    { key: 'orders', get label() { return tl('الطلبات'); }, value: 150, type: 'earning' as const },
    { key: 'platformTotal', get label() { return tl('إجمالي المنصات'); }, value: 2250, type: 'total' as const },
    { key: 'incentives', get label() { return tl('الحوافز'); }, value: 500, type: 'earning' as const },
    { key: 'sickAllowance', get label() { return tl('بدل مرضي'); }, value: 0, type: 'earning' as const },
    { key: 'advanceInstallment', get label() { return tl('قسط سلفة'); }, value: 200, type: 'deduction' as const },
    { key: 'violations', get label() { return tl('المخالفات'); }, value: 50, type: 'deduction' as const },
    { key: 'netSalary', get label() { return tl('الصافي'); }, value: 3500, type: 'net' as const },
    { key: 'transfer', get label() { return tl('التحويل'); }, value: 3500, type: 'total' as const },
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

export function SalarySlipTemplateEditor({ canEdit = true }: Readonly<{ canEdit?: boolean }>) {
  const tl = useTl();
  const [activeTab, setActiveTab] = useState('editor');
  const [nameError, setNameError] = useState<string | null>(null);
  const [templates, setTemplates] = useState<SalarySlipTemplate[]>([]);
  const [currentTemplate, setCurrentTemplate] = useState<Partial<SalarySlipTemplate>>({
    name: '',
    header_html: '',
    footer_html: '',
    selected_columns: AVAILABLE_COLUMNS.map(c => c.key),
    is_default: false,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleteTemplateId, setDeleteTemplateId] = useState<string | null>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const previewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { branding } = useCompanyBranding();
  const queryClient = useQueryClient();

  // FIX #11: use cancellation flag to prevent setState on unmounted component
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        setLoading(true);
        const data = await salarySlipTemplateService.getAll();
        if (cancelled) return;
        setTemplates(data);
        if (data.length > 0) {
          const def = data.find(t => t.is_default) || data[0];
          setCurrentTemplate(def);
        }
      } catch {
        if (!cancelled) toast.error(tlNow('فشل تحميل القوالب'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const loadTemplates = async (preferredTemplateId?: string) => {
    try {
      setLoading(true);
      const data = await salarySlipTemplateService.getAll();
      setTemplates(data);
      if (data.length > 0) {
        const preferred = data.find(t => t.id === preferredTemplateId);
        setCurrentTemplate(preferred || data.find(t => t.is_default) || data[0]);
      }
    } catch {
      toast.error(tl('فشل تحميل القوالب'));
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    const templateName = currentTemplate.name?.trim();
    if (!templateName) {
      // The name field lives on the editor tab: switch there so the message is seen.
      setActiveTab('editor');
      setNameError(tl('يرجى إدخال اسم القالب'));
      return;
    }
    setNameError(null);
    setSaving(true);
    try {
      let savedTemplate: SalarySlipTemplate;
      // Auto-promote to default if it's the only template or explicitly marked default
      const allTemplates = await salarySlipTemplateService.getAll();
      const shouldBeDefault = currentTemplate.is_default || allTemplates.length === 0 ||
        (allTemplates.length === 1 && allTemplates[0].id === currentTemplate.id);
      if (currentTemplate.id) {
        savedTemplate = await salarySlipTemplateService.update(currentTemplate.id, {
          ...currentTemplate,
          name: templateName,
          is_default: shouldBeDefault,
        });
        toast.success(tl('تم تحديث القالب بنجاح'));
      } else {
        savedTemplate = await salarySlipTemplateService.create({
          name: templateName,
          header_html: currentTemplate.header_html ?? '',
          footer_html: currentTemplate.footer_html ?? '',
          selected_columns: currentTemplate.selected_columns ?? [],
          is_default: shouldBeDefault,
        });
        toast.success(tl('تم إنشاء القالب وتعيينه افتراضياً'));
      }
      setCurrentTemplate(savedTemplate);
      await loadTemplates(savedTemplate.id);
      // Invalidate the default-template cache used by SalariesPage/PayslipModal
      // so the payslip picks up the new header/footer without a page reload.
      await queryClient.invalidateQueries({ queryKey: ['salary-slip-template'] });
    } catch {
      toast.error(tl('فشل حفظ القالب'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (id: string) => {
    setDeleteTemplateId(id);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTemplateId) return;
    try {
      await salarySlipTemplateService.delete(deleteTemplateId);
      toast.success(tl('تم حذف القالب'));
      await loadTemplates();
    } catch {
      toast.error(tl('فشل حذف القالب'));
    } finally {
      setDeleteTemplateId(null);
    }
  };

  const getSelectedColumns = useCallback((): string[] => {
    const cols = currentTemplate.selected_columns;
    if (Array.isArray(cols)) return cols;
    return [];
  }, [currentTemplate.selected_columns]);

  const toggleColumn = (key: string) => {
    const cols = getSelectedColumns();
    if (cols.includes(key)) {
      setCurrentTemplate({ ...currentTemplate, selected_columns: cols.filter(c => c !== key) });
    } else {
      setCurrentTemplate({ ...currentTemplate, selected_columns: [...cols, key] });
    }
  };

  const updatePreview = useCallback(() => {
    if (previewTimerRef.current) clearTimeout(previewTimerRef.current);
    previewTimerRef.current = setTimeout(() => {
      if (previewRef.current) {
        const html = buildSalarySlipHTML({
          ...MOCK_PREVIEW_DATA,
          branding,
          template: {
            header_html: currentTemplate.header_html,
            footer_html: currentTemplate.footer_html,
            selected_columns: getSelectedColumns(),
          },
        });
        previewSlipInIframe(previewRef.current, html);
      }
    }, 300);
  }, [currentTemplate.header_html, currentTemplate.footer_html, getSelectedColumns, branding]);

  useEffect(() => {
    if (activeTab === 'preview') {
      updatePreview();
    }
    return () => {
      if (previewTimerRef.current) clearTimeout(previewTimerRef.current);
    };
  }, [updatePreview, activeTab]);

  if (loading) {
    return <SkeletonPage label={tl('جاري التحميل...')} variant="section" />;
  }

  return (
    <>
      <AlertDialog open={Boolean(deleteTemplateId)} onOpenChange={(v) => { if (!v) setDeleteTemplateId(null); }}>
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader>
            <AlertDialogTitle>{tl('حذف القالب')}</AlertDialogTitle>
            <AlertDialogDescription>
              {tl('هل أنت متأكد من حذف هذا القالب؟ لا يمكن التراجع عن هذا الإجراء.')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{tl('إلغاء')}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={handleConfirmDelete}
            >
              {tl('حذف')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <fieldset disabled={!canEdit} className="grid grid-cols-1 gap-4 border-0 p-0 sm:p-4 lg:grid-cols-12 lg:gap-6">
      {/* Sidebar: Template List */}
      <div className="lg:col-span-3 space-y-4">
        <Card className="overflow-hidden border-primary/20 bg-card/80 shadow-sm backdrop-blur-sm">
          <CardHeader className="pb-3 bg-primary/5">
            <CardTitle className="text-sm font-bold flex items-center gap-2">
              <Layout size={16} />{' '}{tl('القوالب المتاحة')}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-2 space-y-1">
            {templates.map(t => (
              <div
                key={t.id}
                className={`flex w-full items-center gap-1 rounded-md transition-colors ${
                  currentTemplate.id === t.id ? 'bg-primary/10 text-primary font-semibold' : 'hover:bg-muted'
                }`}
              >
                <Button
                  variant="ghost"
                  type="button"
                  className="flex h-auto min-w-0 flex-1 items-center justify-start gap-2 p-2 text-start hover:bg-transparent focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary/50"
                  onClick={() => setCurrentTemplate(t)}
                  aria-pressed={currentTemplate.id === t.id}
                >
                <div className="flex items-center gap-2 truncate">
                  {t.is_default && <CheckCircle2 size={12} className="text-success shrink-0" />}
                  <span className="truncate text-sm">{t.name}</span>
                </div>
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 text-destructive/70 hover:text-destructive hover:bg-destructive/10"
                  onClick={() => { if (t.id) handleDelete(t.id); }}
                  disabled={t.is_default}
                  title={t.is_default ? tl('عيّن قالباً افتراضياً آخر قبل الحذف') : undefined}
                  aria-label={tl('حذف قالب {{name}}', { name: t.name })}
                >
                  <Trash2 size={14} className="text-destructive" />
                </Button>
              </div>
            ))}
            <Button
              variant="outline"
              className="mt-2 w-full gap-2 border-primary/20 text-primary hover:bg-primary/5 hover:text-primary"
              size="sm"
              onClick={() => setCurrentTemplate({
                name: 'قالب جديد',
                header_html: '',
                footer_html: '',
                selected_columns: AVAILABLE_COLUMNS.map(c => c.key),
                is_default: false,
              })}
            >
              <Plus size={14} />{' '}{tl('إضافة قالب')}
            </Button>
          </CardContent>
        </Card>

        <Card className="border-border shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
              <Columns size={14} />{' '}{tl('الأعمدة المختارة')}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-3">
            <ScrollArea className="h-[300px] pe-4">
              <div className="space-y-2">
                {AVAILABLE_COLUMNS.map(col => (
                  <Checkbox
                    key={col.key}
                    id={`col-${col.key}`}
                    className="flex items-center gap-2 cursor-pointer select-none"
                    checked={getSelectedColumns().includes(col.key)}
                    onCheckedChange={() => toggleColumn(col.key)}
                  >
                    <span className="text-sm">{col.label}</span>
                  </Checkbox>
                ))}
              </div>
            </ScrollArea>
          </CardContent>
        </Card>
      </div>
      {/* Main Content: Editor & Preview */}
      <div className="lg:col-span-9 space-y-4">
        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <div className="flex flex-col gap-2 rounded-t-lg border border-b-0 bg-card p-2 sm:flex-row sm:items-center sm:justify-between">
            <TabsList className="grid w-full grid-cols-2 sm:max-w-[400px]">
              <TabsTrigger value="editor" className="gap-2"><Settings2 size={16} />{' '}{tl('المحرر')}</TabsTrigger>
              <TabsTrigger value="preview" className="gap-2"><Eye size={16} />{' '}{tl('المعاينة')}</TabsTrigger>
            </TabsList>
            <div className="flex flex-wrap gap-2 sm:justify-end">
              <Button
                variant={currentTemplate.is_default ? 'secondary' : 'outline'}
                size="sm"
                className="min-h-10 flex-1 gap-2 sm:flex-none"
                onClick={() => setCurrentTemplate({ ...currentTemplate, is_default: true })}
                disabled={Boolean(currentTemplate.is_default)}
              >
                {currentTemplate.is_default ? tl('قالب افتراضي') : tl('تعيين كافتراضي')}
              </Button>
              <Button size="sm" className="min-h-10 flex-1 gap-2 shadow-card sm:flex-none" onClick={handleSave} disabled={saving}>
                {saving ? <Loader2 className="animate-spin" size={16} /> : <Save size={16} />}
                {tl('حفظ التغييرات')}
              </Button>
            </div>
          </div>

          <Card className="rounded-t-none border-t-0 shadow-xl min-h-[600px]">
            <TabsContent value="editor" className="m-0 space-y-6 p-4 sm:p-6">
              <div className="space-y-2">
                <label id="template_name-label" htmlFor="template_name" className="text-sm font-bold flex items-center gap-2"><Type size={14} />{' '}{tl('اسم القالب')}</label>
                <Input
                  id="template_name"
                  value={currentTemplate.name}
                  onChange={e => { setCurrentTemplate({ ...currentTemplate, name: e.target.value }); setNameError(null); }}
                  placeholder={tl('مثال: قالب الشركات، قالب المناديب المقيمين...')}
                  className="bg-primary/5 border-primary/10"
                  {...fieldErrorProps('template_name', nameError)}
                />
                <FieldError id="template_name" message={nameError} />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <label id="header_html-label" htmlFor="header_html" className="text-sm font-bold flex items-center gap-2">
                    <Layout size={14} />{' '}{tl('نص الترويسة (الهيدر)')}
                  </label>
                  <CardDescription className="text-xs mb-1">
                    {tl('أدخل بيانات الشركة بالعربي والإنجليزي (تظهر بالعربي يمين والإنجليزي يسار والشعار في الوسط)')}
                  </CardDescription>
                  <ResizableTextarea
                    id="header_html"
                    value={currentTemplate.header_html ?? ''}
                    onChange={e => setCurrentTemplate({ ...currentTemplate, header_html: e.target.value })}
                    placeholder={`شركة مهمة التوصيل للخدمات اللوجستية\nس.ت: 4030530671 الرقم الضريبي: 3118873674\n\nMohamt Al tosel Logistics Services\nC.R.: 4030530671 VAT: 3118873674`}
                    minHeight={180}
                    resizeMode="vertical"
                    className="bg-background border-border shadow-sm text-sm text-foreground leading-relaxed"
                    dir="auto"
                  />
                </div>
                <div className="space-y-2">
                  <label id="footer_html-label" htmlFor="footer_html" className="text-sm font-bold flex items-center gap-2">
                    <Layout size={14} />{' '}{tl('نص التذييل (الفوتر)')}
                  </label>
                  <CardDescription className="text-xs mb-1">
                    {tl('أدخل العنوان المطبوع بأسفل كشف الراتب (يظهر موسطاً بأسفل الصفحة دون شيء بعده)')}
                  </CardDescription>
                  <ResizableTextarea
                    id="footer_html"
                    value={currentTemplate.footer_html ?? ''}
                    onChange={e => setCurrentTemplate({ ...currentTemplate, footer_html: e.target.value })}
                    placeholder={`5262 عبدالله ابن القاسم 7986 حي الفلاح 23762 - جدة - المملكة العربية السعودية\n5262 ABDALLAH IBN ALQASSEM 7986 ALFALLAH DISE. -23762 JEDDAH-KSA`}
                    minHeight={180}
                    resizeMode="vertical"
                    className="bg-background border-border shadow-sm text-sm text-foreground leading-relaxed"
                    dir="auto"
                  />
                </div>
              </div>
            </TabsContent>

            <TabsContent value="preview" className="m-0 p-4 bg-muted/30">
              <div
                ref={previewRef}
                className="rounded-lg border border-border overflow-hidden bg-white shadow-inner mx-auto max-w-[800px]"
                style={{ minHeight: 600 }}
              />
            </TabsContent>
          </Card>
        </Tabs>
      </div>
      </fieldset>
    </>
  );
}
