import { Button } from '@shared/components/ui/button';
import { cn } from '@shared/lib/utils';

export type FilterChipItem = Readonly<{ value: string; label: string; count: number }>;

type FilterChipsProps = Readonly<{
  items: readonly FilterChipItem[];
  value: string;
  onChange: (value: string) => void;
  /** Names the group for assistive tech, e.g. "Rider status". */
  label: string;
  className?: string;
}>;

/**
 * A row of toggle chips that filter a list, each showing how many rows it keeps
 * (DESIGN.md §4). The selected chip is the pale-primary fill with primary ink; the rest
 * sit on the soft fill in secondary ink. One chip is always selected.
 */
export function FilterChips({ items, value, onChange, label, className }: FilterChipsProps) {
  return (
    <div role="group" aria-label={label} className={cn('flex flex-wrap items-center gap-2', className)}>
      {items.map((item) => {
        const selected = item.value === value;
        return (
          <Button
            key={item.value}
            variant="ghost"
            aria-pressed={selected}
            onClick={() => onChange(item.value)}
            className={cn(
              'h-9 gap-2 rounded-md px-4 text-sm',
              selected
                ? 'bg-accent font-bold text-accent-foreground hover:bg-accent'
                : 'bg-muted font-medium text-muted-foreground hover:bg-[var(--ds-surface-high)] hover:text-foreground',
            )}
          >
            <span>{item.label}</span>
            <span className="font-numeric tabular-nums">{item.count}</span>
          </Button>
        );
      })}
    </div>
  );
}
