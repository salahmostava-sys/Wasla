import { TableScrollRegion } from '@shared/components/ui/table-scroll-region';
import { useTranslation } from 'react-i18next';
import { formatCurrency } from '@shared/lib/formatters';
import { EMPTY_DATA_PLACEHOLDER } from '@modules/employees/lib/employeeColumns';
import type { Employee, SalaryRecord } from './employeeProfile.types';
import { ProfileInfoField } from './EmployeeProfileComponents';
import { monthLabel } from './employeeProfile.utils';
import { TableStatusPanel } from '@shared/components/ui/table-status-panel';
import { useTl } from '@app/i18n/literals';

interface EmployeeSalaryHistorySectionProps {
  employee: Employee;
  salaries: SalaryRecord[];
  loading: boolean;
}

function totalDeductions(salary: SalaryRecord) {
  return salary.attendance_deduction
    + salary.advance_deduction
    + salary.external_deduction
    + salary.manual_deduction;
}

export function EmployeeSalaryHistorySection({
  employee,
  salaries,
  loading,
}: Readonly<EmployeeSalaryHistorySectionProps>) {
  const tl = useTl();
  const { t } = useTranslation();
  const totalNet = salaries.reduce((sum, salary) => sum + salary.net_salary, 0);
  const totalBase = salaries.reduce((sum, salary) => sum + salary.base_salary, 0);
  const totalAllowances = salaries.reduce((sum, salary) => sum + salary.allowances, 0);
  const totalDeducted = salaries.reduce((sum, salary) => sum + totalDeductions(salary), 0);
  const approvedCount = salaries.filter((salary) => salary.is_approved).length;

  return (
    <section className="space-y-4" aria-labelledby="employee-salary-heading">
      <div className="rounded-2xl border border-border/60 bg-card p-4 shadow-2xs sm:p-5">
        <h3 id="employee-salary-heading" className="mb-4 text-base font-bold text-foreground">
          {tl('نظام وتفاصيل الراتب')}
        </h3>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <ProfileInfoField
            label={tl('نوع نظام الراتب')}
            value={employee.salary_type === 'orders' ? 'طلبات حسب الإنجاز (Orders)' : 'دوام ثابت براتب (Shift)'}
          />
          {employee.salary_type === 'shift' && (
            <ProfileInfoField
              label={tl('الراتب الشهري الأساسي')}
              value={formatCurrency(employee.base_salary)}
              dir="ltr"
            />
          )}
        </div>
      </div>

      <div className="rounded-2xl border border-border/60 bg-card p-4 shadow-2xs sm:p-6">
        <h3 className="mb-1 text-lg font-bold text-foreground">{tl('سجل الرواتب الشهرية')}</h3>
        <p className="mb-5 text-xs text-muted-foreground">{tl('تفصيل كشوفات الرواتب المدفوعة والمعتمدة لكل شهر')}</p>
        {loading && <p className="text-sm text-muted-foreground" role="status">{t('loading')}</p>}
        {!loading && salaries.length === 0 && <TableStatusPanel status="empty" title={tl('لا يوجد سجل رواتب')} description={tl('تظهر هنا الرواتب المعتمدة لهذا الموظف بعد اعتماد أول مسيّر.')} className="min-h-32 py-6" />}
        {!loading && salaries.length > 0 && (
          <div className="space-y-5">
            <dl className="grid grid-cols-1 gap-3 md:grid-cols-4">
              <div className="rounded-xl bg-success/10 p-3 text-center">
                <dt className="mb-1 text-xs text-muted-foreground">{tl('إجمالي الصافي')}</dt>
                <dd className="font-mono text-lg font-bold text-success">{formatCurrency(totalNet)}</dd>
              </div>
              <div className="rounded-xl bg-primary/10 p-3 text-center">
                <dt className="mb-1 text-xs text-muted-foreground">{tl('إجمالي الأساسي')}</dt>
                <dd className="font-mono text-lg font-bold text-primary">{formatCurrency(totalBase)}</dd>
              </div>
              <div className="rounded-xl bg-destructive/10 p-3 text-center">
                <dt className="mb-1 text-xs text-muted-foreground">{tl('إجمالي الخصومات')}</dt>
                <dd className="font-mono text-lg font-bold text-destructive">{formatCurrency(totalDeducted)}</dd>
              </div>
              <div className="rounded-xl bg-muted/60 p-3 text-center">
                <dt className="mb-1 text-xs text-muted-foreground">{tl('شهور معتمدة')}</dt>
                <dd className="font-mono text-lg font-bold text-foreground">{approvedCount}/{salaries.length}</dd>
              </div>
            </dl>

            <TableScrollRegion ariaLabel={tl('سجل الرواتب الشهرية')}>
              <table className="data-table w-full text-sm">
                <thead>
                  <tr>
                    <th scope="col">{tl('الشهر')}</th>
                    <th scope="col" className="data-table-numeric">{tl('الأساسي')}</th>
                    <th scope="col" className="data-table-numeric">{tl('البدلات')}</th>
                    <th scope="col" className="data-table-numeric">{tl('الخصومات')}</th>
                    <th scope="col" className="data-table-numeric">{tl('الصافي')}</th>
                    <th scope="col">{tl('الحالة')}</th>
                  </tr>
                </thead>
                <tbody>
                  {salaries.map((salary) => {
                    const deducted = totalDeductions(salary);
                    return (
                      <tr key={salary.id}>
                        <td className="font-medium">{monthLabel(salary.month_year)}</td>
                        <td className="data-table-numeric text-muted-foreground">{formatCurrency(salary.base_salary)}</td>
                        <td className="data-table-numeric text-success">
                          {salary.allowances > 0 ? `+${formatCurrency(salary.allowances)}` : EMPTY_DATA_PLACEHOLDER}
                        </td>
                        <td className="data-table-numeric text-destructive">
                          {deducted > 0 ? `-${formatCurrency(deducted)}` : EMPTY_DATA_PLACEHOLDER}
                        </td>
                        <td className="data-table-numeric font-bold text-success">{formatCurrency(salary.net_salary)}</td>
                        <td>
                          <span className={salary.is_approved ? 'badge-success' : 'badge-warning'}>
                            {salary.is_approved ? tl('معتمد') : tl('معلق')}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-border/60 bg-muted/40 font-semibold">
                    <td>{tl('الإجمالي')}</td>
                    <td className="data-table-numeric">{formatCurrency(totalBase)}</td>
                    <td className="data-table-numeric text-success">
                      {totalAllowances > 0 ? `+${formatCurrency(totalAllowances)}` : EMPTY_DATA_PLACEHOLDER}
                    </td>
                    <td className="data-table-numeric text-destructive">-{formatCurrency(totalDeducted)}</td>
                    <td className="data-table-numeric text-base text-success">{formatCurrency(totalNet)}</td>
                    <td className="text-muted-foreground">{tl('{{approvedCount}}/{{salariesCount}} معتمد', { approvedCount, salariesCount: salaries.length })}</td>
                  </tr>
                </tfoot>
              </table>
            </TableScrollRegion>
          </div>
        )}
      </div>
    </section>
  );
}
