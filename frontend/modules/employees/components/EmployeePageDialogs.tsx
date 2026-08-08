import { CalendarDays, Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@shared/components/ui/alert-dialog';
import { Button } from '@shared/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@shared/components/ui/dialog';
import { Input } from '@shared/components/ui/input';
import { Label } from '@shared/components/ui/label';
import { normalizeArabicDigits, todayISO } from '@shared/lib/formatters';
import { CommercialRecordsManager } from '@modules/employees/components/CommercialRecordsManager';
import type { Employee } from '@modules/employees/types/employee.types';

export type EmployeeStatusDateDialog = {
  emp: Employee;
  newStatus: string;
  label: string;
};

type EmployeePageDialogsProps = {
  isRTL: boolean;
  showCommercialRecordsManager: boolean;
  setShowCommercialRecordsManager: (open: boolean) => void;
  deleteEmployee: Employee | null;
  setDeleteEmployee: (employee: Employee | null) => void;
  deleting: boolean;
  onDelete: () => void;
  statusDateDialog: EmployeeStatusDateDialog | null;
  setStatusDateDialog: (dialog: EmployeeStatusDateDialog | null) => void;
  statusDate: string;
  setStatusDate: (date: string) => void;
  statusDateSaving: boolean;
  onSaveStatusDate: () => void;
};

export function EmployeePageDialogs(props: Readonly<EmployeePageDialogsProps>) {
  const { t } = useTranslation();
  const {
    isRTL,
    showCommercialRecordsManager,
    setShowCommercialRecordsManager,
    deleteEmployee,
    setDeleteEmployee,
    deleting,
    onDelete,
    statusDateDialog,
    setStatusDateDialog,
    statusDate,
    setStatusDate,
    statusDateSaving,
    onSaveStatusDate,
  } = props;

  return (
    <>
      <CommercialRecordsManager
        open={showCommercialRecordsManager}
        onClose={() => setShowCommercialRecordsManager(false)}
      />

      <AlertDialog open={!!deleteEmployee} onOpenChange={(open) => !open && setDeleteEmployee(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('confirmDelete')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('deleteEmployeeNamedConfirm', { name: deleteEmployee?.name ?? '' })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('cancel')}</AlertDialogCancel>
            <AlertDialogAction
              onClick={onDelete}
              disabled={deleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleting ? <Loader2 size={14} className="me-1 animate-spin" aria-hidden /> : null}
              {t('delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={!!statusDateDialog} onOpenChange={(open) => !open && setStatusDateDialog(null)}>
        <DialogContent dir={isRTL ? 'rtl' : 'ltr'} className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CalendarDays size={16} className="text-destructive" aria-hidden />
              {t('selectStatusDate', { status: statusDateDialog?.label ?? '' })}
            </DialogTitle>
            <DialogDescription>
              {t('enterStatusDateForRider', {
                status: statusDateDialog?.label ?? '',
                name: statusDateDialog?.emp.name ?? '',
              })}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <Label htmlFor="employee-status-date">
              {statusDateDialog?.newStatus === 'absconded' ? t('abscondedDate') : t('terminationDate')}
            </Label>
            <Input
              id="employee-status-date"
              type="date"
              value={statusDate}
              onChange={(event) => setStatusDate(normalizeArabicDigits(event.target.value))}
              max={todayISO()}
            />
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setStatusDateDialog(null)}>{t('cancel')}</Button>
            <Button
              variant="destructive"
              onClick={onSaveStatusDate}
              disabled={!statusDate || statusDateSaving}
            >
              {statusDateSaving ? <Loader2 size={14} className="me-1 animate-spin" aria-hidden /> : null}
              {t('save')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
