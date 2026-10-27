import { formatCurrency } from '@shared/lib/formatters';

import type React from 'react';
import { Button } from '@shared/components/ui/button';
import { CheckCircle, Printer, BadgeCheck, CreditCard } from 'lucide-react';
import { statusLabels, statusStyles, SALARY_CARD_SKELETON_KEYS } from '@modules/salaries/lib/salaryConstants';
import type { SalaryRow } from '@modules/salaries/types/salary.types';
import { Skeleton } from '@shared/components/ui/skeleton';
import { getSalaryApprovalBlockReason } from '@modules/salaries/lib/salaryDomain';
import type { SalarySlipPayrollDeliveryStatus } from '@services/telegramService';
import { SalarySlipTelegramStatusBadge } from './SalarySlipTelegramStatusBadge';
import type { SalaryRowOperation } from '../hooks/useSalaryPersistence';
import { useTl } from '@app/i18n/literals';
import { TableStatusPanel } from '@shared/components/ui/table-status-panel';

interface SalaryCardsViewProps {
  loadingData: boolean;
  filtered: SalaryRow[];
  computeRow: (r: SalaryRow) => { totalPlatformSalary: number; totalAdditions: number; totalWithSalary: number; totalDeductions: number; netSalary: number; remaining: number };
  approveRow: (id: string) => void;
  pendingRowOperations: Readonly<Record<string, SalaryRowOperation>>;
  approveAllPending: boolean;
  markAsPaid: (row: SalaryRow) => void;
  setPayslipRow: React.Dispatch<React.SetStateAction<SalaryRow | null>>;
  telegramDeliveryStatusByEmployee: Record<string, SalarySlipPayrollDeliveryStatus>;
  /** Approval and payment have separate authoritative payroll capabilities. */
  canApprove: boolean;
  canPay: boolean;
}

export function SalaryCardsView(props: Readonly<SalaryCardsViewProps>) {
  const tl = useTl();
  const {
    loadingData,
    filtered,
    computeRow,
    approveRow,
    pendingRowOperations,
    approveAllPending,
    markAsPaid,
    setPayslipRow,
    telegramDeliveryStatusByEmployee,
    canApprove,
    canPay,
  } = props;

  return (
    <div>
      {loadingData && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
          {SALARY_CARD_SKELETON_KEYS.map((skeletonKey) => (
            <Skeleton key={skeletonKey} className="bg-card border border-border/50 p-4 space-y-2 rounded-lg">
              <Skeleton className="h-4 w-3/4 bg-muted/60" />
              <Skeleton className="h-3 w-1/2 bg-muted/60" />
              <Skeleton className="h-8 mt-3 bg-muted/60" />
            </Skeleton>
          ))}
        </div>
      )}
      {!loadingData && filtered.length === 0 && (
        <TableStatusPanel
          status="empty"
          title={tl('لا يوجد موظفون لهذا الشهر')}
          description={tl('غيّر البحث أو الفلاتر، أو اختر شهراً آخر.')}
          className="rounded-xl border border-border/50"
        />
      )}
      {!loadingData && filtered.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
          {filtered.map(r => {
            const c = computeRow(r);
            const needsApproval = r.status === 'pending' || !!r.isDirty;
            const approvalBlockReason = getSalaryApprovalBlockReason(r);
            const pendingOperation = pendingRowOperations[r.id];
            const rowPending = pendingOperation !== undefined;
            return (
              <div key={r.id} className="bg-card border border-border/50 p-4 hover:shadow-card-hover transition-shadow flex flex-col gap-3 rounded-lg">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-full bg-primary/10 text-primary flex items-center justify-center text-sm font-bold flex-shrink-0">
                    {r.employeeName.slice(0, 1)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-foreground truncate">{r.employeeName}</p>
                    <p className="text-xs text-muted-foreground truncate">{r.jobTitle}</p>
                  </div>
                  <span className={statusStyles[r.status]}>{statusLabels[r.status]}</span>
                  {r.snapshotStale && !r.isDirty && (
                    <span
                      className="inline-flex items-center justify-center h-5 w-5 rounded-full bg-destructive/20 text-destructive border border-destructive/40 text-xs font-bold cursor-help"
                      title={tl('بيانات الطلبات تغيّرت منذ الاعتماد — أعد الاعتماد لتحديث الأرقام')}
                    >
                      !
                    </span>
                  )}
                </div>
                {r.registeredApps.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {r.registeredApps.map(app => (
                      <span key={app} className="text-xs px-1.5 py-0.5 rounded-md font-medium bg-muted text-muted-foreground">
                        {app}: {r.platformOrders[app] || 0}
                      </span>
                    ))}
                  </div>
                )}
                {approvalBlockReason && (
                  <div className="text-xs bg-destructive/10 rounded px-2 py-1 text-destructive border border-destructive/30">
                    {approvalBlockReason}
                  </div>
                )}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
                  <div className="bg-muted/40 rounded-lg p-2">
                    <p className="text-muted-foreground">{tl('الراتب الأساسي')}</p>
                    <p className="font-bold text-primary">{formatCurrency(c.totalPlatformSalary)}</p>
                  </div>
                  <div className="bg-muted/40 rounded-lg p-2">
                    <p className="text-muted-foreground">{tl('المستقطعات')}</p>
                    <p className="font-bold text-destructive">{c.totalDeductions > 0 ? `-${c.totalDeductions.toLocaleString('en-US')}` : '—'} {c.totalDeductions > 0 ? tl('ر.س') : ''}</p>
                  </div>
                </div>
                {r.advanceDeduction > 0 && (
                  <div className="flex items-center gap-1 text-xs bg-warning/10 rounded px-2 py-1 text-warning border border-warning/30">
                    <CreditCard size={11} aria-hidden />{' '}{tl('قسط سلفة:')}{' '}<span className="font-bold">{formatCurrency(r.advanceDeduction)}</span>
                  </div>
                )}
                <div className="flex items-center justify-between bg-success/10 rounded-lg px-3 py-2 mt-auto">
                  <span className="text-xs text-muted-foreground">{tl('الصافي')}</span>
                  <span className="text-base font-semibold text-success">{formatCurrency(c.netSalary)}</span>
                </div>
                <div className="flex gap-2">
                  <SalarySlipTelegramStatusBadge status={telegramDeliveryStatusByEmployee[r.employeeId]} />
                  {needsApproval && canApprove && (
                    <Button size="sm" variant="outline" className="flex-1 h-7 text-xs gap-1 text-success border-success/30 hover:bg-success/10" onClick={() => approveRow(r.id)} disabled={rowPending || approveAllPending || !!approvalBlockReason}>
                      {pendingOperation === 'approving' ? '...' : <><CheckCircle size={11} />{' '}{tl('اعتماد')}</>}
                    </Button>
                  )}
                  {r.status === 'approved' && !r.isDirty && canPay && (
                    <Button size="sm" variant="outline" className="flex-1 h-7 text-xs gap-1 text-primary border-primary/30 hover:bg-primary/10"
                      onClick={() => markAsPaid(r)} disabled={rowPending || approveAllPending || !!approvalBlockReason}>
                      {pendingOperation === 'paying' ? '...' : <><BadgeCheck size={11} aria-hidden />{' '}{tl('تم الصرف')}</>}
                    </Button>
                  )}
                  <Button size="sm" variant="outline" className="flex-1 h-7 text-xs gap-1" onClick={() => setPayslipRow(r)}>
                    <Printer size={11} />{' '}{tl('كشف راتب')}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
