import { useCallback, useState } from 'react';
import { CircleCheck, CircleX, Info, Languages, X } from 'lucide-react';
import { useFormContext, useWatch, type FieldPath, type FieldPathValue } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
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

export function EmployeeBasicInfoStep() {
  const { t } = useTranslation();
  const tl = useTl();
  const [citySelectValue, setCitySelectValue] = useState('');
  const { setValue, getValues, control, formState } = useFormContext<EmployeeFormValues>();
  const form = useWatch({ control });
  const errors = formState.errors;
  const selectedCities = form.cities ?? [];
  const { recordNames: commercialRecordNames } = useCommercialRecords();
  const availableCityOptions = DEFAULT_EMPLOYEE_CITY_OPTIONS.filter((city) => !selectedCities.includes(city));

  const setField = useCallback(<K extends FieldPath<EmployeeFormValues>>(
    key: K,
    value: FieldPathValue<EmployeeFormValues, K>,
  ) => {
    setValue(key, value, { shouldDirty: true });
  }, [setValue]);

  const upsertCity = useCallback((value: string) => {
    const normalized = normalizeEmployeeCityValue(value);
    if (!normalized) return;
    setField('cities', normalizeEmployeeCities([...(getValues('cities') || []), normalized]));
    setCitySelectValue('');
  }, [getValues, setField]);

  const removeCity = useCallback((value: string) => {
    const normalized = normalizeEmployeeCityValue(value);
    if (!normalized) return;
    setField('cities', normalizeEmployeeCities(
      (getValues('cities') || []).filter((city) => city !== normalized),
    ));
  }, [getValues, setField]);

  const bankAccountNumber = normalizeEmployeeBankAccount(form.bank_account_number ?? '');
  const bankName = bankAccountNumber && isValidIBAN(bankAccountNumber)
    ? getSaudiBankName(bankAccountNumber)
    : null;

  return (
    <section className="grid grid-cols-1 gap-4 sm:grid-cols-2" aria-labelledby="employee-basic-step-heading">
      <div className="sm:col-span-2">
        <SectionTitle id="employee-basic-step-heading" title={`── ${t('basicData')} ──`} />
      </div>

      {/* 1. الاسم الكامل */}
      <F label={t('fullName')} htmlFor="employee-name" required error={errors.name?.message}>
        <Input
          {...employeeFieldAccessibility('employee-name', t('fullName'), errors.name?.message)}
          id="employee-name"
          value={form.name ?? ''}
          onChange={(event) => setField('name', event.target.value)}
          className="h-10 rounded-xl border-border/80 focus-visible:ring-2 focus-visible:ring-primary/20 focus-visible:border-primary"
        />
      </F>

      {/* 2. الاسم بالإنجليزية */}
      <F label={t('nameEnglish')} htmlFor="employee-name-en">
        <Input
          {...employeeFieldAccessibility('employee-name-en', t('nameEnglish'))}
          id="employee-name-en"
          value={form.name_en ?? ''}
          onChange={(event) => setField('name_en', event.target.value)}
          dir="ltr"
          className="h-10 rounded-xl border-border/80 focus-visible:ring-2 focus-visible:ring-primary/20 focus-visible:border-primary"
        />
      </F>

      {/* 3. المسمى الوظيفي */}
      <F label={t('jobTitle')} htmlFor="employee-job-title">
        <Input
          {...employeeFieldAccessibility('employee-job-title', t('jobTitle'))}
          id="employee-job-title"
          value={JOB_TITLES.includes(form.job_title ?? '') ? tl(form.job_title ?? '') : form.job_title ?? ''}
          // The box shows a stored title in the UI language, so typing that translation
          // ("Driver") has to land on the stored value ("سائق") or the same job would be
          // saved under two spellings. Anything else is a custom title and kept as typed.
          onChange={(event) => {
            const typed = event.target.value;
            const canonical = JOB_TITLES.find((jobTitle) => tl(jobTitle).localeCompare(typed, undefined, { sensitivity: 'accent' }) === 0);
            setField('job_title', canonical ?? typed);
          }}
          placeholder={t('jobTitlePlaceholder')}
          className="h-10 rounded-xl border-border/80 focus-visible:ring-2 focus-visible:ring-primary/20 focus-visible:border-primary"
        />
        <div className="mt-2 flex flex-wrap gap-1.5">
          {JOB_TITLES.map((jobTitle) => (
            <Button
              variant="ghost"
              key={jobTitle}
              type="button"
              onClick={() => setField('job_title', jobTitle)}
              className={`min-h-11 rounded-full border px-2.5 py-0.5 text-xs font-medium transition-[color,background-color,border-color,box-shadow,opacity,transform] sm:min-h-7 ${
                form.job_title === jobTitle
                  ? 'border-primary bg-primary/10 text-primary font-semibold shadow-2xs'
                  : 'border-border/70 bg-muted/30 text-muted-foreground hover:border-primary/40 hover:text-foreground'
              }`}
            >
              {tl(jobTitle)}
            </Button>
          ))}
        </div>
      </F>

      {/* 4. رقم الجوال */}
      <F label={t('phone')} htmlFor="employee-phone" required error={errors.phone?.message}>
        <Input
          {...employeeFieldAccessibility('employee-phone', t('phone'), errors.phone?.message)}
          id="employee-phone"
          type="tel"
          autoComplete="tel"
          value={form.phone ?? ''}
          onChange={(event) => setField('phone', clampEmployeePhoneInput(event.target.value))}
          dir="ltr"
          inputMode="numeric"
          maxLength={EMPLOYEE_INTL_PHONE_DIGITS}
          className="h-10 rounded-xl border-border/80 font-mono focus-visible:ring-2 focus-visible:ring-primary/20 focus-visible:border-primary"
        />
      </F>

      {/* 5. البريد الإلكتروني */}
      <F label={t('email')} htmlFor="employee-email">
        <Input
          {...employeeFieldAccessibility('employee-email', t('email'))}
          id="employee-email"
          type="email"
          autoComplete="email"
          spellCheck="false"
          value={normalizeEmployeeEmail(form.email ?? '')}
          onChange={(event) => setField('email', normalizeEmployeeEmail(event.target.value))}
          dir="ltr"
          className="h-10 rounded-xl border-border/80 focus-visible:ring-2 focus-visible:ring-primary/20 focus-visible:border-primary"
        />
      </F>

      {/* 6. رقم الهوية / الإقامة */}
      <F label={t('nationalId')} htmlFor="employee-national-id" required error={errors.national_id?.message}>
        <Input
          {...employeeFieldAccessibility('employee-national-id', t('nationalId'), errors.national_id?.message)}
          id="employee-national-id"
          value={form.national_id ?? ''}
          onChange={(event) => setField('national_id', clampEmployeeNationalIdInput(event.target.value))}
          dir="ltr"
          inputMode="numeric"
          maxLength={EMPLOYEE_NATIONAL_ID_DIGITS}
          className="h-10 rounded-xl border-border/80 font-mono focus-visible:ring-2 focus-visible:ring-primary/20 focus-visible:border-primary"
        />
      </F>

      {/* 7. معرف تيليجرام */}
      <F label={t('telegramChatId')} htmlFor="employee-telegram-id">
        <Input
          {...employeeFieldAccessibility('employee-telegram-id', t('telegramChatId'))}
          id="employee-telegram-id"
          value={form.telegram_chat_id ?? ''}
          onChange={(event) => setField('telegram_chat_id', event.target.value.replace(/\D/g, ''))}
          dir="ltr"
          inputMode="numeric"
          placeholder={t('telegramChatIdPlaceholder')}
          className="h-10 rounded-xl border-border/80 focus-visible:ring-2 focus-visible:ring-primary/20 focus-visible:border-primary"
        />
        <span className="mt-1 flex items-start gap-1 text-xs text-muted-foreground">
          <Info size={13} className="mt-0.5 shrink-0" aria-hidden />
          <span>{t('telegramChatIdHint')}</span>
        </span>
      </F>

      {/* 8. الجنسية */}
      <F label={t('nationality')}>
        <Select value={form.nationality ?? ''} onValueChange={(value) => setField('nationality', value)}>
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

      {/* 9. السجل التجاري */}
      <F label={t('commercialRegistration')} htmlFor="employee-commercial-record">
        <div className="space-y-2">
          <Input
            {...employeeFieldAccessibility('employee-commercial-record', t('commercialRegistration'))}
            id="employee-commercial-record"
            list="employee-commercial-records"
            value={form.commercial_record ?? ''}
            onChange={(event) => setField('commercial_record', event.target.value)}
            placeholder={t('commercialRecordPlaceholder')}
            className="h-10 rounded-xl border-border/80 focus-visible:ring-2 focus-visible:ring-primary/20 focus-visible:border-primary"
          />
          <datalist id="employee-commercial-records">
            {commercialRecordNames.map((name) => <option key={name} value={name} />)}
          </datalist>
          {commercialRecordNames.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {commercialRecordNames.slice(0, 8).map((name) => (
                <Button
                  variant="ghost"
                  key={name}
                  type="button"
                  onClick={() => setField('commercial_record', name)}
                    className={`min-h-11 rounded-full border px-2.5 py-0.5 text-xs font-medium transition-[color,background-color,border-color,box-shadow,opacity,transform] sm:min-h-7 ${
                    form.commercial_record === name
                      ? 'border-primary bg-primary/10 text-primary font-semibold shadow-2xs'
                      : 'border-border/70 bg-muted/30 text-muted-foreground hover:border-primary/40 hover:text-foreground'
                  }`}
                >
                  {name}
                </Button>
              ))}
            </div>
          )}
        </div>
      </F>

      {/* 10. الراتب الأساسي في قوى */}
      <div className="sm:col-span-2"><SectionTitle title={tl('العقد والبيانات البنكية')} /></div>
      <F label={t('qiwaBasicSalary')} htmlFor="employee-qiwa-basic-salary" error={errors.qiwa_basic_salary?.message}>
        <Input
          {...employeeFieldAccessibility('employee-qiwa-basic-salary', t('qiwaBasicSalary'), errors.qiwa_basic_salary?.message)}
          id="employee-qiwa-basic-salary"
          type="number"
          min="0"
          max="9999999999.99"
          step="0.01"
          inputMode="decimal"
          value={form.qiwa_basic_salary ?? ''}
          onChange={(event) => setField('qiwa_basic_salary', event.target.value)}
          dir="ltr"
          className="h-10 rounded-xl border-border/80 focus-visible:ring-2 focus-visible:ring-primary/20 focus-visible:border-primary font-mono"
        />
      </F>

      {/* 11. بدل السكن في قوى */}
      <F label={t('qiwaHousingAllowance')} htmlFor="employee-qiwa-housing" error={errors.qiwa_housing_allowance?.message}>
        <Input
          {...employeeFieldAccessibility('employee-qiwa-housing', t('qiwaHousingAllowance'), errors.qiwa_housing_allowance?.message)}
          id="employee-qiwa-housing"
          type="number"
          min="0"
          max="9999999999.99"
          step="0.01"
          inputMode="decimal"
          value={form.qiwa_housing_allowance ?? ''}
          onChange={(event) => setField('qiwa_housing_allowance', event.target.value)}
          dir="ltr"
          className="h-10 rounded-xl border-border/80 focus-visible:ring-2 focus-visible:ring-primary/20 focus-visible:border-primary font-mono"
        />
      </F>

      {/* 12. بدل النقل في قوى */}
      <F label={t('qiwaTransportAllowance')} htmlFor="employee-qiwa-transport" error={errors.qiwa_transport_allowance?.message}>
        <Input
          {...employeeFieldAccessibility('employee-qiwa-transport', t('qiwaTransportAllowance'), errors.qiwa_transport_allowance?.message)}
          id="employee-qiwa-transport"
          type="number"
          min="0"
          max="9999999999.99"
          step="0.01"
          inputMode="decimal"
          value={form.qiwa_transport_allowance ?? ''}
          onChange={(event) => setField('qiwa_transport_allowance', event.target.value)}
          dir="ltr"
          className="h-10 rounded-xl border-border/80 focus-visible:ring-2 focus-visible:ring-primary/20 focus-visible:border-primary font-mono"
        />
      </F>

      {/* 13. بدلات نقدية أخرى */}
      <F label={t('qiwaOtherCashAllowances')} htmlFor="employee-qiwa-other" error={errors.qiwa_other_cash_allowances?.message}>
        <Input
          {...employeeFieldAccessibility('employee-qiwa-other', t('qiwaOtherCashAllowances'), errors.qiwa_other_cash_allowances?.message)}
          id="employee-qiwa-other"
          type="number"
          min="0"
          max="9999999999.99"
          step="0.01"
          inputMode="decimal"
          value={form.qiwa_other_cash_allowances ?? ''}
          onChange={(event) => setField('qiwa_other_cash_allowances', event.target.value)}
          dir="ltr"
          className="h-10 rounded-xl border-border/80 focus-visible:ring-2 focus-visible:ring-primary/20 focus-visible:border-primary font-mono"
        />
      </F>

      {/* 14. إجمالي العقد في قوى */}
      <F label={t('qiwaContractTotal')} htmlFor="employee-qiwa-contract-value" error={errors.qiwa_contract_value?.message}>
        <Input
          {...employeeFieldAccessibility('employee-qiwa-contract-value', t('qiwaContractTotal'), errors.qiwa_contract_value?.message)}
          id="employee-qiwa-contract-value"
          type="number"
          min="0"
          max="9999999999.99"
          step="0.01"
          inputMode="decimal"
          value={form.qiwa_contract_value ?? ''}
          onChange={(event) => setField('qiwa_contract_value', event.target.value)}
          dir="ltr"
          className="h-10 rounded-xl border-border/80 focus-visible:ring-2 focus-visible:ring-primary/20 focus-visible:border-primary font-mono"
        />
      </F>

      {/* 15. الحساب البنكي (IBAN) */}
      <F label={t('bankAccountIban')} htmlFor="employee-iban" error={errors.bank_account_number?.message}>
        <div className="space-y-1.5">
          <div className="relative">
            {/*
              The field is `dir="ltr"` because an IBAN is always read left-to-right, so
              the validity marker belongs at that run's trailing edge — `pe`/`end`, which
              resolve against the input's own direction rather than the page's.
            */}
            <Input
              {...employeeFieldAccessibility('employee-iban', t('bankAccountIban'), errors.bank_account_number?.message)}
              id="employee-iban"
              value={bankAccountNumber}
              onChange={(event) => setField('bank_account_number', normalizeEmployeeBankAccount(event.target.value))}
              dir="ltr"
              placeholder="SA0000000000000000000000"
              className="pe-8 font-mono text-sm tracking-wider h-10 rounded-xl border-border/80 focus-visible:ring-2 focus-visible:ring-primary/20 focus-visible:border-primary"
            />
            {bankAccountNumber && (
              <div className="pointer-events-none absolute end-2.5 top-1/2 -translate-y-1/2" dir="ltr">
                {isValidIBAN(bankAccountNumber)
                  ? <CircleCheck className="text-success" size={16} role="img" aria-label={t('ibanValid')} />
                  : <CircleX className="text-destructive" size={16} role="img" aria-label={t('ibanInvalid')} />}
              </div>
            )}
          </div>
          {bankName && (
            <div className={`mt-1 text-xs font-semibold px-2 py-0.5 rounded-md inline-block bg-muted/50 ${getSaudiBankColor(bankAccountNumber)}`}>
              {bankName}
            </div>
          )}
        </div>
      </F>

      {/* 16. المدن */}
      <F label={t('cities')}>
        <div className="space-y-2">
          <Select value={citySelectValue || undefined} onValueChange={upsertCity}>
            <SelectTrigger className="w-full h-10 rounded-xl border-border/80" aria-label={t('addCity')}>
              <SelectValue placeholder={t('selectCity')} />
            </SelectTrigger>
            <SelectContent>
              {availableCityOptions.length > 0
                ? availableCityOptions.map((city) => <SelectItem key={city} value={city}>{cityLabel(city)}</SelectItem>)
                : <div className="px-2 py-1.5 text-sm text-muted-foreground">{t('allBaseCitiesAdded')}</div>}
            </SelectContent>
          </Select>
          <div className="flex flex-wrap gap-1.5 min-h-[28px] items-center">
            {selectedCities.length === 0 && <span className="text-xs text-muted-foreground">{t('noCitiesAdded')}</span>}
            {selectedCities.map((city) => (
              <Button
                variant="ghost"
                key={city}
                type="button"
                onClick={() => removeCity(city)}
                aria-label={t('removeCityNamed', { city: cityLabel(city, city) })}
                className="inline-flex min-h-11 items-center gap-1 rounded-full border border-border/80 bg-muted/60 px-2.5 py-0.5 text-xs font-medium text-foreground hover:bg-destructive/10 hover:border-destructive/30 hover:text-destructive transition-colors sm:min-h-7"
              >
                <span>{cityLabel(city, city)}</span>
                <X size={12} aria-hidden />
              </Button>
            ))}
          </div>
        </div>
      </F>

      {/* 17. تاريخ الالتحاق */}
      <F label={t('joinDate')} htmlFor="employee-join-date">
        <Input
          {...employeeFieldAccessibility('employee-join-date', t('joinDate'))}
          id="employee-join-date"
          type="date"
          value={form.join_date ?? ''}
          onChange={(event) => setField('join_date', normalizeArabicDigits(event.target.value))}
          className="h-10 rounded-xl border-border/80 focus-visible:ring-2 focus-visible:ring-primary/20 focus-visible:border-primary"
        />
      </F>

      {/* 18. تاريخ الميلاد */}
      <F label={t('birthDate')} htmlFor="employee-birth-date">
        <Input
          {...employeeFieldAccessibility('employee-birth-date', t('birthDate'))}
          id="employee-birth-date"
          type="date"
          value={form.birth_date ?? ''}
          onChange={(event) => setField('birth_date', normalizeArabicDigits(event.target.value))}
          className="h-10 rounded-xl border-border/80 focus-visible:ring-2 focus-visible:ring-primary/20 focus-visible:border-primary"
        />
      </F>

      {/* 19. لغة مسير الرواتب */}
      <F label={t('payslipLanguage')}>
        <div className="mt-1 flex gap-2">
          {([
            { value: 'ar', code: 'AR', label: t('languageArabic') },
            { value: 'en', code: 'EN', label: t('languageEnglish') },
          ] as const).map((language) => (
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
    </section>
  );
}
