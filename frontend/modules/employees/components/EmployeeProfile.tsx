import { formatCurrency } from '@shared/lib/formatters';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, User, FileText, CreditCard, Clock, Package, DollarSign, Loader2, ChevronDown, ChevronUp, TrendingUp, Send, Phone, IdCard, StickyNote } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@shared/components/ui/tabs';
import { differenceInDays, parseISO } from 'date-fns';
import { useSignedUrl, extractStoragePath } from '@shared/hooks/useSignedUrl';
import { authQueryUserId, useAuthQueryGate } from '@shared/hooks/useAuthQueryGate';
import { useQueryErrorToast } from '@shared/hooks/useQueryErrorToast';
import { useToast } from '@shared/hooks/use-toast';
import { EMPTY_DATA_PLACEHOLDER } from '@modules/employees/types/employee.types';
import { employeeProfileService } from '@services/employeeProfileService';
import { EmployeePerformanceTab } from '@modules/employees/components/EmployeePerformanceTab';
import { getErrorMessage } from '@services/serviceError';
import { sendEmployeeTelegramTest } from '@services/telegramService';

import {
  Advance,
  DailyOrder,
  EmployeeApp,
  EmployeeProfileProps as Props,
  SalaryRecord,
} from './profile/employeeProfile.types';
import {
  advanceStatusLabel,
  advanceStatusStyle,
  groupOrdersByMonth,
  installmentStatusLabel,
  installmentStatusStyle,
  monthLabel,
  residencyHeaderUrgencyClass,
  salaryTypeBadgeClass,
  salaryTypeLabel,
  statusLabels,
  statusStyles,
} from './profile/employeeProfile.utils';
import { ProfileInfoField as InfoField } from './profile/EmployeeProfileComponents';
import { EmployeeProfileOverview } from './profile/EmployeeProfileOverview';
import { EmployeeBasicDetails } from './profile/EmployeeBasicDetails';
import { EmployeeDocuments } from './profile/EmployeeDocuments';
import { EmployeeOperationsNav } from './profile/EmployeeOperationsNav';

const EmployeeProfile = ({ employee, onBack, onEdit }: Readonly<Props>) => {
  const { enabled, userId } = useAuthQueryGate();
  const uid = authQueryUserId(userId);
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState('overview');
  const [expandedAdv, setExpandedAdv] = useState<string | null>(null);
  const [expandedMonth, setExpandedMonth] = useState<string | null>(null);
  const residencyDays = employee.residency_expiry
    ? differenceInDays(parseISO(employee.residency_expiry), new Date())
    : null;

  // Signed URL for personal photo (used in profile header)
  const personalPhotoPath = extractStoragePath(employee.personal_photo_url);
  const personalPhotoSigned = useSignedUrl('employee-documents', personalPhotoPath);

  const [testingTelegram, setTestingTelegram] = useState(false);

  const handleTestTelegram = async () => {
    if (!employee.telegram_chat_id) return;
    setTestingTelegram(true);
    try {
      const res = await sendEmployeeTelegramTest(employee.id);
      if (res.success) {
        toast({ title: 'تم الإرسال بنجاح', description: 'تم إرسال إشعار تجريبي إلى حساب التليجرام الخاص بالموظف.' });
      } else {
        toast({ title: 'فشل إرسال الإشعار', description: res.error || 'تعذر الإرسال عبر البوت', variant: 'destructive' });
      }
    } catch (err) {
      toast({ title: 'خطأ في الاتصال', description: getErrorMessage(err), variant: 'destructive' });
    } finally {
      setTestingTelegram(false);
    }
  };

  const relatedDataQuery = useQuery({
    queryKey: ['employee-profile', uid, employee.id] as const,
    enabled,
    staleTime: 60_000,
    queryFn: () => employeeProfileService.getRelatedData(employee.id),
  });

  useQueryErrorToast(relatedDataQuery.isError, relatedDataQuery.error, undefined, relatedDataQuery.refetch);

  const advances: Advance[] = relatedDataQuery.data?.advances ?? [];
  const salaries: SalaryRecord[] = relatedDataQuery.data?.salaries ?? [];
  const employeeApps: EmployeeApp[] = relatedDataQuery.data?.employeeApps ?? [];
  const dailyOrders: DailyOrder[] = relatedDataQuery.data?.dailyOrders ?? [];
  const loading = relatedDataQuery.isLoading;

  return (
    <div className="space-y-5">
      {/* Back Button & Edit Button */}
      <div className="flex items-center justify-between gap-4">
        <Button variant="ghost" onClick={onBack} className="gap-2 text-muted-foreground">
          <ArrowRight size={16} />
          العودة للقائمة
        </Button>
        <div className="flex items-center gap-2">
          {employee.telegram_chat_id && (
            <Button
              variant="outline"
              size="sm"
              onClick={handleTestTelegram}
              disabled={testingTelegram}
              className="gap-2 border-sky-500/30 text-sky-600 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/30"
              title="إرسال إشعار تجريبي عبر التليجرام"
            >
              {testingTelegram ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
              <span>اختبار التليجرام</span>
            </Button>
          )}
          {onEdit && (
            <Button variant="outline" onClick={() => onEdit(employee)} className="gap-2">
              <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
              </svg>
              تعديل البيانات
            </Button>
          )}
        </div>
      </div>

      {/* Profile Card */}
      <div className="bg-card border border-border/50 shadow-sm p-6 rounded-2xl">
        <div className="flex items-start gap-5 flex-wrap">
          <div className="w-16 h-16 rounded-2xl overflow-hidden flex-shrink-0">
            {personalPhotoSigned && (
              <img src={personalPhotoSigned} width={64} height={64} className="w-full h-full object-cover" alt="" />
            )}
            {!personalPhotoSigned && employee.personal_photo_url && (
              <div className="w-full h-full bg-muted flex items-center justify-center">
                <Loader2 size={16} className="animate-spin text-muted-foreground" />
              </div>
            )}
            {!personalPhotoSigned && !employee.personal_photo_url && (
              <div className="w-full h-full bg-muted flex items-center justify-center">
                <svg xmlns="http://www.w3.org/2000/svg" className="w-8 h-8 text-muted-foreground/40" viewBox="0 0 24 24" fill="currentColor"><path d="M12 12c2.7 0 4.8-2.1 4.8-4.8S14.7 2.4 12 2.4 7.2 4.5 7.2 7.2 9.3 12 12 12zm0 2.4c-3.2 0-9.6 1.6-9.6 4.8v2.4h19.2v-2.4c0-3.2-6.4-4.8-9.6-4.8z"/></svg>
              </div>
            )}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-3 flex-wrap">
              <h2 className="text-xl font-bold text-foreground">{employee.name}</h2>
              <span className={statusStyles[employee.status] || 'badge-info'}>{statusLabels[employee.status] || employee.status}</span>
              <span className={salaryTypeBadgeClass(employee.salary_type)}>
                {salaryTypeLabel(employee.salary_type)}
              </span>
            </div>
            <div className="flex gap-4 mt-2 flex-wrap text-sm text-muted-foreground items-center">
              {employee.phone && <span className="inline-flex items-center gap-1"><Phone size={12} aria-hidden /> {employee.phone}</span>}
              {employee.national_id && <span className="inline-flex items-center gap-1"><IdCard size={12} aria-hidden /> {employee.national_id}</span>}
              {employee.telegram_chat_id ? (
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-xs font-semibold bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20">
                  <Send size={11} className="shrink-0" />
                  <span>تليجرام: <span dir="ltr">{employee.telegram_chat_id}</span></span>
                  {employee.telegram_username && <span className="opacity-75">(@{employee.telegram_username})</span>}
                </span>
              ) : (
                <Button variant="ghost"
                  type="button"
                  onClick={() => onEdit?.(employee)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-muted text-muted-foreground hover:bg-sky-500/10 hover:text-sky-600 transition-colors border border-border/50"
                  title="انقر لربط معرّف التليجرام"
                >
                  <Send size={11} className="shrink-0 opacity-60" />
                  <span>ربط التليجرام</span>
                </Button>
              )}
            </div>
            <div className="flex gap-2 mt-3 flex-wrap">
              {employeeApps.map(ea => (
                <span key={ea.id} className="badge-info">{ea.apps?.name || ea.app_id}</span>
              ))}
            </div>
          </div>
          <div className="text-end">
            {residencyDays !== null && (
              <div className={`text-sm font-medium ${residencyHeaderUrgencyClass(residencyDays)}`}>
                الإقامة: {residencyDays < 0 ? 'منتهية' : `${residencyDays} يوم`}
              </div>
            )}
            {employee.job_title && (
              <div className="text-sm text-muted-foreground mt-1">{employee.job_title}</div>
            )}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-muted/50 p-1">
          <TabsList className="h-auto flex-wrap gap-1 bg-transparent p-0">
            <TabsTrigger value="overview" className="gap-1.5"><TrendingUp size={14} /> نظرة عامة</TabsTrigger>
            <TabsTrigger value="basic" className="gap-1.5"><User size={14} /> البيانات الأساسية</TabsTrigger>
            <TabsTrigger value="docs" className="gap-1.5"><FileText size={14} /> الوثائق والتواريخ</TabsTrigger>
            <TabsTrigger value="apps" className="gap-1.5"><Package size={14} /> التطبيقات</TabsTrigger>
            <TabsTrigger value="advances" className="gap-1.5"><CreditCard size={14} /> السلف</TabsTrigger>
            <TabsTrigger value="attendance" className="gap-1.5"><Clock size={14} /> الحضور</TabsTrigger>
            <TabsTrigger value="salaries" className="gap-1.5"><DollarSign size={14} /> الرواتب الشهرية</TabsTrigger>
            <TabsTrigger value="orders" className="gap-1.5"><TrendingUp size={14} /> الطلبات الشهرية</TabsTrigger>
            <TabsTrigger value="performance" className="gap-1.5"><TrendingUp size={14} /> الأداء</TabsTrigger>
          </TabsList>
          <EmployeeOperationsNav employeeName={employee.name} activeTab={activeTab} />
        </div>

        <TabsContent value="overview">
          <EmployeeProfileOverview
            employee={employee}
            advances={advances}
            salaries={salaries}
            employeeApps={employeeApps}
            dailyOrders={dailyOrders}
            loading={loading}
          />
        </TabsContent>

        <TabsContent value="basic">
          <EmployeeBasicDetails employee={employee} />
        </TabsContent>

        <TabsContent value="docs">
          <EmployeeDocuments employee={employee} />
        </TabsContent>

        {/* Tab: Apps */}
        <TabsContent value="apps">
          <div className="bg-card border border-border/50 shadow-sm p-6 rounded-2xl">
            <h3 className="font-semibold text-foreground mb-5">التطبيقات المرتبطة</h3>
            {loading && <p className="text-muted-foreground text-sm">جارٍ التحميل...</p>}
            {!loading && employeeApps.length === 0 && (
              <p className="text-muted-foreground text-sm">لا توجد تطبيقات مرتبطة</p>
            )}
            {!loading && employeeApps.length > 0 && (
              <div className="space-y-3">
                {employeeApps.map(ea => (
                  <div key={ea.id} className="flex items-center justify-between p-4 bg-muted/30 rounded-lg">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center text-sm font-bold">
                        {(ea.apps?.name || '?').charAt(0)}
                      </div>
                      <div>
                        <span className="font-medium text-foreground">{ea.apps?.name || ea.app_id}</span>
                        {ea.username && <p className="text-xs text-muted-foreground">{ea.username}</p>}
                      </div>
                    </div>
                    <span className={ea.status === 'active' ? 'badge-success' : 'badge-warning'}>
                      {ea.status === 'active' ? 'نشط' : 'موقوف'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </TabsContent>

        {/* Tab: Advances */}
        <TabsContent value="advances">
          <div className="bg-card border border-border/50 shadow-sm p-6 rounded-2xl">
            <h3 className="font-semibold text-foreground mb-5">السلف</h3>
            {loading && <p className="text-muted-foreground text-sm">جارٍ التحميل...</p>}
            {!loading && advances.length === 0 && (
              <p className="text-muted-foreground text-sm">لا توجد سلف مسجلة</p>
            )}
            {!loading && advances.length > 0 && (
              <div className="space-y-3">
                {advances.map(adv => {
                  const paid = (adv.advance_installments || []).filter(i => i.status === 'deducted').reduce((s, i) => s + i.amount, 0);
                  const remaining = adv.amount - paid;
                  const isExpanded = expandedAdv === adv.id;
                  return (
                    <div key={adv.id} className="border border-border/50 rounded-lg overflow-hidden">
                      <Button variant="ghost"
                        type="button"
                        className="w-full p-4 bg-muted/20 hover:bg-muted/40 transition-colors text-start"
                        onClick={() => setExpandedAdv(isExpanded ? null : adv.id)}
                        aria-expanded={isExpanded}
                      >
                        <div className="flex justify-between items-start">
                          <div>
                            <p className="font-medium text-foreground">{formatCurrency(adv.amount)}</p>
                            <p className="text-sm text-muted-foreground">قسط شهري: {formatCurrency(adv.monthly_amount)} · تاريخ الصرف: {adv.disbursement_date}</p>
                          </div>
                          <span className={advanceStatusStyle[adv.status] || 'badge-info'}>
                            {advanceStatusLabel[adv.status] || adv.status}
                          </span>
                        </div>
                        <div className="mt-2 text-xs text-muted-foreground">
                          مدفوع: {formatCurrency(paid)} — متبقي: {formatCurrency(remaining)}
                        </div>
                        {adv.note && <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground"><StickyNote size={11} aria-hidden /> {adv.note}</p>}
                      </Button>
                      {isExpanded && adv.advance_installments && adv.advance_installments.length > 0 && (
                        <div className="overflow-x-auto">
                          <table className="data-table data-table-compact w-full text-xs">
                            <thead>
                              <tr className="border-t border-border/30 bg-muted/10">
                                <th className="ta-th p-2">الشهر</th>
                                <th className="ta-th p-2">المبلغ</th>
                                <th className="ta-th p-2">الحالة</th>
                                <th className="ta-th p-2">تاريخ الخصم</th>
                              </tr>
                            </thead>
                            <tbody>
                              {adv.advance_installments.map(inst => (
                                <tr key={inst.id} className="border-t border-border/20">
                                  <td className="p-2">{inst.month_year}</td>
                                  <td className="p-2">{formatCurrency(inst.amount)}</td>
                                  <td className="p-2">
                                    <span className={installmentStatusStyle[inst.status] ?? ''}>
                                      {installmentStatusLabel[inst.status] || inst.status}
                                    </span>
                                  </td>
                                  <td className="p-2 text-muted-foreground">{inst.deducted_at ? inst.deducted_at.slice(0, 10) : EMPTY_DATA_PLACEHOLDER}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </TabsContent>

        {/* Tab: Attendance */}
        <TabsContent value="attendance">
          <div className="bg-card border border-border/50 shadow-sm p-6 rounded-2xl">
            <h3 className="font-semibold text-foreground mb-5">سجل الحضور</h3>
            <p className="text-muted-foreground text-sm">يمكن مراجعة سجل الحضور من صفحة الحضور والانصراف</p>
          </div>
        </TabsContent>

        {/* Tab: Salaries — unified salary config and monthly payroll history */}
        <TabsContent value="salaries">
          <div className="space-y-4">
            {/* Salary System & Config Card */}
            <div className="bg-card border border-border/60 shadow-2xs p-5 rounded-2xl">
              <h3 className="font-bold text-base text-foreground mb-4">نظام وتفاصيل الراتب</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <InfoField label="نوع نظام الراتب" value={employee.salary_type === 'orders' ? 'طلبات حسب الإنجاز (Orders)' : 'دوام ثابت براتب (Shift)'} />
                {employee.salary_type === 'shift' && (
                  <InfoField label="الراتب الشهري الأساسي" value={`${employee.base_salary?.toLocaleString('en-US')} ر.س`} dir="ltr" />
                )}
              </div>
            </div>

            {/* Monthly Payroll History */}
            <div className="bg-card border border-border/60 shadow-2xs p-6 rounded-2xl">
              <h3 className="font-bold text-lg text-foreground mb-1">سجل الرواتب الشهرية</h3>
              <p className="text-xs text-muted-foreground mb-5">تفصيل كشوفات الرواتب المدفوعة والمعتمدة لكل شهر</p>
            {loading && <p className="text-muted-foreground text-sm">جارٍ التحميل...</p>}
            {!loading && salaries.length === 0 && (
              <p className="text-muted-foreground text-sm">لا يوجد سجل رواتب</p>
            )}
            {!loading && salaries.length > 0 && (() => {
              const totalNet   = salaries.reduce((s, r) => s + r.net_salary, 0);
              const totalBase  = salaries.reduce((s, r) => s + r.base_salary, 0);
              const totalDeduct = salaries.reduce((s, r) => s + r.attendance_deduction + r.advance_deduction + r.external_deduction + r.manual_deduction, 0);
              const approvedCount = salaries.filter(s => s.is_approved).length;
              return (
                <div className="space-y-5">
                  {/* Summary cards */}
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    <div className="bg-success/10 rounded-xl p-3 text-center">
                      <p className="text-xs text-muted-foreground mb-1">إجمالي الصافي</p>
                      <p className="text-lg font-bold text-success">{totalNet.toLocaleString('en-US')}</p>
                      <p className="text-[10px] text-muted-foreground">ر.س</p>
                    </div>
                    <div className="bg-primary/10 rounded-xl p-3 text-center">
                      <p className="text-xs text-muted-foreground mb-1">إجمالي الأساسي</p>
                      <p className="text-lg font-bold text-primary">{totalBase.toLocaleString('en-US')}</p>
                      <p className="text-[10px] text-muted-foreground">ر.س</p>
                    </div>
                    <div className="bg-destructive/10 rounded-xl p-3 text-center">
                      <p className="text-xs text-muted-foreground mb-1">إجمالي الخصومات</p>
                      <p className="text-lg font-bold text-destructive">{totalDeduct.toLocaleString('en-US')}</p>
                      <p className="text-[10px] text-muted-foreground">ر.س</p>
                    </div>
                    <div className="bg-muted/60 rounded-xl p-3 text-center">
                      <p className="text-xs text-muted-foreground mb-1">شهور معتمدة</p>
                      <p className="text-lg font-bold text-foreground">{approvedCount}/{salaries.length}</p>
                      <p className="text-[10px] text-muted-foreground">شهر</p>
                    </div>
                  </div>

                  {/* Detail table */}
                  <div className="overflow-x-auto rounded-lg border border-border/40">
                    <table className="data-table w-full text-sm">
                      <thead>
                        <tr className="ta-thead">
                          <th className="ta-th p-3">الشهر</th>
                          <th className="ta-th p-3">الأساسي</th>
                          <th className="ta-th p-3">البدلات</th>
                          <th className="ta-th p-3">الخصومات</th>
                          <th className="ta-th p-3 text-foreground">الصافي</th>
                          <th className="ta-th p-3">الحالة</th>
                        </tr>
                      </thead>
                      <tbody>
                        {salaries.map((s, idx) => {
                          const totalDed = s.attendance_deduction + s.advance_deduction + s.external_deduction + s.manual_deduction;
                          return (
                            <tr key={s.id} className={`border-b border-border/20 ${idx % 2 === 0 ? '' : 'bg-muted/10'}`}>
                              <td className="p-3 font-medium">{monthLabel(s.month_year)}</td>
                              <td className="p-3 text-muted-foreground">{s.base_salary.toLocaleString('en-US')}</td>
                              <td className="p-3 text-success">{s.allowances > 0 ? `+${s.allowances.toLocaleString('en-US')}` : EMPTY_DATA_PLACEHOLDER}</td>
                              <td className="p-3 text-destructive">{totalDed > 0 ? `-${totalDed.toLocaleString('en-US')}` : EMPTY_DATA_PLACEHOLDER}</td>
                              <td className="p-3 font-bold text-success">{formatCurrency(s.net_salary)}</td>
                              <td className="ta-td p-3">
                                <span className={s.is_approved ? 'badge-success' : 'badge-warning'}>
                                  {s.is_approved ? 'معتمد' : 'معلق'}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                      {/* Total row */}
                      <tfoot>
                        <tr className="bg-muted/40 border-t-2 border-border/60 font-semibold">
                          <td className="p-3 text-foreground">الإجمالي</td>
                          <td className="p-3 text-foreground">{totalBase.toLocaleString('en-US')}</td>
                          <td className="p-3 text-success">{salaries.reduce((s,r)=>s+r.allowances,0) > 0 ? `+${salaries.reduce((s,r)=>s+r.allowances,0).toLocaleString('en-US')}` : EMPTY_DATA_PLACEHOLDER}</td>
                          <td className="p-3 text-destructive">-{totalDeduct.toLocaleString('en-US')}</td>
                          <td className="p-3 text-success text-base">{formatCurrency(totalNet)}</td>
                          <td className="ta-td p-3 text-muted-foreground">{approvedCount}/{salaries.length} معتمد</td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      </TabsContent>

        <TabsContent value="performance">
          <EmployeePerformanceTab employeeId={employee.id} />
        </TabsContent>

        {/* Tab 8: Monthly Orders */}
        <TabsContent value="orders">
          <div className="bg-card border border-border/50 shadow-sm p-6 rounded-2xl">
            <h3 className="font-semibold text-foreground mb-1">الطلبات الشهرية</h3>
            <p className="text-xs text-muted-foreground mb-5">إجمالي الطلبات المنجزة لكل شهر مع التفصيل</p>
            {loading && <p className="text-muted-foreground text-sm">جارٍ التحميل...</p>}
            {!loading && dailyOrders.length === 0 && (
              <div className="text-center py-12">
                <TrendingUp size={36} className="mx-auto text-muted-foreground/30 mb-3" />
                <p className="text-muted-foreground text-sm">لا توجد طلبات مسجلة لهذا المندوب</p>
              </div>
            )}
            {!loading && dailyOrders.length > 0 && (() => {
              const monthlyData = groupOrdersByMonth(dailyOrders);
              const grandTotal  = dailyOrders.reduce((s, o) => s + o.orders_count, 0);
              const avgPerMonth = Math.round(grandTotal / monthlyData.length);
              const bestMonth   = monthlyData.reduce((best, m) => m.total > best.total ? m : best, monthlyData[0]);

              return (
                <div className="space-y-5">
                  {/* Summary strip */}
                  <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                    <div className="bg-primary/10 rounded-xl p-3 text-center">
                      <p className="text-xs text-muted-foreground mb-1">إجمالي الطلبات</p>
                      <p className="text-2xl font-bold text-primary">{grandTotal.toLocaleString('en-US')}</p>
                      <p className="text-[10px] text-muted-foreground">طلب</p>
                    </div>
                    <div className="bg-muted/60 rounded-xl p-3 text-center">
                      <p className="text-xs text-muted-foreground mb-1">متوسط شهري</p>
                      <p className="text-2xl font-bold text-foreground">{avgPerMonth.toLocaleString('en-US')}</p>
                      <p className="text-[10px] text-muted-foreground">طلب/شهر</p>
                    </div>
                    <div className="bg-success/10 rounded-xl p-3 text-center">
                      <p className="text-xs text-muted-foreground mb-1">أفضل شهر</p>
                      <p className="text-lg font-bold text-success">{bestMonth.total.toLocaleString('en-US')}</p>
                      <p className="text-[10px] text-muted-foreground">{bestMonth.label}</p>
                    </div>
                  </div>

                  {/* Monthly accordion */}
                  <div className="space-y-2">
                    {monthlyData.map(m => {
                      const isOpen = expandedMonth === m.month;
                      const pct = grandTotal > 0 ? Math.round((m.total / grandTotal) * 100) : 0;
                      return (
                        <div key={m.month} className="border border-border/40 rounded-xl overflow-hidden">
                          {/* Month header */}
                          <Button variant="ghost" type="button"
                            className="w-full flex items-center justify-between p-4 hover:bg-muted/30 transition-colors"
                            onClick={() => setExpandedMonth(isOpen ? null : m.month)}
                          >
                            <div className="flex items-center gap-3">
                              {isOpen
                                ? <ChevronUp size={16} className="text-muted-foreground" />
                                : <ChevronDown size={16} className="text-muted-foreground" />}
                              <span className="font-semibold text-foreground">{m.label}</span>
                              {/* App pills */}
                              <div className="flex gap-1 flex-wrap">
                                {m.byApp.map(a => (
                                  <span
                                    key={a.appName}
                                    className="text-[10px] px-2 py-0.5 rounded-full font-medium"
                                    style={a.color
                                      ? { background: a.color + '22', color: a.color }
                                      : { background: 'var(--ds-surface-container)', color: 'var(--ds-on-surface-variant)' }
                                    }
                                  >
                                    {a.appName}: {a.count}
                                  </span>
                                ))}
                              </div>
                            </div>
                            <div className="flex items-center gap-3 flex-shrink-0">
                              {/* Progress bar */}
                              <div className="hidden md:flex items-center gap-2">
                                <div className="w-20 h-1.5 bg-muted rounded-full overflow-hidden">
                                  <div className="h-full bg-primary rounded-full" style={{ width: `${pct}%` }} />
                                </div>
                                <span className="text-xs text-muted-foreground">{pct}%</span>
                              </div>
                              <span className="text-lg font-bold text-primary">{m.total.toLocaleString('en-US')}</span>
                              <span className="text-xs text-muted-foreground">طلب</span>
                            </div>
                          </Button>

                          {/* Day breakdown */}
                          {isOpen && (
                            <div className="border-t border-border/30 overflow-x-auto">
                              <table className="data-table data-table-compact w-full text-xs">
                                <thead>
                                  <tr className="bg-muted/20">
                                    <th className="ta-th p-2.5">التاريخ</th>
                                    <th className="ta-th p-2.5">التطبيق</th>
                                    <th className="ta-th p-2.5 text-foreground">الطلبات</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {[...m.days].sort((a, b) => b.date.localeCompare(a.date)).map(d => (
                                    <tr key={d.id} className="border-t border-border/20 hover:bg-muted/10">
                                      <td className="p-2.5 text-muted-foreground">{d.date}</td>
                                      <td className="p-2.5">
                                        <span className="font-medium text-foreground">{d.apps?.name || d.app_id}</span>
                                      </td>
                                      <td className="p-2.5 font-semibold text-primary">{d.orders_count}</td>
                                    </tr>
                                  ))}
                                </tbody>
                                <tfoot>
                                  <tr className="border-t-2 border-border/40 bg-muted/20 font-semibold">
                                    <td className="p-2.5" colSpan={2}>إجمالي {m.label}</td>
                                    <td className="p-2.5 text-primary">{m.total}</td>
                                  </tr>
                                </tfoot>
                              </table>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}
          </div>
        </TabsContent>


      </Tabs>
    </div>
  );
};

export default EmployeeProfile;
