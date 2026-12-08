import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@shared/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { useSignedUrl, extractStoragePath } from '@shared/hooks/useSignedUrl';
import { authQueryUserId, useAuthQueryGate } from '@shared/hooks/useAuthQueryGate';
import { useQueryErrorToast } from '@shared/hooks/useQueryErrorToast';
import { useToast } from '@shared/hooks/use-toast';
import { useLanguage } from '@app/providers/LanguageContext';
import { employeeProfileService } from '@services/employeeProfileService';
import { EmployeePerformanceTab } from '@modules/employees/components/EmployeePerformanceTab';
import { printAccountStatement } from '@modules/employees/lib/accountStatement';
import { getErrorMessage } from '@services/serviceError';
import { sendEmployeeTelegramTest } from '@services/telegramService';

import type {
  Advance,
  DailyOrder,
  EmployeeApp,
  EmployeeProfileProps as Props,
  ProfileVehicleAssignment,
  SalaryRecord,
} from './profile/employeeProfile.types';
import { EmployeeProfileHeader } from './profile/EmployeeProfileHeader';
import { EmployeeProfileOverview } from './profile/EmployeeProfileOverview';
import { EmployeeBasicDetails } from './profile/EmployeeBasicDetails';
import { EmployeeDocuments } from './profile/EmployeeDocuments';
import { EmployeeOperationsNav } from './profile/EmployeeOperationsNav';
import { EmployeeAppsSection } from './profile/EmployeeAppsSection';
import { EmployeeAdvancesSection } from './profile/EmployeeAdvancesSection';
import { EmployeeSalaryHistorySection } from './profile/EmployeeSalaryHistorySection';
import { EmployeeOrdersSection } from './profile/EmployeeOrdersSection';
import { EmployeeVehicleSection } from './profile/EmployeeVehicleSection';
import { useTl } from '@app/i18n/literals';

const EmployeeProfile = ({ employee, onBack, onEdit }: Readonly<Props>) => {
  const tl = useTl();
  const { t } = useTranslation();
  const { enabled, userId } = useAuthQueryGate();
  const uid = authQueryUserId(userId);
  const { toast } = useToast();
  const { isRTL } = useLanguage();
  const [activeTab, setActiveTab] = useState('overview');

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
  const assignmentsQuery = useQuery({
    queryKey: ['employee-vehicle-assignments', uid, employee.id] as const,
    enabled,
    staleTime: 5 * 60_000,
    queryFn: () => employeeProfileService.getVehicleAssignments(employee.id),
  });
  // Admin-only under RLS: the service turns a permission error into an empty list.
  const activityQuery = useQuery({
    queryKey: ['employee-activity', uid, employee.id] as const,
    enabled,
    staleTime: 5 * 60_000,
    queryFn: () => employeeProfileService.getRecentActivity(employee.id),
  });

  useQueryErrorToast(relatedDataQuery.isError, relatedDataQuery.error, undefined, relatedDataQuery.refetch);

  const advances: Advance[] = relatedDataQuery.data?.advances ?? [];
  const salaries: SalaryRecord[] = relatedDataQuery.data?.salaries ?? [];
  const employeeApps: EmployeeApp[] = relatedDataQuery.data?.employeeApps ?? [];
  const dailyOrders: DailyOrder[] = relatedDataQuery.data?.dailyOrders ?? [];
  const vehicleAssignments: ProfileVehicleAssignment[] = assignmentsQuery.data ?? [];
  const loading = relatedDataQuery.isLoading;

  const profileTabs = [
    { value: 'overview', label: t('employeeProfileOverviewTab') },
    { value: 'performance', label: t('employeeProfilePerformanceTab') },
    { value: 'dues', label: t('profileTabDues') },
    { value: 'docs', label: t('employeeProfileDocumentsTab') },
    { value: 'vehicle', label: t('profileTabVehicle') },
    { value: 'details', label: t('profileTabDetails') },
  ] as const;

  const handlePrintStatement = () => printAccountStatement({
    employee,
    salaries,
    advances,
    dir: isRTL ? 'rtl' : 'ltr',
    labels: {
      title: t('accountStatement'),
      salaries: t('accountStatementSalaries'),
      advances: t('accountStatementAdvances'),
      month: t('accountStatementMonth'),
      net: t('accountStatementNet'),
      amount: t('accountStatementAmount'),
      remaining: t('accountStatementRemaining'),
      date: t('accountStatementDate'),
      empty: t('accountStatementEmpty'),
    },
  });

  return (
    <div className="space-y-5">
      <EmployeeProfileHeader
        employee={employee}
        photoUrl={personalPhotoSigned ?? null}
        apps={employeeApps}
        onBack={onBack}
        onEdit={onEdit ? () => onEdit(employee) : undefined}
        onPrintStatement={handlePrintStatement}
        onTestTelegram={employee.telegram_chat_id ? handleTestTelegram : undefined}
        testingTelegram={testingTelegram}
      />

      <Tabs value={activeTab} onValueChange={setActiveTab}>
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
        <TabsList className="hidden h-auto w-fit flex-wrap gap-1 md:flex">
          {profileTabs.map(({ value, label }) => (
            <TabsTrigger key={value} value={value} className="min-h-11 px-4 md:min-h-9">{label}</TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="overview">
          <EmployeeProfileOverview
            employee={employee}
            advances={advances}
            salaries={salaries}
            employeeApps={employeeApps}
            dailyOrders={dailyOrders}
            loading={loading}
            vehicleAssignments={vehicleAssignments}
            activity={activityQuery.data ?? []}
            activityLoading={activityQuery.isLoading}
            onOpenTab={setActiveTab}
          />
        </TabsContent>

        <TabsContent value="performance" className="space-y-4">
          <EmployeeOperationsNav employeeName={employee.name} activeTab="orders" />
          <EmployeeOrdersSection dailyOrders={dailyOrders} loading={loading} />
          <EmployeePerformanceTab employeeId={employee.id} />
        </TabsContent>

        <TabsContent value="dues" className="space-y-4">
          <EmployeeOperationsNav employeeName={employee.name} activeTab="salaries" />
          <EmployeeSalaryHistorySection employee={employee} salaries={salaries} loading={loading} />
          <EmployeeAdvancesSection advances={advances} loading={loading} />
        </TabsContent>

        <TabsContent value="docs">
          <EmployeeDocuments employee={employee} />
        </TabsContent>

        <TabsContent value="vehicle" className="space-y-4">
          <EmployeeOperationsNav employeeName={employee.name} activeTab="vehicle" />
          <EmployeeVehicleSection assignments={vehicleAssignments} loading={assignmentsQuery.isLoading} />
        </TabsContent>

        <TabsContent value="details" className="space-y-4">
          <EmployeeBasicDetails employee={employee} />
          <EmployeeAppsSection employeeApps={employeeApps} loading={loading} />
        </TabsContent>
      </Tabs>
    </div>
  );
};

export default EmployeeProfile;
