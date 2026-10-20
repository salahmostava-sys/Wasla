import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, type LucideIcon } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { useTl } from '@app/i18n/literals';

export const DEFAULT_ACTIVITY_LOG_PAGE_SIZE = 25;
const PAGE_SIZE_OPTIONS = [25, 50, 100] as const;

export const isActivityLogPageSize = (pageSize: unknown): pageSize is number =>
  typeof pageSize === 'number' && PAGE_SIZE_OPTIONS.includes(pageSize as (typeof PAGE_SIZE_OPTIONS)[number]);

interface PageButtonProps {
  label: string;
  disabled: boolean;
  icon: LucideIcon;
  onClick: () => void;
}

function PageButton({ label, disabled, icon: Icon, onClick }: Readonly<PageButtonProps>) {
  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      className="h-11 w-11"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
    >
      <Icon size={15} />
    </Button>
  );
}

interface PageNumberInputProps {
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
}

function PageNumberInput({ page, totalPages, onPageChange }: Readonly<PageNumberInputProps>) {
  const tl = useTl();
  const [pageInput, setPageInput] = useState(String(page + 1));

  useEffect(() => setPageInput(String(page + 1)), [page]);

  const commitPageInput = () => {
    const requestedPage = Number.parseInt(pageInput, 10);
    if (!Number.isFinite(requestedPage)) {
      setPageInput(String(page + 1));
      return;
    }
    const nextPage = Math.min(totalPages, Math.max(1, requestedPage)) - 1;
    setPageInput(String(nextPage + 1));
    onPageChange(nextPage);
  };

  return (
    <label className="flex items-center gap-1.5 px-1 text-xs whitespace-nowrap text-muted-foreground">
      <span>{tl('صفحة')}</span>
      <Input
        type="number"
        inputMode="numeric"
        min={1}
        max={totalPages}
        value={pageInput}
        onChange={(event) => setPageInput(event.target.value)}
        onBlur={commitPageInput}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            commitPageInput();
          }
        }}
        className="h-11 w-16 px-2 text-center font-mono"
        aria-label={tl('رقم الصفحة')}
      />
      <span>{tl('من {{value}}', { value: totalPages.toLocaleString('en-US') })}</span>
    </label>
  );
}

interface ActivityLogPaginationProps {
  page: number;
  pageSize: number;
  totalCount: number;
  isRTL: boolean;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
}

export function ActivityLogPagination({
  page,
  pageSize,
  totalCount,
  isRTL,
  onPageChange,
  onPageSizeChange,
}: Readonly<ActivityLogPaginationProps>) {
  const tl = useTl();
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const start = totalCount === 0 ? 0 : page * pageSize + 1;
  const end = Math.min((page + 1) * pageSize, totalCount);
  const directionIcons = isRTL
    ? { first: ChevronsRight, previous: ChevronRight, next: ChevronLeft, last: ChevronsLeft }
    : { first: ChevronsLeft, previous: ChevronLeft, next: ChevronRight, last: ChevronsRight };

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-y border-border bg-muted/60">
      <p className="text-xs text-muted-foreground" aria-live="polite">
        {tl('عرض')}{' '}<span className="font-semibold text-foreground">{start.toLocaleString('en-US')}–{end.toLocaleString('en-US')}</span>
        {tl('{{value}}من', { value: ' ' })}{' '}<span className="font-semibold text-foreground">{totalCount.toLocaleString('en-US')}</span>{' '}{tl('سجل')}
      </p>

      <div className="flex w-full flex-wrap items-center justify-center gap-2 sm:w-auto sm:justify-start">
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          <span>{tl('عدد الصفوف')}</span>
          <Select value={String(pageSize)} onValueChange={(selectedSize) => onPageSizeChange(Number(selectedSize))}>
            <SelectTrigger className="h-11 w-[76px]" aria-label={tl('عدد السجلات في الصفحة')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PAGE_SIZE_OPTIONS.map((size) => (
                <SelectItem key={size} value={String(size)}>{size}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>

        <div className="flex flex-nowrap items-center justify-center gap-1" aria-label={tl('التنقل بين صفحات سجل النشاطات')}>
          <span className="hidden sm:contents"><PageButton label={tl('الصفحة الأولى')} icon={directionIcons.first} disabled={page === 0} onClick={() => onPageChange(0)} /></span>
          <PageButton label={tl('الصفحة السابقة')} icon={directionIcons.previous} disabled={page === 0} onClick={() => onPageChange(Math.max(0, page - 1))} />
          <PageNumberInput page={page} totalPages={totalPages} onPageChange={onPageChange} />
          <PageButton label={tl('الصفحة التالية')} icon={directionIcons.next} disabled={page >= totalPages - 1} onClick={() => onPageChange(Math.min(totalPages - 1, page + 1))} />
          <span className="hidden sm:contents"><PageButton label={tl('الصفحة الأخيرة')} icon={directionIcons.last} disabled={page >= totalPages - 1} onClick={() => onPageChange(totalPages - 1)} /></span>
        </div>
      </div>
    </div>
  );
}
