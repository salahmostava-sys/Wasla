import { useState, useEffect, useRef } from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '@shared/components/ui/popover';
import { Input } from '@shared/components/ui/input';
import { Button } from '@shared/components/ui/button';
import { Check, ChevronsUpDown, ChevronUp, ChevronDown } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { AppRow, Employee, SortDir } from '@modules/employees/types/tier.types';
import { readablePlatformText } from '@shared/lib/colorContrast';


export const AppMultiSelect = ({
  apps, selected, onChange,
}: { apps: AppRow[]; selected: string[]; onChange: (ids: string[]) => void }) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const toggle = (id: string) =>
    onChange(selected.includes(id) ? selected.filter(x => x !== id) : [...selected, id]);

  const chosen = apps.filter(a => selected.includes(a.id));
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button aria-label={t('communicationsPlatforms')} variant="ghost" type="button" className="min-h-[38px] w-full flex flex-wrap gap-1 items-center px-2 py-1 rounded-lg border border-border/50 bg-background hover:border-primary/50 transition-colors text-start">
          {chosen.length === 0
            ? <span className="text-xs text-muted-foreground">{t('communicationsSelectPlatforms')}</span>
            : chosen.map(a => (
              <span key={a.id} className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-xs font-semibold"
                style={{ background: a.brand_color, color: readablePlatformText(a.brand_color, a.text_color) }}>
                {a.name}
              </span>
            ))}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-52 p-1" align="start">
        {apps.map(a => (
          <Button variant="ghost" type="button" key={a.id} onClick={() => toggle(a.id)}
            className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-muted transition-colors text-sm">
            <Check size={13} className={selected.includes(a.id) ? 'text-primary' : 'opacity-0'} />
            <span className="w-3 h-3 rounded-full flex-shrink-0" style={{ background: a.brand_color }} />
            {a.name}
          </Button>
        ))}
      </PopoverContent>
    </Popover>
  );
};

export const EmployeeSelect = ({
  employees, value, onChange,
}: { employees: Employee[]; value: string; onChange: (id: string) => void }) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  const chosen = employees.find(e => e.id === value);
  const filtered = employees.filter(e => e.name.includes(q));

  useEffect(() => {
    if (!open) return undefined;
    const handler = (e: MouseEvent) => { if (e.target instanceof Node && !ref.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <Button aria-label={t('communicationsRider')} variant="ghost" type="button" onClick={() => setOpen(o => !o)}
        className="w-full min-w-[160px] flex items-center justify-between gap-1 px-2 py-1.5 rounded-lg border border-border/50 bg-background hover:border-primary/50 transition-colors text-sm">
        <span className={chosen ? 'text-foreground' : 'text-muted-foreground'}>
          {chosen ? chosen.name : t('communicationsNoRider')}
        </span>
        <ChevronsUpDown size={12} className="text-muted-foreground flex-shrink-0" />
      </Button>
      {open && (
        <div className="absolute z-50 top-full mt-1 w-56 bg-popover border border-border shadow-card overflow-hidden rounded-2xl">
          <div className="p-1.5 border-b border-border">
            <Input aria-label={t('communicationsSearchRiders')} value={q} onChange={e => setQ(e.target.value)} placeholder={t('search')} className="h-8 text-xs"
              autoFocus // skipcq: JS-0757
              />
          </div>
          <div className="max-h-48 overflow-y-auto">
            <Button variant="ghost" type="button" onClick={() => { onChange(''); setOpen(false); setQ(''); }}
              className="w-full flex items-center gap-2 px-2.5 py-2 hover:bg-muted transition-colors text-sm text-start border-b border-border mb-1">
              <Check size={13} className={!value ? 'text-primary' : 'opacity-0'} />
              <span className="text-muted-foreground italic">{t('communicationsNoRider')}</span>
            </Button>
            {filtered.map(e => (
              <Button variant="ghost" type="button" key={e.id} onClick={() => { onChange(e.id); setOpen(false); setQ(''); }}
                className="w-full flex items-center gap-2 px-2.5 py-2 hover:bg-muted transition-colors text-sm text-start">
                <Check size={13} className={e.id === value ? 'text-primary' : 'opacity-0'} />
                <span>{e.name}</span>
                {e.sponsorship_status === 'absconded' && (
                  <span className="ms-auto text-xs text-destructive">{t('absconded')}</span>
                )}
              </Button>
            ))}
            {filtered.length === 0 && <p className="text-xs text-muted-foreground p-3 text-center">{t('communicationsNoRiderResults')}</p>}
          </div>
        </div>
      )}
    </div>
  );
};

export const SortIcon = ({ field, sortField, sortDir }: { field: string; sortField: string | null; sortDir: SortDir }) => {
  if (sortField !== field) return <span className="inline-block size-[11px] ms-1" aria-hidden />;
  if (sortDir === 'asc') return <ChevronUp size={11} className="text-primary inline ms-1" />;
  return <ChevronDown size={11} className="text-primary inline ms-1" />;
};

export const ThSort = ({ field, label, className, sortField, sortDir, onSort }: { field: string; label: string; className?: string; sortField: string | null; sortDir: SortDir; onSort: (field: string) => void }) => (
  <th
    scope="col"
    aria-sort={sortField === field ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
    className={`ta-th border-b border-border/50 select-none ${className ?? ''}`}
  >
    {/* Start-aligned like the values below it, so the label and the column's values share
        one edge; the arrow trails the label instead of joining a centred group. */}
    <Button variant="ghost"
      type="button"
      className="h-auto min-h-0 justify-start gap-1 bg-transparent p-0 text-current cursor-pointer hover:bg-transparent hover:opacity-80 transition-opacity"
      onClick={() => onSort(field)}
    >
      {label} <SortIcon field={field} sortField={sortField} sortDir={sortDir} />
    </Button>
  </th>
);
