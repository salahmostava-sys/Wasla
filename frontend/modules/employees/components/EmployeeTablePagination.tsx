import type React from 'react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { SimplePagination } from '@shared/components/ui/pagination';
import { useTranslation } from 'react-i18next';

type Props = Readonly<{
  page: number;
  setPage: React.Dispatch<React.SetStateAction<number>>;
  pageSize: number;
  setPageSize: React.Dispatch<React.SetStateAction<number>>;
  totalPages: number;
  filteredCount: number;
}>;

export function EmployeeTablePagination({ page, setPage, pageSize, setPageSize, totalPages: _totalPages, filteredCount }: Readonly<Props>) {
  const { t } = useTranslation();
  if (filteredCount === 0) return null;

  const rangeStart = Math.min((page - 1) * pageSize + 1, filteredCount);
  const rangeEnd = Math.min(page * pageSize, filteredCount);

  return (
    <div className="flex items-center justify-between gap-4 px-4 py-3 border-t border-border/30 flex-wrap">
      <div className="flex items-center gap-2">
        <span className="text-xs text-muted-foreground">{t('showRows')}</span>
        <Select
          value={String(pageSize)}
          onValueChange={(v) => { setPageSize(Number(v)); setPage(1); }}
        >
          <SelectTrigger aria-label={t('rowsPerPage')} className="h-8 w-20 text-xs"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="25">25</SelectItem>
            <SelectItem value="50">50</SelectItem>
            <SelectItem value="100">100</SelectItem>
          </SelectContent>
        </Select>
        <span className="text-xs text-muted-foreground">{t('perPage')}</span>
      </div>

      <div className="flex items-center gap-4">
        <span className="text-xs text-muted-foreground">
          {t('paginationRange', { from: rangeStart, to: rangeEnd, total: filteredCount })}
        </span>
        <SimplePagination
          totalItems={filteredCount}
          pageSize={pageSize}
          currentPage={page}
          onPageChange={(newPage) => setPage(newPage)}
        />
      </div>
    </div>
  );
}
