import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Skeleton } from '@shared/components/ui/skeleton';
import { TableScrollRegion } from '@shared/components/ui/table-scroll-region';
import { TableStatusPanel } from '@shared/components/ui/table-status-panel';
import { cn } from '@shared/lib/utils';

const SKELETON_ROW_KEYS = ['sk-row-1', 'sk-row-2', 'sk-row-3', 'sk-row-4', 'sk-row-5'] as const;

/**
 * Deliberately NOT a React Aria Table, and the reason is consistency rather than effort.
 *
 * This app renders tables as plain `<table className="data-table">` markup in 19 places
 * — the orders grid, the permissions matrix, the activity log, the salary sheets — all
 * sharing one stylesheet. `BaseTable` is a thin config-driven wrapper over that same
 * markup, used by the wallet page.
 *
 * Porting just this one to React Aria's Table would swap its markup for React Aria's slot
 * structure and its own surface, leaving one table in the app that looks unlike the
 * other nineteen. That is the "two versions of the UI" problem in miniature, arrived at
 * from the opposite direction. Plain HTML plus shared CSS is not a competing component
 * library, so there is nothing here to de-duplicate: the honest options are to convert
 * all twenty or none, and converting all twenty is a separate piece of work with its own
 * risk profile.
 *
 * See docs/UI_STANDARDS.md §3 for the list of primitives that are intentionally not
 * React Aria, and why.
 */

export interface TableColumn<T> {
  key: string | keyof T;
  title: string;
  render?: (item: T, index: number) => ReactNode;
  className?: string;
  numeric?: boolean;
}

export interface BaseTableProps<T> {
  ariaLabel: string;
  data: T[];
  columns: TableColumn<T>[];
  emptyMessage?: string;
  /** What the user can do about an empty table; falls back to a generic filter/month hint. */
  emptyDescription?: string;
  className?: string;
  isLoading?: boolean;
  errorMessage?: string;
  onRetry?: () => void;
  rowKey?: (item: T, index: number) => string;
}

function TableHeader<T>({ columns }: Readonly<Pick<BaseTableProps<T>, 'columns'>>) {
  return (
    <thead>
      <tr>
        {columns.map((column) => (
          <th
            key={String(column.key)}
            scope="col"
            className={cn(
              'whitespace-nowrap',
              column.numeric && 'data-table-numeric w-px',
              column.className,
            )}
          >
            {column.title}
          </th>
        ))}
      </tr>
    </thead>
  );
}

export function BaseTable<T>({
  ariaLabel,
  data,
  columns,
  emptyMessage,
  emptyDescription,
  className = '',
  isLoading = false,
  errorMessage,
  onRetry,
  rowKey,
}: Readonly<BaseTableProps<T>>) {
  const { t } = useTranslation();
  if (isLoading) {
    return (
      <TableScrollRegion ariaLabel={ariaLabel} className={cn('data-table-wrapper', className)}>
        <table className="data-table" aria-label={ariaLabel} aria-busy="true">
          <TableHeader columns={columns} />
          <tbody className="divide-y divide-border">
            {SKELETON_ROW_KEYS.map((key) => (
              <tr key={key} data-slot="skeleton-row">
                {columns.map((col) => (
                  <td
                    key={String(col.key)}
                    className={cn(col.numeric && 'data-table-numeric', col.className)}
                  >
                    <Skeleton className="h-4 w-full max-w-24 mx-auto rounded" />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </TableScrollRegion>
    );
  }

  if (errorMessage) {
    return <BaseTableError errorMessage={errorMessage} onRetry={onRetry} className={className} />;
  }

  if (!data || data.length === 0) {
    return (
      <TableStatusPanel
        status="empty"
        title={emptyMessage ?? t('noRecordsToDisplay')}
        description={emptyDescription ?? t('noRecordsHint')}
        className={cn('ds-section', className)}
      />
    );
  }

  return (
    <TableScrollRegion ariaLabel={ariaLabel} className={cn('data-table-wrapper', className)}>
      <table className="data-table" aria-label={ariaLabel} aria-busy="false">
        <TableHeader columns={columns} />
        <TableBody data={data} columns={columns} rowKey={rowKey} />
      </table>
    </TableScrollRegion>
  );
}

function TableBody<T>({
  data,
  columns,
  rowKey,
}: Readonly<Pick<BaseTableProps<T>, 'data' | 'columns' | 'rowKey'>>) {
  return (
    <tbody className="divide-y divide-border">
      {data.map((row, rowIndex) => (
        <tr
          key={
            rowKey
              ? rowKey(row, rowIndex)
              : String(
                  ((row as Record<string, unknown>).id as string | number | undefined) ?? rowIndex,
                )
          }
          className="hover:bg-muted/30 transition-colors"
        >
          {columns.map((col) => {
            const content = col.render
              ? col.render(row, rowIndex)
              : String((row as Record<keyof T, unknown>)[col.key as keyof T] ?? '');
            return (
              <td
                key={String(col.key)}
                className={cn(col.numeric && 'data-table-numeric', col.className)}
              >
                {col.numeric ? <span dir="ltr">{content}</span> : content}
              </td>
            );
          })}
        </tr>
      ))}
    </tbody>
  );
}

function BaseTableError({
  errorMessage,
  onRetry,
  className,
}: Readonly<{ errorMessage: string; onRetry: (() => void) | undefined; className: string }>) {
  const { t } = useTranslation();
  return (
    <TableStatusPanel
      status="error"
      title={t('dataLoadError')}
      description={errorMessage}
      actionLabel={onRetry ? t('retry') : undefined}
      onAction={onRetry}
      className={className}
    />
  );
}
