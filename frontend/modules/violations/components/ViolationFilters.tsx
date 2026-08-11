import { Input } from '@shared/components/ui/input';
import { Button } from '@shared/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { RotateCcw, Search } from 'lucide-react';
import { TableToolbar, TableToolbarGroup, TableToolbarPrimary, TableToolbarSummary } from '@shared/components/table/TableToolbar';
import { cn } from '@shared/lib/utils';

type ViolationStatusFilter = 'all' | 'pending' | 'approved' | 'rejected';

type ViolationFiltersProps = Readonly<{
  savedSearch: string;
  setSavedSearch: (v: string) => void;
  savedStatusFilter: ViolationStatusFilter;
  setSavedStatusFilter: (v: ViolationStatusFilter) => void;
  resultLabel: string;
  onReset: () => void;
  className?: string;
}>;

function isViolationStatusFilter(value: string): value is ViolationStatusFilter {
  return ['all', 'pending', 'approved', 'rejected'].includes(value);
}

export default function ViolationFilters({
  savedSearch,
  setSavedSearch,
  savedStatusFilter,
  setSavedStatusFilter,
  resultLabel,
  onReset,
  className,
}: Readonly<ViolationFiltersProps>) {
  const hasActiveFilters = Boolean(savedSearch.trim() || savedStatusFilter !== 'all');

  return (
    <TableToolbar
      ariaLabel="أدوات جدول المخالفات"
      className={cn('rounded-none border-x-0 border-t-0 shadow-none', className)}
    >
      <TableToolbarPrimary className="relative sm:max-w-md">
        <Search size={14} className="pointer-events-none absolute inset-inline-start-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          type="search"
          aria-label="البحث في المخالفات"
          value={savedSearch}
          onChange={(e) => setSavedSearch(e.target.value)}
          placeholder="بحث باسم الموظف أو تفاصيل المخالفة..."
          className="h-9 ps-8"
        />
      </TableToolbarPrimary>
      <TableToolbarGroup>
        <Select
          value={savedStatusFilter}
          onValueChange={(value) => {
            if (isViolationStatusFilter(value)) setSavedStatusFilter(value);
          }}
        >
          <SelectTrigger className="h-9 w-40">
            <SelectValue placeholder="كل الحالات" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">كل الحالات</SelectItem>
            <SelectItem value="pending">قيد المراجعة</SelectItem>
            <SelectItem value="approved">موافَق</SelectItem>
            <SelectItem value="rejected">مرفوض</SelectItem>
          </SelectContent>
        </Select>
        {hasActiveFilters ? (
          <Button type="button" variant="ghost" size="sm" className="h-9 gap-1.5" onClick={onReset}>
            <RotateCcw size={14} aria-hidden /> مسح الفلاتر
          </Button>
        ) : null}
      </TableToolbarGroup>
      <TableToolbarSummary>{resultLabel}</TableToolbarSummary>
    </TableToolbar>
  );
}
