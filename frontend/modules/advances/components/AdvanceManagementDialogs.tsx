import { UserPlus } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { DestructiveConfirmDialog } from '@shared/components/DestructiveConfirmDialog';
import { Autocomplete } from '@shared/components/ui/autocomplete';
import { Button } from '@shared/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@shared/components/ui/dialog';
import type { EmployeeSummary } from '@modules/advances/types/advance.types';

export interface AddEmployeeAdvanceDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  employees: { id: string; name: string; national_id?: string | null }[];
  employeeSummaries: EmployeeSummary[];
  onPickEmployee: (_employee: { id: string; name: string }) => void;
}

type AdvanceEmployeeOption = AddEmployeeAdvanceDialogProps['employees'][number];

export const employeesWithoutAdvances = (
  employees: AdvanceEmployeeOption[],
  employeeSummaries: EmployeeSummary[],
) => employees.filter(
  (employee) => !employeeSummaries.some((summary) => summary.employeeId === employee.id),
);

export const AddEmployeeAdvanceDialog = ({
  open,
  onOpenChange,
  employees,
  employeeSummaries,
  onPickEmployee,
}: Readonly<AddEmployeeAdvanceDialogProps>) => {
  const { t, i18n } = useTranslation();
  return (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="advances-dialog max-w-sm" dir={i18n.dir()}>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <UserPlus size={16} /> {t('advanceAddRiderTitle')}
        </DialogTitle>
      </DialogHeader>
      <div className="space-y-3">
        <p className="text-xs text-muted-foreground">{t('advanceAddRiderHint')}</p>
        <Autocomplete
          aria-label={t('advanceSelectRider')}
          placeholder={t('advanceSearchRider')}
          emptyContent={t('advanceNoMatchingRider')}
          items={employeesWithoutAdvances(employees, employeeSummaries)
            .map((employee) => ({
              value: employee.id,
              label: employee.name,
              textValue: `${employee.name} ${employee.national_id ?? ''} ${employee.id}`,
            }))}
          onSelect={(employeeId) => {
            const selectedEmployee = employees.find((employee) => employee.id === employeeId);
            if (!selectedEmployee) return;
            onPickEmployee({ id: selectedEmployee.id, name: selectedEmployee.name });
            onOpenChange(false);
          }}
        />
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={() => onOpenChange(false)}>{t('cancel')}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
  );
};

export interface DeleteAllEmployeeAdvancesDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  deleting: boolean;
  onConfirm: () => void;
}

export const DeleteAllEmployeeAdvancesDialog = ({
  open,
  onOpenChange,
  deleting,
  onConfirm,
}: Readonly<DeleteAllEmployeeAdvancesDialogProps>) => {
  const { t } = useTranslation();
  return (
  <DestructiveConfirmDialog
    open={open}
    title={t('advanceDeleteAllTitle')}
    description={t('advanceDeleteAllDescription')}
    confirmLabel={t('advanceDeletePermanently')}
    pending={deleting}
    onOpenChange={onOpenChange}
    onConfirm={onConfirm}
  />
  );
};
