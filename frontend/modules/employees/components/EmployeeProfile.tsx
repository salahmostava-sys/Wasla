import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Tabs, TabsContent } from '@shared/components/ui/tabs';
import { useSignedUrl, extractStoragePath } from '@shared/hooks/useSignedUrl';
import { useLanguage } from '@app/providers/LanguageContext';
import { EmployeePerformanceTab } from '@modules/employees/components/EmployeePerformanceTab';
import { printAccountStatement } from '@modules/employees/lib/accountStatement';

import type { EmployeeProfileProps as Props } from './profile/employeeProfile.types';
import { EmployeeWorkHistory } from './profile/EmployeeWorkHistory';
import { EmployeeProfileHeader } from './profile/EmployeeProfileHeader';
import { EmployeeProfileOverview } from './profile/EmployeeProfileOverview';
import { EmployeeProfileTabNav } from './profile/EmployeeProfileTabNav';
import { EmployeeBasicDetails } from './profile/EmployeeBasicDetails';
import { EmployeeDocuments } from './profile/EmployeeDocuments';
import { EmployeeOperationsNav } from './profile/EmployeeOperationsNav';
import { EmployeeAppsSection } from './profile/EmployeeAppsSection';
import { EmployeeAdvancesSection } from './profile/EmployeeAdvancesSection';
import { EmployeeSalaryHistorySection } from './profile/EmployeeSalaryHistorySection';
import { EmployeeOrdersSection } from './profile/EmployeeOrdersSection';
import { EmployeeVehicleSection } from './profile/EmployeeVehicleSection';
import { useEmployeeProfileData } from './profile/useEmployeeProfileData';
import { useEmployeeTelegramTest } from './profile/useEmployeeTelegramTest';

const EmployeeProfile = ({ employee, onBack, onEdit }: Readonly<Props>) => {
  const { t } = useTranslation();
  const { isRTL } = useLanguage();
  const [activeTab, setActiveTab] = useState('overview');

  // Signed URL for personal photo (used in profile header)
  const personalPhotoPath = extractStoragePath(employee.personal_photo_url);
  const personalPhotoSigned = useSignedUrl('employee-documents', personalPhotoPath);

  const { testingTelegram, testTelegram } = useEmployeeTelegramTest(employee.id);
  const {
    advances, salaries, employeeApps, dailyOrders, loading,
    vehicleAssignments, assignmentsLoading, activity, activityLoading,
  } = useEmployeeProfileData(employee.id);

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
        onTestTelegram={employee.telegram_chat_id ? testTelegram : undefined}
        testingTelegram={testingTelegram}
      />

      <EmployeeWorkHistory key={employee.id} employee={employee} />

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <EmployeeProfileTabNav tabs={profileTabs} activeTab={activeTab} onTabChange={setActiveTab} />

        <TabsContent value="overview">
          <EmployeeProfileOverview
            employee={employee}
            advances={advances}
            salaries={salaries}
            employeeApps={employeeApps}
            dailyOrders={dailyOrders}
            loading={loading}
            vehicleAssignments={vehicleAssignments}
            activity={activity}
            activityLoading={activityLoading}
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
          <EmployeeVehicleSection assignments={vehicleAssignments} loading={assignmentsLoading} />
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
