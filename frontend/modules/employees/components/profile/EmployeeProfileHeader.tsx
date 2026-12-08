import { useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight, FileText, MessageCircle, Pencil, Phone, Send } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import { OverflowMenu, type MenuItem } from '@shared/components/ui/overflow-menu';
import { useLanguage } from '@app/providers/LanguageContext';
import { toTelUrl, toWhatsAppUrl } from '@shared/lib/phoneLinks';
import type { Employee, EmployeeApp } from './employeeProfile.types';
import { statusLabels, statusStyles } from './employeeProfile.utils';

type EmployeeProfileHeaderProps = Readonly<{
  employee: Employee;
  photoUrl: string | null;
  apps: EmployeeApp[];
  onBack: () => void;
  onEdit?: () => void;
  onPrintStatement: () => void;
  onTestTelegram?: () => void;
  testingTelegram?: boolean;
}>;

const ACTION_BUTTON = 'min-h-11 gap-2 rounded-xl bg-card shadow-card sm:min-h-10';

/** Page title, breadcrumb, contact/statement actions and the rider's identity card. */
export function EmployeeProfileHeader({
  employee, photoUrl, apps, onBack, onEdit, onPrintStatement, onTestTelegram, testingTelegram,
}: EmployeeProfileHeaderProps) {
  const { t } = useTranslation();
  const { isRTL } = useLanguage();
  const whatsAppUrl = toWhatsAppUrl(employee.phone);
  const telUrl = toTelUrl(employee.phone);
  const Separator = isRTL ? ChevronLeft : ChevronRight;

  const moreItems: MenuItem[] = [];
  if (telUrl) {
    moreItems.push({ id: 'call', label: t('call'), icon: <Phone size={14} />, onClick: () => { globalThis.location.href = telUrl; } });
  }
  if (onTestTelegram) {
    moreItems.push({ id: 'telegram', label: t('testTelegram'), icon: <Send size={14} />, onClick: onTestTelegram, disabled: testingTelegram });
  }

  const appNames = apps.map((app) => app.apps?.name ?? app.app_id).join(' · ');

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="page-title">{t('riderProfileTitle')}</h1>
          <nav aria-label={t('pageBreadcrumb')} className="mt-1 flex items-center gap-1 text-sm text-muted-foreground">
            <Button variant="ghost" size="sm" onClick={onBack} className="h-auto min-h-0 px-1 font-normal text-muted-foreground hover:bg-transparent hover:text-foreground">
              {t('employees')}
            </Button>
            <Separator size={14} aria-hidden />
            <span className="truncate text-foreground">{employee.name}</span>
          </nav>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {whatsAppUrl && (
            <Button as="a" href={whatsAppUrl} target="_blank" rel="noopener noreferrer" variant="outline" className={ACTION_BUTTON}>
              <MessageCircle size={16} aria-hidden />
              {t('whatsapp')}
            </Button>
          )}
          {onEdit && (
            <Button variant="outline" onClick={onEdit} className={ACTION_BUTTON}>
              <Pencil size={16} aria-hidden />
              {t('edit')}
            </Button>
          )}
          <Button variant="outline" onClick={onPrintStatement} className={`${ACTION_BUTTON} border-foreground`}>
            <FileText size={16} aria-hidden />
            {t('accountStatement')}
          </Button>
          {moreItems.length > 0 && (
            <OverflowMenu items={moreItems} variant="meatballs" label={t('moreActions')} align="right" />
          )}
        </div>
      </div>

      <section className="ds-section flex flex-wrap items-center gap-5 p-5 sm:p-6">
        <div className="grid size-[72px] shrink-0 place-items-center overflow-hidden rounded-2xl border bg-[var(--ds-tile-primary)] text-3xl font-bold text-primary">
          {photoUrl
            ? <img src={photoUrl} width={72} height={72} className="size-full object-cover" alt="" />
            : <span aria-hidden>{employee.name.trim().charAt(0)}</span>}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="font-display max-w-full break-words text-2xl font-bold text-foreground">{employee.name}</h2>
            <span className={statusStyles[employee.status] || 'badge-info'}>{statusLabels[employee.status] || employee.status}</span>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
            {appNames && <span className="font-semibold text-foreground">{appNames}</span>}
            {employee.national_id && <span dir="ltr">{employee.national_id}</span>}
            {employee.phone && <span dir="ltr">{employee.phone}</span>}
          </div>
        </div>
      </section>
    </div>
  );
}
