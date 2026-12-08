/**
 * EnrichedStatCard — Stat card that displays a value WITH its comparison delta.
 */

import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import {
  type ComparisonResult,
  type PerformanceTier,
  tierTone,
} from '@modules/dashboard/lib/performanceEngine';

interface EnrichedStatCardProps {
  label: string;
  value: string;
  delta?: ComparisonResult | null;
  // `sub` accepts a node, not just a string, so callers can inline a Lucide
  // status marker next to the text instead of splicing an emoji into it
  // (DESIGN.md §8 bans emoji). Keep it inline-level — it renders inside a <p>.
  sub?: ReactNode;
  icon?: LucideIcon;
  tier?: PerformanceTier | null;
}

export function EnrichedStatCard({
  label,
  value,
  delta,
  sub,
  tier,
}: Readonly<EnrichedStatCardProps>) {
  let deltaClass = 'text-muted-foreground';
  if (delta?.direction === '↑') deltaClass = 'text-success';
  else if (delta?.direction === '↓') deltaClass = 'text-destructive';

  // A summary tile (DESIGN.md §4): tinted by its tier's tone — untiered metrics take
  // primary — read as label, figure (+ delta), caption. No icon: `icon` is accepted
  // for existing callers and ignored.
  return (
    <div
      className="summary-tone-card ds-section flex min-w-0 flex-col gap-1.5 px-5 py-[18px]"
      data-summary-tone={tier ? tierTone(tier) : 'primary'}
    >
      <p className="min-w-0 break-words text-[13px] font-medium leading-5 text-muted-foreground">{label}</p>
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <p className="kpi-value text-[2rem] leading-none text-foreground sm:text-[2.375rem]">{value}</p>
        {delta && (
          <span className={`text-xs font-semibold ${deltaClass} whitespace-nowrap`} dir="ltr">
            {delta.formattedDelta}
          </span>
        )}
      </div>
      {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
    </div>
  );
}
