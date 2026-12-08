import { useTranslation } from 'react-i18next';
import { TabsList, TabsTrigger } from '@shared/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';

type ProfileTab = Readonly<{ value: string; label: string }>;

type EmployeeProfileTabNavProps = Readonly<{
  tabs: readonly ProfileTab[];
  activeTab: string;
  onTabChange: (tab: string) => void;
}>;

/** The profile's section switcher: a select on phones, a tab row from `md` up. Render inside `<Tabs>`. */
export function EmployeeProfileTabNav({ tabs, activeTab, onTabChange }: EmployeeProfileTabNavProps) {
  const { t } = useTranslation();
  const options = tabs.map(({ value, label }) => <SelectItem key={value} value={value}>{label}</SelectItem>);
  const triggers = tabs.map(({ value, label }) => (
    <TabsTrigger key={value} value={value} className="min-h-11 px-4 md:min-h-9">{label}</TabsTrigger>
  ));

  return (
    <>
      <div className="w-full md:hidden">
        <Select value={activeTab} onValueChange={onTabChange}>
          <SelectTrigger aria-label={t('employeeProfileSections')} className="h-11 w-full bg-background">
            <SelectValue placeholder={t('employeeProfileSections')} />
          </SelectTrigger>
          <SelectContent>{options}</SelectContent>
        </Select>
      </div>
      <TabsList className="hidden h-auto w-fit flex-wrap gap-1 md:flex">{triggers}</TabsList>
    </>
  );
}
