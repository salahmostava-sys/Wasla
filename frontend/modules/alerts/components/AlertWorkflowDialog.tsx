import { useEffect, useMemo, useState } from 'react';
import { Loader2, Save, UserRoundCog } from 'lucide-react';
import type { AssignableAlertUser } from '@services/alertsService';
import type { Alert } from '@shared/lib/alertsBuilder';
import { Button } from '@shared/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@shared/components/ui/dialog';
import { Input } from '@shared/components/ui/input';
import { Label } from '@shared/components/ui/label';
import { Combobox } from '@shared/components/ui/combobox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@shared/components/ui/select';
import { ResizableTextarea } from '@shared/components/ui/resizable-textarea';
import { useTranslation } from 'react-i18next';
import { useLanguage } from '@app/providers/LanguageContext';
import { formatAlertDate } from '../lib/alertsViewModel';

export type AlertWorkflowForm = {
  status: 'open' | 'in_progress';
  assignedTo: string | null;
  estimatedCost: number | null;
  note: string | null;
};

type AlertWorkflowDialogProps = Readonly<{
  alert: Alert | null;
  users: AssignableAlertUser[];
  saving: boolean;
  onClose: () => void;
  onSave: (alert: Alert, form: AlertWorkflowForm) => void | Promise<void>;
}>;

const UNASSIGNED_VALUE = 'unassigned';

function initialStatus(alert: Alert | null): AlertWorkflowForm['status'] {
  return alert?.workflowStatus === 'in_progress' ? 'in_progress' : 'open';
}

export function AlertWorkflowDialog({
  alert,
  users,
  saving,
  onClose,
  onSave,
}: AlertWorkflowDialogProps) {
  const { t } = useTranslation();
  const { isRTL } = useLanguage();
  const [status, setStatus] = useState<AlertWorkflowForm['status']>('open');
  const [assignedTo, setAssignedTo] = useState(UNASSIGNED_VALUE);
  const [estimatedCost, setEstimatedCost] = useState('');
  const [note, setNote] = useState('');

  const userOptions = useMemo(() => [
    { value: UNASSIGNED_VALUE, label: t('unassigned') },
    ...users.map((user) => ({
      value: user.id,
      label: user.name || user.email || t('user'),
    })),
  ], [users, t]);

  useEffect(() => {
    setStatus(initialStatus(alert));
    setAssignedTo(alert?.assignedTo ?? UNASSIGNED_VALUE);
    setEstimatedCost(String(alert?.estimatedCost ?? alert?.residencyRenewalCost ?? ''));
    setNote(alert?.resolutionNote ?? '');
  }, [alert]);

  const parsedCost = useMemo(() => {
    if (!estimatedCost.trim()) return null;
    const value = Number(estimatedCost);
    return Number.isFinite(value) && value >= 0 ? value : Number.NaN;
  }, [estimatedCost]);
  const costIsInvalid = parsedCost !== null && Number.isNaN(parsedCost);

  const handleSave = () => {
    if (!alert || costIsInvalid) return;
    void onSave(alert, {
      status,
      assignedTo: assignedTo === UNASSIGNED_VALUE ? null : assignedTo,
      estimatedCost: parsedCost,
      note: note.trim() || null,
    });
  };

  return (
    <Dialog open={Boolean(alert)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        dir={isRTL ? 'rtl' : 'ltr'}
        className="max-h-[calc(100dvh-2rem)] w-[calc(100%-1.5rem)] max-w-lg overflow-y-auto rounded-lg bg-background shadow-xl"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <UserRoundCog size={18} /> {t('manageAlert')}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="border-b border-border/60 pb-3">
            <p className="text-sm font-semibold text-foreground">{alert?.entityName}</p>
            {/* dd/MM/yyyy كبقية الصفحة — كان يعرض ISO خاماً */}
            <p className="mt-1 text-xs text-muted-foreground">
              {t('dueDateLabel', { date: alert ? formatAlertDate(alert.dueDate) : '' })}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="alert-workflow-status">{t('workflowStatus')}</Label>
              <Select value={status} onValueChange={(value) => setStatus(value as AlertWorkflowForm['status'])}>
                <SelectTrigger id="alert-workflow-status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="open">{t('openStatus')}</SelectItem>
                  <SelectItem value="in_progress">{t('inProgressStatus')}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>{t('assignee')}</Label>
              <Combobox
                options={userOptions}
                value={assignedTo}
                onChange={setAssignedTo}
                placeholder={t('selectAssignee')}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="alert-estimated-cost">{t('estimatedCostSar')}</Label>
            <Input
              id="alert-estimated-cost"
              type="number"
              min="0"
              step="0.01"
              inputMode="decimal"
              value={estimatedCost}
              onChange={(event) => setEstimatedCost(event.target.value)}
              aria-invalid={costIsInvalid}
              placeholder="0.00"
            />
            {costIsInvalid && <p className="text-xs text-destructive">{t('invalidNonnegativeCost')}</p>}
          </div>

          <ResizableTextarea
            label={t('followUpNote')}
            id="alert-workflow-note"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder={t('followUpNotePlaceholder')}
            resizeMode="vertical"
            minHeight={75}
          />
        </div>

        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>{t('cancel')}</Button>
          <Button type="button" onClick={handleSave} disabled={saving || costIsInvalid}>
            {saving ? <Loader2 size={15} className="me-1 animate-spin" /> : <Save size={15} className="me-1" />}
            {t('saveFollowUp')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
