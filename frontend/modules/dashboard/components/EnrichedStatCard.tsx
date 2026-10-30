/**
 * EnrichedStatCard — Stat card that displays a value WITH its comparison delta.
 */

import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import {
  type ComparisonResult,
  type PerformanceTier,
  tierColorClass,
  tierBgClass,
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
  icon: LucideIcon;
  tier?: PerformanceTier | null;
}

export function EnrichedStatCard({
  label,
  value,
  delta,
  sub,
  icon: Icon,
  tier,
}: Readonly<EnrichedStatCardProps>) {
  // Untiered cards previously fell back to a grey chip, so any metric without a
  // performance tier (e.g. daily run rate) rendered colourless next to tiered
  // ones. The brand tint keeps the row visually consistent without implying a
  // performance judgement the metric does not carry — grading stays the job of
  // `tier`, which maps to one semantic token per grade (success / primary /
  // warning / destructive), so two cards with the same grade share one colour.
  const iconBg = tier ? tierBgClass(tier) : 'bg-primary/10';
  const iconColor = tier ? tierColorClass(tier) : 'text-primary';

  let deltaClass = 'text-muted-foreground';
  if (delta?.direction === '↑') deltaClass = 'text-success';
  else if (delta?.direction === '↓') deltaClass = 'text-destructive';

  return (
    <div
      className="summary-tone-card flex min-w-0 flex-col rounded-xl border bg-card p-4"
      // Tone lives in the icon chip; the card itself stays white (components.css).
      data-summary-tone={tier ? tierTone(tier) : 'primary'}
    >
      <div className="flex items-center gap-2.5">
        <span className={`grid size-8 shrink-0 place-items-center rounded-lg ${iconBg} ${iconColor}`} aria-hidden>
          <Icon size={16} />
        </span>
        <p className="min-w-0 flex-1 break-words text-sm font-medium leading-6 text-muted-foreground">{label}</p>
      </div>
      <div className="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <p className="kpi-value text-xl text-foreground">{value}</p>
        {delta && (
          <span className={`text-xs font-semibold ${deltaClass} whitespace-nowrap`} dir="ltr">
            {delta.formattedDelta}
          </span>
        )}
      </div>
      {sub && <p className="mt-1 text-xs text-muted-foreground">{sub}</p>}
    </div>
  );
}
