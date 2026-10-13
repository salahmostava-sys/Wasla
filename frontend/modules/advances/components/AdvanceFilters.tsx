import { Search, AlertTriangle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatCurrency } from '@shared/lib/formatters';

import { Input } from '@shared/components/ui/input';
import { Button } from '@shared/components/ui/button';

interface AdvanceFiltersProps {
  writtenOffTotals: { count: number; remaining: number };
  showWrittenOff: boolean;
  setShowWrittenOff: (v: boolean | ((p: boolean) => boolean)) => void;
  search: string;
  setSearch: (v: string) => void;
  statusFilter: string;
  setStatusFilter: (v: string) => void;
}

export const AdvanceFilters = ({
  writtenOffTotals,
  showWrittenOff,
  setShowWrittenOff,
  search,
  setSearch,
  statusFilter,
  setStatusFilter,
}: Readonly<AdvanceFiltersProps>) => {
  const { t } = useTranslation();
  return (
    <>
      {writtenOffTotals.count > 0 && (
        <Button variant="ghost"
          type="button"
          aria-expanded={showWrittenOff}
          onClick={() => { setShowWrittenOff(v => !v); }}
          className={`w-full flex items-center gap-3 rounded-xl border p-3 text-sm transition-colors ${showWrittenOff ? 'bg-destructive/10 border-destructive/30' : 'bg-muted/30 border-border/40 hover:bg-muted/50'}`}>
          <AlertTriangle size={16} className="text-destructive flex-shrink-0" />
          <span className="font-medium text-foreground">{t('advanceWrittenOffRiders', { count: writtenOffTotals.count })}</span>
          <span className="font-bold text-destructive ms-1">{formatCurrency(writtenOffTotals.remaining, t('currencySar'))}</span>
          <span className="ms-auto text-xs text-muted-foreground">{showWrittenOff ? t('advanceHideWrittenOff') : t('advanceShowWrittenOff')}</span>
        </Button>
      )}
      {!showWrittenOff && (
    <div className="flex items-center gap-3 flex-wrap">
      <div className="relative flex-1 max-w-sm">
        <Search size={16} className="absolute start-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
        <Input aria-label={t('advanceSearch')} placeholder={t('advanceSearchPlaceholder')} className="ps-8 pe-3" value={search} onChange={e => setSearch(e.target.value)} />
      </div>
      <div className="flex gap-2 flex-wrap" role="group" aria-label={t('advanceStatusFilter')}>
        {[{ v: 'all', l: t('all') }, { v: 'active', l: t('active') }, { v: 'has_debt', l: t('advanceHasDebt') }, { v: 'completed', l: t('advanceCompleted') }].map(s => (
          <Button variant="ghost" type="button" key={s.v} onClick={() => setStatusFilter(s.v)}
            aria-pressed={statusFilter === s.v}
            className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors border ${statusFilter === s.v ? 'bg-primary text-primary-foreground border-primary' : 'bg-[var(--ds-field-bg)] border-[var(--ds-field-border)] text-muted-foreground hover:bg-accent'}`}>
            {s.l}
          </Button>
        ))}
      </div>
    </div>
      )}
    </>
  );
};
