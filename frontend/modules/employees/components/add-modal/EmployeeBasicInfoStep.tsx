import { EMPLOYEE_STATUSES, isEmployeeStatus } from '@shared/constants/employeeStatus';
import { useCallback, useState } from 'react';
import { ChevronDown, CircleCheck, CircleX, Info, Languages, X } from 'lucide-react';
import { useFormContext, useWatch, type FieldPath, type FieldPathValue } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@shared/components/ui/dropdown-menu';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { Tooltip, TooltipContent, TooltipTrigger } from '@shared/components/ui/tooltip';
import { useCommercialRecords } from '@shared/hooks/useCommercialRecords';
import { normalizeArabicDigits } from '@shared/lib/formatters';
import { normalizeEmployeeBankAccount, normalizeEmployeeEmail } from '@shared/lib/employeeContactFormatting';
import { getSaudiBankColor, getSaudiBankName, isValidIBAN } from '@shared/lib/banks';
import {
  DEFAULT_EMPLOYEE_CITY_OPTIONS,
  cityLabel,
  normalizeEmployeeCities,
  normalizeEmployeeCityValue,
} from '@modules/employees/lib/employeeCity';
import {
  clampEmployeeNationalIdInput,
  clampEmployeePhoneInput,
  EMPLOYEE_INTL_PHONE_DIGITS,
  EMPLOYEE_NATIONAL_ID_DIGITS,
} from '@modules/employees/lib/employeeFieldValidation';
import type { EmployeeFormValues } from './addEmployee.schema';
import { F, SectionTitle, employeeFieldAccessibility } from './AddEmployeeComponents';
import { tlKey, useTl } from '@app/i18n/literals';

// Keep canonical stored values while translating their presentation.
const JOB_TITLES = [tlKey('مندوب توصيل'), tlKey('سائق'), tlKey('محاسب'), tlKey('مشرف'), tlKey('موظف إداري'), tlKey('مدير')];
const NATIONALITIES = [
  tlKey('سعودي'), tlKey('يمني'), tlKey('باكستاني'), tlKey('مصري'), tlKey('سوداني'), tlKey('بنغالي'), tlKey('هندي'),
  tlKey('فلبيني'), tlKey('فلسطيني'), tlKey('سوري'), tlKey('أردني'), tlKey('إثيوبي'), tlKey('نيبالي'), tlKey('أخرى'),
];

const FIELD_CLASS = 'rounded-lg focus-visible:ring-2 focus-visible:ring-primary/20 focus-visible:border-primary';

type Translate = ReturnType<typeof useTl>;
type QiwaField = 'qiwa_basic_salary' | 'qiwa_housing_allowance' | 'qiwa_transport_allowance' | 'qiwa_other_cash_allowances' | 'qiwa_contract_value';
type DateField = 'join_date' | 'birth_date';

const text = (value?: string | number | null) => (value ?? '').toString();

/** A stored title shows in the UI language; a custom one shows as typed. */
function jobTitleDisplay(stored: string | undefined, tl: Translate) {
  const value = stored ?? '';
  return JOB_TITLES.includes(value) ? tl(value) : value;
}

/** Typing a title's translation ("Driver") lands on its stored value ("سائق"), so the same
 *  job is never saved under two spellings. Anything else is a custom title, kept as typed. */
function canonicalJobTitle(typed: string, tl: Translate) {
  return JOB_TITLES.find((jobTitle) => tl(jobTitle).localeCompare(typed, undefined, { sensitivity: 'accent' }) === 0) ?? typed;
}

function useEmployeeFormField() {
  const { setValue, getValues, control, formState } = useFormContext<EmployeeFormValues>();
  const form = useWatch({ control });
  const setField = useCallback(<K extends FieldPath<EmployeeFormValues>>(
    key: K,
    value: FieldPathValue<EmployeeFormValues, K>,
  ) => {
    setValue(key, value, { shouldDirty: true });
  }, [setValue]);
  return { form, errors: formState.errors, setField, getValues };
}

export function EmployeeBasicInfoStep() {
  const { t } = useTranslation();
  const tl = useTl();
  return (
    <div className="ds-page-stack">
      <section className="ds-section !shadow-none grid grid-cols-1 gap-4 p-4 sm:grid-cols-2 sm:p-5" aria-labelledby="employee-basic-step-heading">
        <div className="sm:col-span-2">
          <SectionTitle id="employee-basic-step-heading" title={t('basicData')} />
        </div>
        <FullNameField />
        <EnglishNameField />
        <JobTitleField />
        <PhoneField />
        <EmailField />
        <NationalIdField />
        <TelegramIdField />
        <NationalityField />
        <CommercialRecordField />
        <EmployeeStatusField />

      </section>
      <section className="ds-section !shadow-none grid grid-cols-1 gap-4 p-4 sm:grid-cols-2 sm:p-5" aria-labelledby="employee-contract-heading">
        <div className="sm:col-span-2"><SectionTitle id="employee-contract-heading" title={tl('العقد والبيانات البنكية')} /></div>
        <QiwaMoneyField id="employee-qiwa-basic-salary" field="qiwa_basic_salary" labelKey="qiwaBasicSalary" />
        <QiwaMoneyField id="employee-qiwa-housing" field="qiwa_housing_allowance" labelKey="qiwaHousingAllowance" />
        <QiwaMoneyField id="employee-qiwa-transport" field="qiwa_transport_allowance" labelKey="qiwaTransportAllowance" />
        <QiwaMoneyField id="employee-qiwa-other" field="qiwa_other_cash_allowances" labelKey="qiwaOtherCashAllowances" />
        <QiwaMoneyField id="employee-qiwa-contract-value" field="qiwa_contract_value" labelKey="qiwaContractTotal" />
        <IbanField />
        <CitiesField />
        <EmployeeDateField id="employee-join-date" field="join_date" labelKey="joinDate" />
        <EmployeeDateField id="employee-birth-date" field="birth_date" labelKey="birthDate" />
        <PayslipLanguageField />
      </section>
    </div>
  );
}

function FullNameField() {
  const { t } = useTranslation();
  const { form, errors, setField } = useEmployeeFormField();
  const error = errors.name?.message;
  return (
    <F label={t('fullName')} htmlFor="employee-name" required error={error}>
      <Input
        {...employeeFieldAccessibility('employee-name', t('fullName'), error)}
        id="employee-name"
        value={text(form.name)}
        onChange={(event) => setField('name', event.target.value)}
        className={FIELD_CLASS}
      />
    </F>
  );
}

function EnglishNameField() {
  const { t } = useTranslation();
  const { form, setField } = useEmployeeFormField();
  return (
    <F label={t('nameEnglish')} htmlFor="employee-name-en">
      <Input
        {...employeeFieldAccessibility('employee-name-en', t('nameEnglish'))}
        id="employee-name-en"
        value={text(form.name_en)}
        onChange={(event) => setField('name_en', event.target.value)}
        dir="ltr"
        className={FIELD_CLASS}
      />
    </F>
  );
}

/** A text field that also opens a short list of ready-made values, so the options take no room until asked for. */
function InputWithOptions({ label, options, selected, onSelect, children }: Readonly<{
  label: string;
  options: readonly { value: string; label: string }[];
  selected?: string;
  onSelect: (value: string) => void;
  children: React.ReactNode;
}>) {
  const { t } = useTranslation();
  return (
    <div className="relative">
      {children}
      {options.length > 0 && (
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              type="button"
              aria-label={`${label}: ${t('chooseFromList')}`}
              className="absolute end-1 top-1/2 h-8 w-8 -translate-y-1/2 rounded-lg p-0 text-muted-foreground"
            >
              <ChevronDown size={16} aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="max-h-64 min-w-40 overflow-y-auto">
            {options.map((option) => (
              <DropdownMenuItem
                key={option.value}
                onClick={() => onSelect(option.value)}
                className={selected === option.value ? 'font-semibold text-primary' : undefined}
              >
                {option.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}

function JobTitleField() {
  const { t } = useTranslation();
  const tl = useTl();
  const { form, setField } = useEmployeeFormField();
  return (
    <F label={t('jobTitle')} htmlFor="employee-job-title">
      <InputWithOptions
        label={t('jobTitle')}
        options={JOB_TITLES.map((jobTitle) => ({ value: jobTitle, label: tl(jobTitle) }))}
        selected={form.job_title}
        onSelect={(jobTitle) => setField('job_title', jobTitle)}
      >
        <Input
          {...employeeFieldAccessibility('employee-job-title', t('jobTitle'))}
          id="employee-job-title"
          value={jobTitleDisplay(form.job_title, tl)}
          onChange={(event) => setField('job_title', canonicalJobTitle(event.target.value, tl))}
          placeholder={t('jobTitlePlaceholder')}
          className={`${FIELD_CLASS} pe-10`}
        />
      </InputWithOptions>
    </F>
  );
}

function PhoneField() {
  const { t } = useTranslation();
  const { form, errors, setField } = useEmployeeFormField();
  const error = errors.phone?.message;
  return (
    <F label={t('phone')} htmlFor="employee-phone" required error={error}>
      <Input
        {...employeeFieldAccessibility('employee-phone', t('phone'), error)}
        id="employee-phone"
        type="tel"
        autoComplete="tel"
        value={text(form.phone)}
        onChange={(event) => setField('phone', clampEmployeePhoneInput(event.target.value))}
        dir="ltr"
        inputMode="numeric"
        maxLength={EMPLOYEE_INTL_PHONE_DIGITS}
        className={`${FIELD_CLASS} font-mono`}
      />
    </F>
  );
}

function EmailField() {
  const { t } = useTranslation();
  const { form, errors, setField } = useEmployeeFormField();
  const error = errors.email?.message;
  return (
    <F label={t('email')} htmlFor="employee-email" error={error}>
      <Input
        {...employeeFieldAccessibility('employee-email', t('email'), error)}
        id="employee-email"
        type="email"
        autoComplete="email"
        spellCheck="false"
        value={normalizeEmployeeEmail(text(form.email))}
        onChange={(event) => setField('email', normalizeEmployeeEmail(event.target.value))}
        dir="ltr"
        className={FIELD_CLASS}
      />
    </F>
  );
}

function NationalIdField() {
  const { t } = useTranslation();
  const { form, errors, setField } = useEmployeeFormField();
  const error = errors.national_id?.message;
  return (
    <F label={t('nationalId')} htmlFor="employee-national-id" required error={error}>
      <Input
        {...employeeFieldAccessibility('employee-national-id', t('nationalId'), error)}
        id="employee-national-id"
        value={text(form.national_id)}
        onChange={(event) => setField('national_id', clampEmployeeNationalIdInput(event.target.value))}
        dir="ltr"
        inputMode="numeric"
        maxLength={EMPLOYEE_NATIONAL_ID_DIGITS}
        className={`${FIELD_CLASS} font-mono`}
      />
    </F>
  );
}

function TelegramIdField() {
  const { t } = useTranslation();
  const { form, setField } = useEmployeeFormField();
  const hint = (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          type="button"
          aria-label={t('telegramChatIdHint')}
          className="h-5 min-h-0 w-5 min-w-0 rounded-full p-0 text-muted-foreground hover:text-foreground"
        >
          <Info size={14} aria-hidden />
        </Button>
      </TooltipTrigger>
      <TooltipContent className="max-w-64 text-xs">{t('telegramChatIdHint')}</TooltipContent>
    </Tooltip>
  );
  return (
    <F label={t('telegramChatId')} htmlFor="employee-telegram-id" labelAddon={hint}>
      <Input
        {...employeeFieldAccessibility('employee-telegram-id', t('telegramChatId'))}
        id="employee-telegram-id"
        value={text(form.telegram_chat_id)}
        onChange={(event) => setField('telegram_chat_id', event.target.value.replace(/\D/gu, ''))}
        dir="ltr"
        inputMode="numeric"
        placeholder={t('telegramChatIdPlaceholder')}
        className={FIELD_CLASS}
      />
    </F>
  );
}

function NationalityField() {
  const { t } = useTranslation();
  const tl = useTl();
  const { form, setField } = useEmployeeFormField();
  return (
    <F label={t('nationality')}>
      <Select value={text(form.nationality)} onValueChange={(value) => setField('nationality', value)}>
        <SelectTrigger aria-label={t('nationality')} className="h-10 rounded-xl border-border/80">
          <SelectValue placeholder={t('selectNationality')} />
        </SelectTrigger>
        <SelectContent>
          {NATIONALITIES.map((nationality) => (
            <SelectItem key={nationality} value={nationality}>{tl(nationality)}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </F>
  );
}

function CommercialRecordField() {
  const { t } = useTranslation();
  const { form, setField } = useEmployeeFormField();
  const { recordNames } = useCommercialRecords();
  return (
    <F label={t('commercialRegistration')} htmlFor="employee-commercial-record">
      <InputWithOptions
        label={t('commercialRegistration')}
        options={recordNames.map((name) => ({ value: name, label: name }))}
        selected={form.commercial_record}
        onSelect={(name) => setField('commercial_record', name)}
      >
        <Input
          {...employeeFieldAccessibility('employee-commercial-record', t('commercialRegistration'))}
          id="employee-commercial-record"
          value={text(form.commercial_record)}
          onChange={(event) => setField('commercial_record', event.target.value)}
          placeholder={t('commercialRecordPlaceholder')}
          className={`${FIELD_CLASS} pe-10`}
        />
      </InputWithOptions>
    </F>
  );
}

function QiwaMoneyField({ id, field, labelKey }: Readonly<{ id: string; field: QiwaField; labelKey: string }>) {
  const { t } = useTranslation();
  const { form, errors, setField } = useEmployeeFormField();
  const label = t(labelKey);
  const error = errors[field]?.message;
  return (
    <F label={label} htmlFor={id} error={error}>
      <Input
        {...employeeFieldAccessibility(id, label, error)}
        id={id}
        type="number"
        min="0"
        max="9999999999.99"
        step="0.01"
        inputMode="decimal"
        value={text(form[field])}
        onChange={(event) => setField(field, event.target.value)}
        dir="ltr"
        className={`${FIELD_CLASS} font-mono`}
      />
    </F>
  );
}

function IbanValidityMark({ iban }: Readonly<{ iban: string }>) {
  const { t } = useTranslation();
  if (!iban) return null;
  return (
    <div className="pointer-events-none absolute end-2.5 top-1/2 -translate-y-1/2" dir="ltr">
      {isValidIBAN(iban)
        ? <CircleCheck className="text-success" size={16} role="img" aria-label={t('ibanValid')} />
        : <CircleX className="text-destructive" size={16} role="img" aria-label={t('ibanInvalid')} />}
    </div>
  );
}

function BankNameBadge({ iban }: Readonly<{ iban: string }>) {
  const bankName = iban && isValidIBAN(iban) ? getSaudiBankName(iban) : null;
  if (!bankName) return null;
  return (
    <div className={`mt-1 text-xs font-semibold px-2 py-0.5 rounded-md inline-block bg-muted/50 ${getSaudiBankColor(iban)}`}>
      {bankName}
    </div>
  );
}

function IbanField() {
  const { t } = useTranslation();
  const { form, errors, setField } = useEmployeeFormField();
  const iban = normalizeEmployeeBankAccount(text(form.bank_account_number));
  const error = errors.bank_account_number?.message;
  return (
    <F label={t('bankAccountIban')} htmlFor="employee-iban" error={error}>
      <div className="space-y-1.5">
        <div className="relative">
          {/*
            The field is `dir="ltr"` because an IBAN is always read left-to-right, so
            the validity marker belongs at that run's trailing edge — `pe`/`end`, which
            resolve against the input's own direction rather than the page's.
          */}
          <Input
            {...employeeFieldAccessibility('employee-iban', t('bankAccountIban'), error)}
            id="employee-iban"
            value={iban}
            onChange={(event) => setField('bank_account_number', normalizeEmployeeBankAccount(event.target.value))}
            dir="ltr"
            placeholder="SA0000000000000000000000"
            className={`pe-8 font-mono text-sm tracking-wider ${FIELD_CLASS}`}
          />
          <IbanValidityMark iban={iban} />
        </div>
        <BankNameBadge iban={iban} />
      </div>
    </F>
  );
}

function CityPicker({ value, options, onSelect }: Readonly<{ value: string; options: readonly string[]; onSelect: (city: string) => void }>) {
  const { t } = useTranslation();
  return (
    <Select value={value || undefined} onValueChange={onSelect}>
      <SelectTrigger className="w-full h-10 rounded-xl border-border/80" aria-label={t('addCity')}>
        <SelectValue placeholder={t('selectCity')} />
      </SelectTrigger>
      <SelectContent>
        {options.length > 0
          ? options.map((city) => <SelectItem key={city} value={city}>{cityLabel(city)}</SelectItem>)
          : <div className="px-2 py-1.5 text-sm text-muted-foreground">{t('allBaseCitiesAdded')}</div>}
      </SelectContent>
    </Select>
  );
}

function SelectedCities({ cities, onRemove }: Readonly<{ cities: readonly string[]; onRemove: (city: string) => void }>) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap gap-1.5 min-h-[28px] items-center">
      {cities.length === 0 && <span className="text-xs text-muted-foreground">{t('noCitiesAdded')}</span>}
      {cities.map((city) => (
        <Button
          variant="ghost"
          key={city}
          type="button"
          onClick={() => onRemove(city)}
          aria-label={t('removeCityNamed', { city: cityLabel(city, city) })}
          className="inline-flex min-h-11 items-center gap-1 rounded-full border border-border/80 bg-muted/60 px-2.5 py-0.5 text-xs font-medium text-foreground hover:bg-destructive/10 hover:border-destructive/30 hover:text-destructive transition-colors sm:min-h-7"
        >
          <span>{cityLabel(city, city)}</span>
          <X size={12} aria-hidden />
        </Button>
      ))}
    </div>
  );
}

function CitiesField() {
  const { t } = useTranslation();
  const [citySelectValue, setCitySelectValue] = useState('');
  const { form, setField, getValues } = useEmployeeFormField();
  const selectedCities = form.cities ?? [];
  const availableCityOptions = DEFAULT_EMPLOYEE_CITY_OPTIONS.filter((city) => !selectedCities.includes(city));

  const upsertCity = (value: string) => {
    const normalized = normalizeEmployeeCityValue(value);
    if (!normalized) return;
    setField('cities', normalizeEmployeeCities([...(getValues('cities') || []), normalized]));
    setCitySelectValue('');
  };

  const removeCity = (value: string) => {
    const normalized = normalizeEmployeeCityValue(value);
    if (!normalized) return;
    setField('cities', normalizeEmployeeCities(
      (getValues('cities') || []).filter((city) => city !== normalized),
    ));
  };

  return (
    <F label={t('cities')}>
      <div className="space-y-2">
        <CityPicker value={citySelectValue} options={availableCityOptions} onSelect={upsertCity} />
        <SelectedCities cities={selectedCities} onRemove={removeCity} />
      </div>
    </F>
  );
}

function EmployeeDateField({ id, field, labelKey }: Readonly<{ id: string; field: DateField; labelKey: string }>) {
  const { t } = useTranslation();
  const { form, setField } = useEmployeeFormField();
  const label = t(labelKey);
  return (
    <F label={label} htmlFor={id}>
      <Input
        {...employeeFieldAccessibility(id, label)}
        id={id}
        type="date"
        value={text(form[field])}
        onChange={(event) => setField(field, normalizeArabicDigits(event.target.value))}
        className={FIELD_CLASS}
      />
    </F>
  );
}

function EmployeeStatusField() {
  const { t } = useTranslation();
  const { form, setField } = useEmployeeFormField();
  return (
    <F label={t('employeeStatus')}>
      <Select value={form.status ?? 'active'} onValueChange={value => {
        if (isEmployeeStatus(value)) setField('status', value);
      }}>
        <SelectTrigger aria-label={t('employeeStatus')} className="h-10 rounded-xl border-border/80">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {EMPLOYEE_STATUSES.map(value => <SelectItem key={value} value={value}>{t(value)}</SelectItem>)}
        </SelectContent>
      </Select>
    </F>
  );
}

function PayslipLanguageField() {
  const { t } = useTranslation();
  const { form, setField } = useEmployeeFormField();
  const languages = [
    { value: 'ar', code: 'AR', label: t('languageArabic') },
    { value: 'en', code: 'EN', label: t('languageEnglish') },
  ] as const;
  return (
    <F label={t('payslipLanguage')}>
      <div className="mt-1 flex gap-2">
        {languages.map((language) => (
          <Button
            variant="ghost"
            key={language.value}
            type="button"
            onClick={() => setField('preferred_language', language.value)}
            aria-pressed={form.preferred_language === language.value}
            className={`flex flex-1 h-10 items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition-[color,background-color,border-color,box-shadow,opacity,transform] ${
              form.preferred_language === language.value
                ? 'border-primary bg-primary text-primary-foreground shadow-xs font-semibold'
                : 'border-border/80 bg-background text-muted-foreground hover:border-primary/50 hover:text-foreground'
            }`}
          >
            <Languages size={15} aria-hidden />
            <span className="font-mono text-xs font-bold opacity-80">{language.code}</span>
            {' '}
            <span>{language.label}</span>
          </Button>
        ))}
      </div>
    </F>
  );
}
