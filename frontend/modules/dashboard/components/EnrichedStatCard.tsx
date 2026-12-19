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
  footer?: ReactNode;
  icon?: LucideIcon;
  tier?: PerformanceTier | null;
}

function deltaToneClass(direction: ComparisonResult['direction']): string {
  if (direction === '↑') return 'text-success';
  if (direction === '↓') return 'text-destructive';
  return 'text-muted-foreground';
}

function StatDelta({ delta }: Readonly<{ delta?: ComparisonResult | null }>) {
  if (!delta) return null;
  return (
    <span className={`text-xs font-semibold ${deltaToneClass(delta.direction)} whitespace-nowrap`} dir="ltr">
      {delta.formattedDelta}
    </span>
  );
}

export function EnrichedStatCard({
  label,
  value,
  delta,
  sub,
  footer,
  tier,
}: Readonly<EnrichedStatCardProps>) {
  // A summary tile (DESIGN.md §4): tinted by its tier's tone — untiered metrics take
  // primary — read as label, figure (+ delta), caption. No icon: `icon` is accepted
  // for existing callers and ignored.
  return (
    <div
      className="summary-tone-card ds-section flex min-w-0 flex-col gap-2 px-5 py-4"
      data-summary-tone={tier ? tierTone(tier) : 'primary'}
    >
      <p className="min-w-0 break-words text-[13px] font-medium leading-5 text-muted-foreground">{label}</p>
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <p className="kpi-value min-w-0 text-xl sm:text-2xl leading-none text-foreground [overflow-wrap:anywhere]">{value}</p>
        <StatDelta delta={delta} />
      </div>
      {sub && <p className="text-xs leading-5 text-muted-foreground [overflow-wrap:anywhere]">{sub}</p>}
      {footer ? <div className="mt-auto pt-1">{footer}</div> : null}
    </div>
  );
}
