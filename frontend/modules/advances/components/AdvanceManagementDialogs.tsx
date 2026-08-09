import { AlertTriangle, UserPlus } from 'lucide-react';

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
}: Readonly<AddEmployeeAdvanceDialogProps>) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="max-w-sm" dir="rtl">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <UserPlus size={16} /> إضافة مندوب جديد للسلف
        </DialogTitle>
      </DialogHeader>
      <div className="space-y-3">
        <p className="text-xs text-muted-foreground">اختر مندوباً من القائمة لإضافة سلفة له مباشرة.</p>
        <Autocomplete
          aria-label="اختر المندوب"
          placeholder="ابحث باسم المندوب..."
          emptyContent="لا يوجد مندوب مطابق"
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
        <Button variant="outline" onClick={() => onOpenChange(false)}>إلغاء</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
);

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
}: Readonly<DeleteAllEmployeeAdvancesDialogProps>) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="max-w-sm" dir="rtl">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2 text-destructive">
          <AlertTriangle size={18} /> تأكيد حذف جميع السلف
        </DialogTitle>
      </DialogHeader>
      <p className="text-sm text-muted-foreground">
        سيتم حذف جميع سلف هذا المندوب وكافة أقساطها نهائياً. هل تريد المتابعة؟
      </p>
      <DialogFooter className="gap-2 mt-2">
        <Button variant="outline" onClick={() => onOpenChange(false)}>إلغاء</Button>
        <Button variant="destructive" onClick={onConfirm} disabled={deleting}>
          {deleting ? '...' : 'حذف نهائياً'}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
);
