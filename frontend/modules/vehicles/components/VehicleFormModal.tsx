import { useTranslation } from 'react-i18next';
import { useEffect, useId, useRef, useState } from 'react';
import { DiscardChangesDialog } from '@shared/components/DiscardChangesDialog';
import { FieldError, fieldErrorProps } from '@shared/components/ui/field-error';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Car, Fuel } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@shared/components/ui/dialog';
import { Input } from '@shared/components/ui/input';
import { ResizableTextarea } from '@shared/components/ui/resizable-textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { Switch } from '@shared/components/ui/switch';
import { useToast } from '@shared/hooks/use-toast';
import { vehicleService } from '@services/vehicleService';
import { logError } from '@shared/lib/logger';
import { ALL_STATUSES, type Vehicle, type VehicleStatus } from '@modules/vehicles/types';
import { getErrorMessage } from '@services/serviceError';
import { format } from 'date-fns';
import { getNextMonthlyRentalDueDate } from '@shared/lib/vehicleRental';
import { createVehicleFormSchema, type VehicleFormValues } from './vehicleForm.schema';

type VehicleFormModalProps = {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  editVehicle?: Vehicle | null;
};

const EMPTY_FORM: VehicleFormValues = {
  plate_number: '',
  plate_number_en: '',
  type: 'motorcycle',
  brand: '',
  model: '',
  year: undefined,
  status: 'active',
  has_fuel_chip: false,
  insurance_expiry: '',
  registration_expiry: '',
  authorization_expiry: '',
  chassis_number: '',
  serial_number: '',
  notes: '',
  rental_start_date: '',
  rental_monthly_amount: undefined,
  rental_lessor_name: '',
};

const buildDefaultValues = (editVehicle?: Vehicle | null): VehicleFormValues => {
  if (!editVehicle) return EMPTY_FORM;
  return {
    plate_number: editVehicle.plate_number,
    plate_number_en: editVehicle.plate_number_en ?? '',
    type: editVehicle.type,
    brand: editVehicle.brand ?? '',
    model: editVehicle.model ?? '',
    year: editVehicle.year ?? undefined,
    status: editVehicle.status,
    has_fuel_chip: editVehicle.has_fuel_chip ?? false,
    insurance_expiry: editVehicle.insurance_expiry ?? '',
    registration_expiry: editVehicle.registration_expiry ?? '',
    authorization_expiry: editVehicle.authorization_expiry ?? '',
    chassis_number: editVehicle.chassis_number ?? '',
    serial_number: editVehicle.serial_number ?? '',
    notes: editVehicle.notes ?? '',
    rental_start_date: editVehicle.rental_start_date ?? '',
    rental_monthly_amount: editVehicle.rental_monthly_amount ?? undefined,
    rental_lessor_name: editVehicle.rental_lessor_name ?? '',
  };
};

export function VehicleFormModal({ open, onClose, onSaved, editVehicle }: Readonly<VehicleFormModalProps>) {
  const { toast } = useToast();
  const { t, i18n } = useTranslation();
  const statusKeys: Record<VehicleStatus, string> = { active: "formUiAvailable", breakdown: "formUiBreakdown", maintenance: "formUiMaintenance", ended: "formUiScrapped", rental: "formUiRental", inactive: "formUiInactive" };

  const form = useForm<VehicleFormValues>({
    resolver: zodResolver(createVehicleFormSchema(t)),
    defaultValues: buildDefaultValues(editVehicle),
    mode: 'onBlur',
  });
  const { control, formState, handleSubmit, reset, setValue } = form;
  const hasUnsavedChanges = formState.isDirty;
  const formId = useId();
  const contentRef = useRef<HTMLDivElement>(null);
  const [discardOpen, setDiscardOpen] = useState(false);
  const requestClose = () => {
    if (formState.isSubmitting) return;
    if (hasUnsavedChanges) setDiscardOpen(true);
    else onClose();
  };
  const errors = formState.errors;
  const saving = formState.isSubmitting;

  const values = useWatch({ control });

  useEffect(() => {
    reset(buildDefaultValues(editVehicle));
  }, [editVehicle, open, reset]);

  const isRental = values.status === 'rental';
  const nextRentalDueDate = isRental && values.rental_start_date
    ? getNextMonthlyRentalDueDate(values.rental_start_date)
    : null;

  let saveButtonLabel = t("formUiAddVehicle");
  if (saving) {
    saveButtonLabel = t("formUiSaving");
  } else if (editVehicle) {
    saveButtonLabel = t("formUiSaveChanges");
  }

  const onSave = handleSubmit(async (submitted) => {
    try {
      const payload = {
        plate_number: submitted.plate_number.trim(),
        plate_number_en: submitted.plate_number_en?.trim() || null,
        type: submitted.type,
        brand: submitted.brand || null,
        model: submitted.model || null,
        year: submitted.year ?? null,
        status: submitted.status,
        has_fuel_chip: submitted.has_fuel_chip,
        insurance_expiry: submitted.insurance_expiry || null,
        registration_expiry: submitted.registration_expiry || null,
        authorization_expiry: submitted.authorization_expiry || null,
        chassis_number: submitted.chassis_number?.trim() || null,
        serial_number: submitted.serial_number?.trim() || null,
        notes: submitted.notes || null,
        rental_start_date: isRental ? (submitted.rental_start_date || null) : null,
        rental_monthly_amount: isRental ? (submitted.rental_monthly_amount ?? null) : null,
        rental_lessor_name: isRental ? (submitted.rental_lessor_name?.trim() || null) : null,
      };

      if (editVehicle) {
        await vehicleService.update(editVehicle.id, payload);
      } else {
        await vehicleService.create(payload);
      }

      toast({ title: editVehicle ? t("formUiVehicleUpdated") : t("formUiVehicleAdded") });
      onSaved();
      onClose();
    } catch (error) {
      logError('[Motorcycles] action failed', error);
      const message = getErrorMessage(error, t("formUiUnexpectedError"));
      toast({ title: t("formUiError"), description: message, variant: 'destructive' });
    }
  }, () => {
    requestAnimationFrame(() => contentRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
  });

  return (
    <>
    <DiscardChangesDialog open={discardOpen} onOpenChange={setDiscardOpen} onDiscard={() => { setDiscardOpen(false); onClose(); }} />
    <Dialog open={open} onOpenChange={(nextOpen) => !nextOpen && requestClose()}>
      <DialogContent
        ref={contentRef}
        className="flex max-h-[calc(100dvh-1rem)] w-[calc(100%_-_1rem)] max-w-4xl flex-col gap-0 p-0 sm:max-h-[calc(100dvh-3rem)] sm:w-[calc(100%_-_3rem)]"
        dir={i18n.dir()}
      >
        <DialogHeader className="shrink-0 py-4 pe-14 ps-4 text-start sm:ps-6 sm:text-start">
          <DialogTitle>{editVehicle ? t("formUiEditVehicle") : t("formUiNewVehicle")}</DialogTitle>
        </DialogHeader>
        <form id={formId} onSubmit={onSave} noValidate className="min-h-0 flex-1 overflow-y-auto px-4 pb-5 sm:px-6">
          <fieldset className="min-w-0" disabled={saving}>
            <legend className="mb-3 block w-full border-b border-border pb-2 text-sm font-semibold">
              {t('formUiVehicleIdentity')}
            </legend>
            <div className="grid min-w-0 grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-2">
            <div>
              <label id="vehicle-plate-ar-label" htmlFor="vehicle-plate-ar" className="mb-1 block text-sm font-medium">{t("formUiPlateAr")}</label>
              <Input
                id="vehicle-plate-ar"
                {...fieldErrorProps('vehicle-plate-ar', errors.plate_number?.message)}
                value={values.plate_number ?? ''}
                onChange={(event) => setValue('plate_number', event.target.value, { shouldDirty: true, shouldValidate: true })}
                placeholder={t("formUiPlateExample")}
              />
              <FieldError id="vehicle-plate-ar" message={errors.plate_number?.message} />
            </div>
            <div>
              <label id="vehicle-plate-en-label" htmlFor="vehicle-plate-en" className="mb-1 block text-sm font-medium">{t("formUiPlateEn")}</label>
              <Input
                id="vehicle-plate-en"
                value={values.plate_number_en ?? ''}
                onChange={(event) => setValue('plate_number_en', event.target.value, { shouldDirty: true })}
                placeholder="AD 2469"
                dir="ltr"
              />
            </div>
            <div>
              <label id="vehicle-type-label" htmlFor="vehicle-type" className="mb-1 block text-sm font-medium">{t("formUiType")}</label>
              <Select value={values.type} onValueChange={(value) => setValue('type', value as 'motorcycle' | 'car', { shouldDirty: true })}>
                <SelectTrigger id="vehicle-type"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="motorcycle">{t("formUiMotorcycle")}</SelectItem>
                  <SelectItem value="car">{t("formUiCar")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <label id="vehicle-status-label" htmlFor="vehicle-status" className="mb-1 block text-sm font-medium">{t("formUiStatus")}</label>
              <Select value={values.status} onValueChange={(value) => setValue('status', value as VehicleStatus, { shouldDirty: true, shouldValidate: true })}>
                <SelectTrigger id="vehicle-status"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {ALL_STATUSES.map((status) => (
                    <SelectItem key={status} value={status}>{t(statusKeys[status])}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* حقول الإيجار — تظهر فقط عند اختيار حالة إيجار */}
            {isRental && (
              <div className="col-span-full rounded-xl border border-info/30 bg-info/60 p-3">
                <p className="mb-2.5 flex items-center gap-1.5 text-sm font-semibold text-info">
                  <Car size={15} aria-hidden /> {t("formUiRentalDetails")}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="col-span-full">
                    <label id="vehicle-rental-lessor-label" htmlFor="vehicle-rental-lessor" className="mb-1 block text-sm font-medium">
                      {t("formUiLessor")}
                    </label>
                    <Input
                      id="vehicle-rental-lessor"
                      {...fieldErrorProps('vehicle-rental-lessor', errors.rental_lessor_name?.message)}
                      value={values.rental_lessor_name ?? ''}
                      onChange={(event) => setValue('rental_lessor_name', event.target.value, { shouldDirty: true, shouldValidate: true })}
                      placeholder={t("formUiLessorExample")}
                    />
                    <FieldError id="vehicle-rental-lessor" message={errors.rental_lessor_name?.message} />
                  </div>
                  <div>
                    <label id="vehicle-rental-start-label" htmlFor="vehicle-rental-start" className="mb-1 block text-sm font-medium">
                      {t("formUiRentalStart")}
                    </label>
                    <Input
                      id="vehicle-rental-start"
                      {...fieldErrorProps('vehicle-rental-start', errors.rental_start_date?.message)}
                      type="date"
                      value={values.rental_start_date ?? ''}
                      onChange={(event) => setValue('rental_start_date', event.target.value, { shouldDirty: true, shouldValidate: true })}
                    />
                    <FieldError id="vehicle-rental-start" message={errors.rental_start_date?.message} />
                  </div>
                  <div>
                    <label id="vehicle-rental-amount-label" htmlFor="vehicle-rental-amount" className="mb-1 block text-sm font-medium">
                      {t("formUiMonthlyAmount")}
                    </label>
                    <Input
                      id="vehicle-rental-amount"
                      {...fieldErrorProps('vehicle-rental-amount', errors.rental_monthly_amount?.message)}
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={values.rental_monthly_amount ?? ''}
                      onChange={(event) => setValue('rental_monthly_amount', event.target.value === '' ? undefined : +event.target.value, { shouldDirty: true, shouldValidate: true })}
                      placeholder="1500"
                      dir="ltr"
                      required
                    />
                    <FieldError id="vehicle-rental-amount" message={errors.rental_monthly_amount?.message} />
                  </div>
                </div>
                {nextRentalDueDate && (
                  <p className="mt-2 text-xs font-medium text-info">
                    {t('formUiNextRentalDue', { date: format(nextRentalDueDate, 'yyyy-MM-dd') })}
                  </p>
                )}
              </div>
            )}

            <div>
              <label id="vehicle-brand-label" htmlFor="vehicle-brand" className="mb-1 block text-sm font-medium">{t("formUiBrand")}</label>
              <Input
                id="vehicle-brand"
                value={values.brand ?? ''}
                onChange={(event) => setValue('brand', event.target.value, { shouldDirty: true })}
                placeholder="Honda, Yamaha…"
              />
            </div>
            <div>
              <label id="vehicle-model-label" htmlFor="vehicle-model" className="mb-1 block text-sm font-medium">{t("formUiModel")}</label>
              <Input
                id="vehicle-model"
                value={values.model ?? ''}
                onChange={(event) => setValue('model', event.target.value, { shouldDirty: true })}
                placeholder="CG125, R15…"
              />
            </div>
            <div>
              <label id="vehicle-year-label" htmlFor="vehicle-year" className="mb-1 block text-sm font-medium">{t("formUiYear")}</label>
              <Input
                id="vehicle-year"
                {...fieldErrorProps('vehicle-year', errors.year?.message)}
                type="number"
                value={values.year ?? ''}
                onChange={(event) => setValue('year', event.target.value === '' ? undefined : +event.target.value, { shouldDirty: true, shouldValidate: true })}
                placeholder="2022"
              />
              <FieldError id="vehicle-year" message={errors.year?.message} />
            </div>
            </div>
          </fieldset>
          <fieldset className="mt-6 min-w-0" disabled={saving}>
            <legend className="mb-3 block w-full border-b border-border pb-2 text-sm font-semibold">
              {t('formUiVehicleDocuments')}
            </legend>
            <div className="grid min-w-0 grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-2">
            <div>
              <label id="vehicle-serial-label" htmlFor="vehicle-serial" className="mb-1 block text-sm font-medium">{t("formUiSerial")}</label>
              <Input
                id="vehicle-serial"
                value={values.serial_number ?? ''}
                onChange={(event) => setValue('serial_number', event.target.value, { shouldDirty: true })}
                placeholder="333974020"
                dir="ltr"
              />
            </div>
            <div className="col-span-full">
              <label id="vehicle-chassis-label" htmlFor="vehicle-chassis" className="mb-1 block text-sm font-medium">{t("formUiChassis")}</label>
              <Input
                id="vehicle-chassis"
                value={values.chassis_number ?? ''}
                onChange={(event) => setValue('chassis_number', event.target.value, { shouldDirty: true })}
                placeholder="ME4KC20F1NA014818"
                dir="ltr"
              />
            </div>
            <div>
              <label id="vehicle-insurance-expiry-label" htmlFor="vehicle-insurance-expiry" className="mb-1 block text-sm font-medium">{t("formUiInsuranceExpiry")}</label>
              <Input
                id="vehicle-insurance-expiry"
                type="date"
                value={values.insurance_expiry ?? ''}
                onChange={(event) => setValue('insurance_expiry', event.target.value, { shouldDirty: true })}
              />
            </div>
            <div>
              <label id="vehicle-registration-expiry-label" htmlFor="vehicle-registration-expiry" className="mb-1 block text-sm font-medium">{t("formUiRegistrationExpiry")}</label>
              <Input
                id="vehicle-registration-expiry"
                type="date"
                value={values.registration_expiry ?? ''}
                onChange={(event) => setValue('registration_expiry', event.target.value, { shouldDirty: true })}
              />
            </div>
            <div>
              <label id="vehicle-authorization-expiry-label" htmlFor="vehicle-authorization-expiry" className="mb-1 block text-sm font-medium">{t("formUiAuthorizationExpiry")}</label>
              <Input
                id="vehicle-authorization-expiry"
                type="date"
                value={values.authorization_expiry ?? ''}
                onChange={(event) => setValue('authorization_expiry', event.target.value, { shouldDirty: true })}
              />
            </div>
            </div>
          </fieldset>
          <fieldset className="mt-6 min-w-0 space-y-4" disabled={saving}>
            <legend className="mb-3 block w-full border-b border-border pb-2 text-sm font-semibold">
              {t('formUiVehicleOperations')}
            </legend>
            <div className="flex items-center gap-3 rounded-lg bg-muted/40 px-3 py-2.5">
              <Fuel size={18} className="text-muted-foreground" aria-hidden />
              <span className="flex-1 text-sm font-medium">{t("formUiFuelChip")}</span>
              <Switch
                checked={values.has_fuel_chip ?? false}
                onCheckedChange={(checked) => setValue('has_fuel_chip', checked, { shouldDirty: true })}
                aria-label={t("formUiToggleFuelChip")}
              />
              <span className={`text-xs font-semibold ${values.has_fuel_chip ? 'text-primary' : 'text-muted-foreground'}`}>
                {values.has_fuel_chip ? t("formUiPresent") : t("formUiAbsent")}
              </span>
            </div>
            <div>
              <ResizableTextarea
                label={t("formUiNotes")}
                id="vehicle-notes"
                value={values.notes ?? ''}
                onChange={(event) => setValue('notes', event.target.value, { shouldDirty: true })}
                placeholder={t("formUiNotesPlaceholder")}
                resizeMode="vertical"
                minHeight={70}
              />
            </div>
          </fieldset>
        </form>
        <div className="grid shrink-0 grid-cols-2 gap-2 border-t border-border px-4 py-3 sm:gap-3 sm:px-6">
          <Button type="button" variant="outline" onClick={requestClose} disabled={saving}>{t("formUiCancel")}</Button>
          <Button type="submit" form={formId} disabled={saving}>{saveButtonLabel}</Button>
        </div>
      </DialogContent>
    </Dialog>
    </>
  );
}
