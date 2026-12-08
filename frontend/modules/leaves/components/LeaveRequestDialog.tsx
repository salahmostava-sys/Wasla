import { useTranslation } from 'react-i18next';
import { useId, useState } from 'react';
import { CalendarPlus } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@shared/components/ui/dialog';
import { Button } from '@shared/components/ui/button';
import { Label } from '@shared/components/ui/label';
import { ResizableTextarea } from '@shared/components/ui/resizable-textarea';
import { Combobox } from '@shared/components/ui/combobox';
import { DateField } from '@shared/components/ui/date-field';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@shared/components/ui/select';
import { toast } from '@shared/components/ui/sonner';
import { logError } from '@shared/lib/logger';
import { getErrorMessage } from '@services/serviceError';
import { leaveService } from '@services/leaveService';
import type { LeavePolicy } from '@modules/leaves/lib/leaveCalculations';
import { useLeaveRequestData } from '@modules/leaves/hooks/useLeaveRequestData';
import { useLeaveRequestCalculation } from '@modules/leaves/hooks/useLeaveRequestCalculation';
import { leaveRequestPayload } from '@modules/leaves/lib/leaveRequestForm';
import { LeaveTravelFields, type LeaveTravelValue } from '@modules/leaves/components/LeaveTravelFields';
import {
  LeaveContractSummary,
  LeaveTicketFields,
  LeaveRequestBalanceSummary,
  LeaveRequestDataStatus,
  leaveTypeName,
} from './LeaveRequestSummary';
import type { LeaveBalance } from '@modules/leaves/types/leave.types';

const DEFAULT_POLICY: LeavePolicy = {
  days_before_threshold: 21,
  days_after_threshold: 30,
  seniority_threshold_years: 5,
  max_carryover_days: null,
  carryover_expiry_months: 12,
  count_weekly_rest: true,
  extend_on_holiday: true,
  flight_ticket_cycle_years: 2,
};

const NO_TRAVEL: LeaveTravelValue = { isTravel: false, visaNo: '', visaExpiry: '' };

type Props = Readonly<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: () => void;
  policy: LeavePolicy | null;
  balances: LeaveBalance[];
  contextLoading?: boolean;
  contextError?: unknown;
  onRetryContext?: () => void;
}>;

export function LeaveRequestDialog({
  open,
  onOpenChange,
  onCreated,
  policy,
  balances,
  contextLoading = false,
  contextError,
  onRetryContext,
}: Props) {
  const { t, i18n } = useTranslation();
  const formId = useId();
  const [employeeId, setEmployeeId] = useState('');
  const [leaveTypeId, setLeaveTypeId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [reason, setReason] = useState('');
  const [includesFlightTicket, setIncludesFlightTicket] = useState(false);
  const [flightTicketNotes, setFlightTicketNotes] = useState('');
  const [travel, setTravel] = useState<LeaveTravelValue>(NO_TRAVEL);
  const [busy, setBusy] = useState(false);

  const activePolicy = policy ?? DEFAULT_POLICY;

  const {
    employeeOptions,
    selectedEmployee,
    selectedType,
    leaveTypes,
    holidaysQuery,
    requestQueries,
    requestDataError,
    requestDataReady,
    requestDataLoading,
  } = useLeaveRequestData({ open, employeeId, leaveTypeId, contextLoading, contextError });

  const {
    breakdown,
    balance,
    affectsBalance,
    remainingAfter,
    employeeJoinDate,
    tenure,
    eligibility,
    ticketEligibility,
    canSubmit,
  } = useLeaveRequestCalculation({
    requestDataReady,
    startDate,
    endDate,
    activePolicy,
    holidays: holidaysQuery.data,
    balances,
    employeeId,
    selectedType,
    leaveTypeId,
    busy,
    t,
  });

  const reset = () => {
    setEmployeeId('');
    setLeaveTypeId('');
    setStartDate('');
    setEndDate('');
    setReason('');
    setIncludesFlightTicket(false);
    setFlightTicketNotes('');
    setTravel(NO_TRAVEL);
  };

  // التذكرة تعني السفر عادةً، فتُعلِّم «مسافر» — ويبقى إلغاؤه وحده ممكناً.
  const handleTicketChange = (value: boolean) => {
    setIncludesFlightTicket(value);
    if (value) setTravel((prev) => ({ ...prev, isTravel: true }));
  };

  const handleSubmit = async () => {
    if (!canSubmit || !breakdown) return;
    setBusy(true);
    try {
      await leaveService.createRequest(
        leaveRequestPayload({
          employeeId,
          leaveTypeId,
          startDate,
          endDate,
          breakdown,
          affectsBalance,
          reason,
          includesFlightTicket,
          flightTicketNotes,
          isTravel: travel.isTravel,
          visaNo: travel.visaNo,
          visaExpiry: travel.visaExpiry,
        }),
      );
      toast.success(t('leaveRequestSaved'), { description: t('leaveAwaitingApproval') });
      onCreated();
      onOpenChange(false);
      reset();
    } catch (error) {
      logError('[Leaves] create request failed', error);
      toast.error(t('leaveRequestFailed'), { description: getErrorMessage(error), duration: 8000 });
    } finally {
      setBusy(false);
    }
  };

  function renderRequestHeader() {
    return (
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <CalendarPlus size={18} /> {t('leaveNewRequest')}{' '}
        </DialogTitle>
        <DialogDescription>{t('leaveRequestDescription')}</DialogDescription>
      </DialogHeader>
    );
  }

  function renderRequestFields() {
    function renderLeaveTypeSelector() {
      return (
        <Select value={leaveTypeId} onValueChange={setLeaveTypeId}>
          <SelectTrigger aria-labelledby={`${formId}-type-label`}>
            <SelectValue placeholder={t('leaveSelectType')} />
          </SelectTrigger>
          <SelectContent>
            {leaveTypes.map((type) => (
              <SelectItem key={type.id} value={type.id}>
                {leaveTypeName(type, i18n.language)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      );
    }

    return (
      <div className="flex flex-col gap-3 py-1">
        <div className="space-y-1.5">
          <Label htmlFor={`${formId}-employee`}>{t('leaveRepresentative')}</Label>
          <Combobox
            id={`${formId}-employee`}
            options={employeeOptions}
            value={employeeId}
            onChange={(val) => setEmployeeId(val)}
            placeholder={t('leaveRepresentativePlaceholder')}
          />
        </div>

        {/* بطاقة مدة الخدمة والاستحقاق النظامي وفق المادة 109 */}
        <LeaveContractSummary
          selectedEmployee={Boolean(selectedEmployee)}
          eligibility={eligibility}
          tenure={tenure}
          employeeJoinDate={employeeJoinDate}
          balance={balance}
        />

        <div className="space-y-1.5">
          <Label id={`${formId}-type-label`}>{t('leaveType')}</Label>
          {renderLeaveTypeSelector()}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <DateField label={t('leaveFrom')} value={startDate} onChange={setStartDate} isRequired />
          <DateField
            label={t('leaveTo')}
            value={endDate}
            onChange={setEndDate}
            minValue={startDate || undefined}
            isRequired
          />
        </div>

        {/* خيار تذكرة الطيران */}
        <LeaveTicketFields
          includesFlightTicket={includesFlightTicket}
          setIncludesFlightTicket={handleTicketChange}
          ticketEligibility={ticketEligibility}
          flightTicketNotes={flightTicketNotes}
          setFlightTicketNotes={setFlightTicketNotes}
        />

        <LeaveTravelFields value={travel} onChange={setTravel} endDate={endDate} idPrefix="leave-request" />

        <ResizableTextarea
          label={t('leaveReason')}
          id="leave-reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          resizeMode="vertical"
          minHeight={70}
        />

        <LeaveRequestBalanceSummary
          breakdown={breakdown}
          affectsBalance={affectsBalance}
          selectedType={selectedType}
          remainingAfter={remainingAfter}
        />
      </div>
    );
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) reset();
        onOpenChange(next);
      }}
    >
      <DialogContent
        className="sm:max-w-lg max-h-[90vh] overflow-y-auto"
        dir={i18n.dir()}
        aria-busy={requestDataLoading}
      >
        {renderRequestHeader()}

        <LeaveRequestDataStatus
          requestDataError={requestDataError}
          requestDataLoading={requestDataLoading}
          requestQueries={requestQueries}
          onRetryContext={onRetryContext}
        />

        {renderRequestFields()}

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t('leaveCancel')}
          </Button>
          <Button
            disabled={!canSubmit}
            onClick={() => {
              handleSubmit().catch((error) => logError('[Leaves] submit handler failed', error));
            }}
          >
            {busy ? t('leaveSaving') : t('leaveRecordRequest')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
