import { Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import type { AppRow } from '@modules/fuel/types/fuel.types';

export function FuelSearchBox({ search, setSearch }: Readonly<{ search: string; setSearch: (v: string) => void }>) {
  const { t } = useTranslation();

  return (
    <div className="relative w-[240px] min-w-[200px] max-w-[300px]">
      <Search size={14} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <Input
        aria-label={t('fuelSearchRiderLabel')}
        placeholder={t('fuelSearchRider')}
        className={`h-8 ps-9 text-xs ${search.trim() ? 'pe-14' : 'pe-3'}`}
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      {search.trim() ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="absolute end-1 top-1/2 -translate-y-1/2 h-7 px-2 text-[10px] text-muted-foreground"
          onClick={() => setSearch('')}
        >
          {t('clear')}
        </Button>
      ) : null}
    </div>
  );
}

export function FuelPlatformTabs(props: Readonly<{
  platformTab: string;
  setPlatformTab: (v: string) => void;
  apps: AppRow[];
}>) {
  const { platformTab, setPlatformTab, apps } = props;
  const { t } = useTranslation();

  const tabClass = (active: boolean) =>
    `px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${active ? 'bg-primary text-primary-foreground border-primary' : 'bg-card border-border hover:bg-muted/50'}`;

  return (
    <div className="flex flex-wrap gap-2 items-center">
      <span className="text-xs text-muted-foreground font-medium">{t('platform')}:</span>
      <Button variant="ghost" type="button" onClick={() => setPlatformTab('all')} className={tabClass(platformTab === 'all')}>
        {t('all')}
      </Button>
      {apps.map((app) => (
        <Button variant="ghost" key={app.id} type="button" onClick={() => setPlatformTab(app.id)} className={tabClass(platformTab === app.id)}>
          {app.name}
        </Button>
      ))}
    </div>
  );
}
