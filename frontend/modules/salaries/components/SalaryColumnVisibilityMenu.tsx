import { Columns, Eye, RotateCcw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@shared/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@shared/components/ui/dropdown-menu';
import type { SalaryTableColumnDefinition } from '../lib/salaryTableColumns';

type SalaryColumnVisibilityMenuProps = {
  columns: SalaryTableColumnDefinition[];
  visibleColumnIds: ReadonlySet<string>;
  isRTL: boolean;
  onVisibilityChange: (columnId: string, visible: boolean) => void;
  onShowAll: () => void;
  onReset: () => void;
};

export function SalaryColumnVisibilityMenu({
  columns,
  visibleColumnIds,
  isRTL,
  onVisibilityChange,
  onShowAll,
  onReset,
}: Readonly<SalaryColumnVisibilityMenuProps>) {
  const { t } = useTranslation();

  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" className="h-9 gap-1.5 text-xs font-semibold">
          <Columns size={14} aria-hidden /> {t('columns')}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-[min(22rem,calc(100vw-2rem))]"
        menuClassName="max-h-[min(70vh,24rem)] overflow-y-auto"
      >
        <DropdownMenuLabel>{t('showHideColumns')}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {columns.map((column) => {
          const visible = column.mandatory || visibleColumnIds.has(column.id);
          const label = isRTL ? column.label : column.labelEn;
          return (
            <DropdownMenuCheckboxItem
              key={column.id}
              checked={visible}
              disabled={column.mandatory}
              textValue={label}
              onCheckedChange={(checked) => onVisibilityChange(column.id, checked)}
              className="min-w-0"
            >
              <span className="flex min-w-0 flex-1 items-center justify-between gap-3" dir={isRTL ? 'rtl' : 'ltr'}>
                <span className="truncate">{label}</span>
                <span className="shrink-0 text-[10px] text-muted-foreground">
                  {column.mandatory
                    ? t('columnAlwaysVisible')
                    : visible ? t('columnVisible') : t('columnHidden')}
                </span>
              </span>
            </DropdownMenuCheckboxItem>
          );
        })}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={onShowAll} className="cursor-pointer" textValue={t('showAllColumns')}>
          <Eye size={14} aria-hidden /> {t('showAllColumns')}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={onReset} className="cursor-pointer" textValue={t('resetColumns')}>
          <RotateCcw size={14} aria-hidden /> {t('resetColumns')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
