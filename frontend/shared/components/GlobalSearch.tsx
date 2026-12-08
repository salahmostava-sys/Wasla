import { useState, useEffect, useRef, useCallback } from 'react';
import { Search, X, Users, Car, CreditCard, Loader2 } from 'lucide-react';
import { useLanguage } from '@app/providers/LanguageContext';
import { Link } from 'react-router-dom';
import { searchService } from '@services/searchService';
import { logError } from '@shared/lib/logger';
import { cn } from '@shared/lib/utils';
import { Input } from '@shared/components/ui/input';
import { Button } from '@shared/components/ui/button';
import { useTranslation } from 'react-i18next';

interface SearchResult {
  id: string;
  label: string;
  sub?: string;
  type: 'employee' | 'vehicle' | 'advance';
  href: string;
}

export default function GlobalSearch() {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchFailed, setSearchFailed] = useState(false);
  const requestId = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const { isRTL } = useLanguage();
  const { t } = useTranslation();

  const invalidateSearch = useCallback(() => { requestId.current++; }, []);

  const search = useCallback(async (q: string) => {
    const id = ++requestId.current;
    setSearchFailed(false);
    if (q.trim().length < 2) { setResults([]); setLoading(false); return; }
    setLoading(true);
    try {
      const { employees, vehicles } = await searchService.searchEmployeesAndVehicles(q);
      if (id !== requestId.current) return;
      const out: SearchResult[] = [];

      employees.forEach(e => {
        out.push({
          id: e.id,
          label: e.name,
          sub: e.phone || e.national_id || undefined,
          type: 'employee',
          href: `/employees?employee=${encodeURIComponent(e.id)}`,
        });
      });

      vehicles.forEach(v => {
        out.push({
          id: v.id,
          label: v.plate_number,
          sub: [v.brand, v.model].filter(Boolean).join(' ') || undefined,
          type: 'vehicle',
          href: `/motorcycles?vehicle=${encodeURIComponent(v.id)}`,
        });
      });

      setResults(out);
    } catch (err) {
      if (id !== requestId.current) return;
      logError('[GlobalSearch] search failed', err);
      setResults([]);
      setSearchFailed(true);
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => search(query), 300);
    return () => {
      clearTimeout(timer);
      invalidateSearch();
    };
  }, [query, search, invalidateSearch]);

  // Close outside click
  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);

  // Keyboard shortcut
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      }
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', h);
    return () => document.removeEventListener('keydown', h);
  }, []);

  const typeIcon = (type: SearchResult['type']) => {
    if (type === 'employee') return <Users size={13} className="text-primary" />;
    if (type === 'vehicle') return <Car size={13} className="text-info" />;
    return <CreditCard size={13} className="text-warning" />;
  };

  const updateQuery = (value: string) => {
    invalidateSearch();
    setQuery(value);
    setResults([]);
    setSearchFailed(false);
    setLoading(value.trim().length >= 2);
  };

  const handleSelect = () => {
    setOpen(false);
    updateQuery('');
  };

  return (
    <div className="relative w-full" ref={containerRef}>
      <div className={cn(
        // A white pill with a hairline on the canvas-coloured header.
        'flex items-center gap-2 h-11 md:h-10 px-4 rounded-full border border-border bg-card text-sm transition-[border-color,box-shadow] w-full',
        'hover:border-[var(--ds-border-strong)] focus-within:border-primary/60 focus-within:ring-2 focus-within:ring-ring/20',
      )}>
        <Search size={15} className="text-muted-foreground flex-shrink-0" aria-hidden />
        <Input
          ref={inputRef}
          name="global-search"
          aria-label={t('globalSearchLabel')}
          autoComplete="off"
          spellCheck="false"
          value={query}
          onChange={e => { updateQuery(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          placeholder={t('globalSearchPlaceholder')}
          className="h-auto flex-1 min-w-0 border-0 group-data-[focus=true]:border-0 bg-transparent p-0 shadow-none data-[focused]:ring-0 focus:ring-0"
          inputClassName="text-sm text-foreground placeholder:text-muted-foreground truncate"
          dir={isRTL ? 'rtl' : 'ltr'}
        />
        {!query && (
          <kbd aria-hidden="true" className="hidden md:inline-flex shrink-0 items-center rounded-md border border-border bg-muted px-1.5 py-0.5 font-numeric text-[11px] font-semibold text-muted-foreground" dir="ltr">Ctrl K</kbd>
        )}
        {query && (
          <Button type="button" variant="ghost" size="icon" aria-label={t('clearSearch')} onClick={() => { updateQuery(''); inputRef.current?.focus(); }} className="h-11 w-11 md:h-7 md:w-7 text-muted-foreground hover:text-foreground flex-shrink-0">
            <X size={12} />
          </Button>
        )}
        {loading && (
          <>
            <Loader2 size={12} className="animate-spin text-muted-foreground flex-shrink-0" aria-hidden />
            <span className="sr-only" role="status">{t('searching')}</span>
          </>
        )}
      </div>

      {open && (query.trim().length >= 2) && (
        <div className={cn(
          'absolute top-full mt-1 z-50 w-full min-w-72 rounded-xl border border-border bg-card shadow-float overflow-hidden',
          // Inline-end: the left edge in RTL, the right edge in LTR (same as before, logically).
          'end-0'
        )}>
          {searchFailed && (
            <div className="p-3 text-center">
              <p role="alert" className="text-sm text-destructive">{t('globalSearchFailed')}</p>
              <Button type="button" variant="outline" onClick={() => { void search(query); }} className="mt-2 min-h-11 md:min-h-9">
                {t('retry')}
              </Button>
            </div>
          )}
          {results.length === 0 && !loading && !searchFailed && (
            <div className="py-6 text-center text-sm text-muted-foreground">
              <p className="font-medium text-foreground">{t('noResults')}</p>
              <p className="mt-1 text-xs">{t('searchNoResultsHint')}</p>
            </div>
          )}
          {results.length > 0 && (
            <ul className="py-1">
              {results.map(r => (
                <li key={r.id}>
                  <Link
                    to={r.href}
                    onClick={handleSelect}
                    className="w-full min-h-11 md:min-h-0 text-start px-3 py-2 text-sm flex items-center gap-2 hover:bg-muted/70 rounded-none h-auto justify-start"
                  >
                    <span className="shrink-0">{typeIcon(r.type)}</span>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-foreground truncate">{r.label}</p>
                      {r.sub && <p className="text-xs text-muted-foreground truncate">{r.sub}</p>}
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
