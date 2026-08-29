import type { FormEvent } from 'react';
import { Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@shared/components/ui/button';
import { DateField } from '@shared/components/ui/date-field';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@shared/components/ui/dialog';
import { Input } from '@shared/components/ui/input';
import { Label } from '@shared/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { Textarea } from '@shared/components/ui/textarea';
import { AppMultiSelect, EmployeeSelect } from './TierComponents';
import {
  STATUS_DELIVERED,
  STATUS_NOT_DELIVERED,
  type AppRow,
  type Employee,
  type TierRow,
} from '@modules/employees/types/tier.types';

interface TierFormDialogProps {
  mode: 'add' | 'edit';
  open: boolean;
  value: Partial<TierRow>;
  employees: Employee[];
  apps: AppRow[];
  saving: boolean;
  error: string | null;
  onOpenChange: (open: boolean) => void;
  onChange: (patch: Partial<TierRow>) => void;
  onSubmit: () => void | Promise<void>;
}

export function TierFormDialog({
  mode,
  open,
  value,
  employees,
  apps,
  saving,
  error,
  onOpenChange,
  onChange,
  onSubmit,
}: Readonly<TierFormDialogProps>) {
  const { t } = useTranslation();

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void onSubmit();
  };

  const handleEmployeeChange = (employeeId: string) => {
    const employee = employees.find((candidate) => candidate.id === employeeId);
    onChange({
      employee_id: employeeId,
      delivery_status: employee?.sponsorship_status === 'absconded'
        ? STATUS_NOT_DELIVERED
        : (value.delivery_status || STATUS_DELIVERED),
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <form className="space-y-5" onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>{t(mode === 'add' ? 'communicationsAddTitle' : 'communicationsEditTitle')}</DialogTitle>
            <DialogDescription>{t('communicationsFormDescription')}</DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="communication-sim-number">{t('communicationsSimNumber')}</Label>
              <Input
                id="communication-sim-number"
                value={value.sim_number ?? ''}
                onChange={(event) => onChange({ sim_number: event.target.value })}
                dir="ltr"
                inputClassName="font-mono"
              />
            </div>
            <div className="space-y-2">
              <Label>{t('communicationsRider')}</Label>
              <EmployeeSelect employees={employees} value={value.employee_id ?? ''} onChange={handleEmployeeChange} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="communication-package-type">{t('communicationsPackageType')}</Label>
              <Input
                id="communication-package-type"
                value={value.package_type ?? ''}
                onChange={(event) => onChange({ package_type: event.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label>{t('communicationsStatus')}</Label>
              <Select
                value={value.delivery_status || STATUS_DELIVERED}
                onValueChange={(deliveryStatus) => onChange({ delivery_status: deliveryStatus })}
              >
                <SelectTrigger aria-label={t('communicationsStatus')}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={STATUS_DELIVERED}>{t('communicationsDelivered')}</SelectItem>
                  <SelectItem value={STATUS_NOT_DELIVERED}>{t('communicationsNotDelivered')}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <DateField
              value={value.renewal_date ?? ''}
              onChange={(renewalDate) => onChange({ renewal_date: renewalDate })}
              label={t('communicationsRenewalDate')}
              className="sm:col-span-1"
            />
            <div className="space-y-2">
              <Label>{t('communicationsPlatforms')}</Label>
              <AppMultiSelect apps={apps} selected={value.app_ids ?? []} onChange={(appIds) => onChange({ app_ids: appIds })} />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="communication-notes">{t('communicationsNotes')}</Label>
              <Textarea
                id="communication-notes"
                aria-label={t('communicationsNotes')}
                value={value.notes ?? ''}
                onChange={(event) => onChange({ notes: event.target.value })}
                rows={3}
              />
            </div>
          </div>

          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
              {t('cancel')}
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 size={15} className="animate-spin" aria-hidden />}
              {t(mode === 'add' ? 'communicationsSaveNew' : 'saveChanges')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
