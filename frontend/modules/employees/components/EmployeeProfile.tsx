import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ArrowRight, User, FileText, CreditCard, Clock, Package, DollarSign, Loader2, TrendingUp, Send, Phone, IdCard } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@shared/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { differenceInDays, parseISO } from 'date-fns';
import { useSignedUrl, extractStoragePath } from '@shared/hooks/useSignedUrl';
import { authQueryUserId, useAuthQueryGate } from '@shared/hooks/useAuthQueryGate';
import { useQueryErrorToast } from '@shared/hooks/useQueryErrorToast';
import { useToast } from '@shared/hooks/use-toast';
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
  residencyHeaderUrgencyClass,
  salaryTypeBadgeClass,
  salaryTypeLabel,
  statusLabels,
  statusStyles,
} from './profile/employeeProfile.utils';
import { EmployeeProfileOverview } from './profile/EmployeeProfileOverview';
import { EmployeeBasicDetails } from './profile/EmployeeBasicDetails';
import { EmployeeDocuments } from './profile/EmployeeDocuments';
import { EmployeeOperationsNav } from './profile/EmployeeOperationsNav';
import { EmployeeAppsSection } from './profile/EmployeeAppsSection';
import { EmployeeAdvancesSection } from './profile/EmployeeAdvancesSection';
import { EmployeeSalaryHistorySection } from './profile/EmployeeSalaryHistorySection';
import { EmployeeOrdersSection } from './profile/EmployeeOrdersSection';
import { useTl } from '@app/i18n/literals';

const EmployeeProfile = ({ employee, onBack, onEdit }: Readonly<Props>) => {
  const tl = useTl();
  const { t } = useTranslation();
  const { enabled, userId } = useAuthQueryGate();
  const uid = authQueryUserId(userId);
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState('overview');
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
        toast({ title: tl('تم الإرسال بنجاح'), description: tl('تم إرسال إشعار تجريبي إلى حساب التليجرام الخاص بالموظف.') });
      } else {
        toast({ title: tl('فشل إرسال الإشعار'), description: res.error || tl('تعذر الإرسال عبر البوت'), variant: 'destructive' });
      }
    } catch (err) {
      toast({ title: tl('خطأ في الاتصال'), description: getErrorMessage(err), variant: 'destructive' });
    } finally {
      setTestingTelegram(false);
    }
  };

  const relatedDataQuery = useQuery({
    queryKey: ['employee-profile', uid, employee.id] as const,
    enabled,
    staleTime: 5 * 60_000,
    queryFn: () => employeeProfileService.getRelatedData(employee.id),
  });

  useQueryErrorToast(relatedDataQuery.isError, relatedDataQuery.error, undefined, relatedDataQuery.refetch);

  const advances: Advance[] = relatedDataQuery.data?.advances ?? [];
  const salaries: SalaryRecord[] = relatedDataQuery.data?.salaries ?? [];
  const employeeApps: EmployeeApp[] = relatedDataQuery.data?.employeeApps ?? [];
  const dailyOrders: DailyOrder[] = relatedDataQuery.data?.dailyOrders ?? [];
  const loading = relatedDataQuery.isLoading;
  const profileTabs = [
    { value: 'overview', label: t('employeeProfileOverviewTab'), Icon: TrendingUp },
    { value: 'basic', label: t('employeeProfileBasicTab'), Icon: User },
    { value: 'docs', label: t('employeeProfileDocumentsTab'), Icon: FileText },
    { value: 'apps', label: t('employeeProfileAppsTab'), Icon: Package },
    { value: 'advances', label: t('employeeProfileAdvancesTab'), Icon: CreditCard },
    { value: 'attendance', label: t('employeeProfileAttendanceTab'), Icon: Clock },
    { value: 'salaries', label: t('employeeProfileSalariesTab'), Icon: DollarSign },
    { value: 'orders', label: t('employeeProfileOrdersTab'), Icon: TrendingUp },
    { value: 'performance', label: t('employeeProfilePerformanceTab'), Icon: TrendingUp },
  ] as const;

  return (
    <div className="space-y-5">
      {/* Back Button & Edit Button */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" onClick={onBack} className="min-h-11 gap-2 text-muted-foreground sm:min-h-9">
          <ArrowRight size={16} aria-hidden="true" />
          {t('backToEmployees')}
        </Button>
        <div className="flex items-center gap-2">
          {employee.telegram_chat_id && (
            <Button
              variant="outline"
              size="sm"
              onClick={handleTestTelegram}
              disabled={testingTelegram}
              className="min-h-11 gap-2 border-info/30 text-info hover:bg-info/10 sm:min-h-9"
              title={t('testTelegramNotification')}
            >
              {testingTelegram ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
              <span>{t('testTelegram')}</span>
            </Button>
          )}
          {onEdit && (
            <Button variant="outline" onClick={() => onEdit(employee)} className="min-h-11 gap-2 sm:min-h-9">
              <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
              </svg>
              {t('editData')}
            </Button>
          )}
        </div>
      </div>

      {/* Profile Card */}
      <div className="bg-card border border-border/50 shadow-sm p-4 rounded-2xl sm:p-6">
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
              <h2 className="max-w-full break-words text-xl font-bold text-foreground">{employee.name}</h2>
              <span className={statusStyles[employee.status] || 'badge-info'}>{statusLabels[employee.status] || employee.status}</span>
              <span className={salaryTypeBadgeClass(employee.salary_type)}>
                {salaryTypeLabel(employee.salary_type)}
              </span>
            </div>
            <div className="flex gap-4 mt-2 flex-wrap text-sm text-muted-foreground items-center">
              {employee.phone && <span className="inline-flex items-center gap-1"><Phone size={12} aria-hidden /> {employee.phone}</span>}
              {employee.national_id && <span className="inline-flex items-center gap-1"><IdCard size={12} aria-hidden /> {employee.national_id}</span>}
              {employee.telegram_chat_id ? (
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-xs font-semibold bg-info/10 text-info border border-info/20">
                  <Send size={11} className="shrink-0" />
                  <span>{tl('تليجرام:')}{' '}<span dir="ltr">{employee.telegram_chat_id}</span></span>
                  {employee.telegram_username && <span className="opacity-75">(@{employee.telegram_username})</span>}
                </span>
              ) : (
                <Button variant="ghost"
                  type="button"
                  onClick={() => onEdit?.(employee)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-muted text-muted-foreground hover:bg-info/10 hover:text-info transition-colors border border-border/50"
                  title={tl('انقر لربط معرّف التليجرام')}
                >
                  <Send size={11} className="shrink-0 opacity-60" />
                  <span>{t('linkTelegram')}</span>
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
                {tl('الإقامة:')}{' '}{residencyDays < 0 ? tl('منتهية') : tl('{{residencyDays}} يوم', { residencyDays })}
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
          <div className="w-full md:hidden">
            <Select value={activeTab} onValueChange={setActiveTab}>
              <SelectTrigger aria-label={t('employeeProfileSections')} className="h-11 w-full bg-background">
                <SelectValue placeholder={t('employeeProfileSections')} />
              </SelectTrigger>
              <SelectContent>
                {profileTabs.map(({ value, label }) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <TabsList className="hidden h-auto flex-wrap gap-1 bg-transparent p-0 md:flex">
            {profileTabs.map(({ value, label, Icon }) => (
              <TabsTrigger key={value} value={value} className="min-h-11 gap-1.5 md:min-h-8">
                <Icon size={14} aria-hidden="true" /> {label}
              </TabsTrigger>
            ))}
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

        <TabsContent value="apps">
          <EmployeeAppsSection employeeApps={employeeApps} loading={loading} />
        </TabsContent>

        <TabsContent value="advances">
          <EmployeeAdvancesSection advances={advances} loading={loading} />
        </TabsContent>

        {/* Tab: Attendance */}
        <TabsContent value="attendance">
          <div className="bg-card border border-border/50 shadow-sm p-6 rounded-2xl">
            <h3 className="font-semibold text-foreground mb-5">{t('attendanceRecord')}</h3>
            <p className="text-muted-foreground text-sm">{t('attendancePageHint')}</p>
          </div>
        </TabsContent>

        <TabsContent value="salaries">
          <EmployeeSalaryHistorySection employee={employee} salaries={salaries} loading={loading} />
        </TabsContent>

        <TabsContent value="performance">
          <EmployeePerformanceTab employeeId={employee.id} />
        </TabsContent>

        <TabsContent value="orders">
          <EmployeeOrdersSection dailyOrders={dailyOrders} loading={loading} />
        </TabsContent>


      </Tabs>
    </div>
  );
};

export default EmployeeProfile;
