import { useId, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { letterService } from '@services/letterService';
import { Button } from '@shared/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@shared/components/ui/dialog';
import { Label } from '@shared/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { Textarea } from '@shared/components/ui/textarea';
import { authQueryUserId, useAuthQueryGate } from '@shared/hooks/useAuthQueryGate';
import { defaultQueryRetry } from '@shared/lib/query';
import { lettersQueryKeys } from '../lib/queryKeys';

const ANY_APPROVER = '__any__';

export function LetterStampRequestDialog({
  open,
  pending,
  onOpenChange,
  onSubmit,
}: Readonly<{
  open: boolean;
  pending: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (approverId: string | null, note: string) => Promise<boolean>;
}>) {
  const { t } = useTranslation();
  const { enabled, userId } = useAuthQueryGate();
  const [approverId, setApproverId] = useState(ANY_APPROVER);
  const [note, setNote] = useState('');
  const approverFieldId = useId();
  const noteFieldId = useId();

  const approversQuery = useQuery({
    queryKey: lettersQueryKeys.approvers(authQueryUserId(userId)),
    queryFn: () => letterService.listApprovers(),
    enabled: enabled && open,
    retry: defaultQueryRetry,
    staleTime: 300_000,
  });

  const approvers = approversQuery.data ?? [];
  const noApprovers = !approversQuery.isLoading && approvers.length === 0;

  const handleClose = (nextOpen: boolean) => {
    if (!nextOpen) {
      setApproverId(ANY_APPROVER);
      setNote('');
    }
    onOpenChange(nextOpen);
  };

  const handleConfirm = async () => {
    const ok = await onSubmit(approverId === ANY_APPROVER ? null : approverId, note.trim());
    if (ok) handleClose(false);
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('letterStampRequestTitle')}</DialogTitle>
          <DialogDescription>{t('letterStampRequestBody')}</DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4 py-2">
          {noApprovers ? (
            <p className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm text-foreground">
              {t('letterStampNoApprovers')}
            </p>
          ) : (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={approverFieldId}>{t('letterStampApproverLabel')}</Label>
              <Select value={approverId} onValueChange={setApproverId} disabled={pending || approversQuery.isLoading}>
                <SelectTrigger id={approverFieldId} aria-label={t('letterStampApproverLabel')}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ANY_APPROVER}>{t('letterStampAnyApprover')}</SelectItem>
                  {approvers.map((approver) => (
                    <SelectItem key={approver.id} value={approver.id}>
                      {approver.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={noteFieldId}>{t('letterStampNoteLabel')}</Label>
            <Textarea
              id={noteFieldId}
              rows={3}
              value={note}
              disabled={pending}
              placeholder={t('letterStampNotePlaceholder')}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" disabled={pending} onClick={() => handleClose(false)}>
            {t('cancel')}
          </Button>
          <Button type="button" disabled={pending || noApprovers} onClick={() => void handleConfirm()}>
            {pending ? t('letterStampRequestPending') : t('letterStampRequestSubmit')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function LetterStampRejectDialog({
  open,
  letterNumber,
  pending,
  onOpenChange,
  onConfirm,
}: Readonly<{
  open: boolean;
  letterNumber: string;
  pending: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (reason: string) => Promise<boolean>;
}>) {
  const { t } = useTranslation();
  const [reason, setReason] = useState('');
  const reasonId = useId();

  const handleClose = (nextOpen: boolean) => {
    if (!nextOpen) setReason('');
    onOpenChange(nextOpen);
  };

  const handleSubmit = async () => {
    const trimmed = reason.trim();
    if (!trimmed) return;
    const ok = await onConfirm(trimmed);
    if (ok) handleClose(false);
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('letterStampRejectTitle', { number: letterNumber })}</DialogTitle>
          <DialogDescription>{t('letterStampRejectBody')}</DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-1.5 py-2">
          <Label htmlFor={reasonId}>{t('letterStampRejectReasonLabel')}</Label>
          <Textarea
            id={reasonId}
            rows={3}
            value={reason}
            disabled={pending}
            placeholder={t('letterStampRejectReasonPlaceholder')}
            onChange={(e) => setReason(e.target.value)}
          />
        </div>

        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" disabled={pending} onClick={() => handleClose(false)}>
            {t('cancel')}
          </Button>
          <Button type="button" variant="destructive" disabled={pending || !reason.trim()} onClick={() => void handleSubmit()}>
            {pending ? t('letterStampRejectPending') : t('letterStampRejectConfirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
