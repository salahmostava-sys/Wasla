/**
 * EnrichedStatCard — Stat card that displays a value WITH its comparison delta.
 */

import type { CSSProperties, ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import {
  type ComparisonResult,
  type PerformanceTier,
  tierColorClass,
  tierBgClass,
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

const tierBorderColor: Record<PerformanceTier, string> = {
  excellent: '#10b981',
  good: '#3b82f6',
  average: '#f59e0b',
  weak: '#ef4444',
};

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
  // `tier`, which still drives the emerald/blue/amber/rose ramp.
  const iconBg = tier ? tierBgClass(tier) : 'bg-primary/10';
  const iconColor = tier ? tierColorClass(tier) : 'text-primary';

  let deltaClass = 'text-muted-foreground';
  if (delta?.direction === '↑') deltaClass = 'text-emerald-600';
  else if (delta?.direction === '↓') deltaClass = 'text-rose-500';

  const borderAccent = tier ? tierBorderColor[tier] : undefined;

  return (
    <div
      className="summary-tone-card group relative overflow-hidden rounded-2xl bg-card p-3 shadow-card transition-all duration-300 hover:shadow-card-hover sm:p-4"
      data-summary-tone="brand"
      style={borderAccent ? { '--card-accent-color': borderAccent, borderBottom: `3px solid ${borderAccent}` } as CSSProperties : undefined}
    >
      {/* Subtle background shimmer on hover */}
      <div className="absolute inset-0 bg-gradient-to-br from-transparent via-primary/[0.02] to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none rounded-2xl" />

      <div className="flex items-start justify-between gap-2">
        <div
          className={`flex h-9 w-9 items-center justify-center rounded-xl sm:h-10 sm:w-10 ${iconBg} ${iconColor} transition-transform duration-200 group-hover:scale-110`}
        >
          <Icon size={18} />
        </div>
        {delta && (
          <span className={`text-[11px] font-bold ${deltaClass} whitespace-nowrap bg-muted/50 px-1.5 py-0.5 rounded-lg`}>
            {delta.formattedDelta}
          </span>
        )}
      </div>
      <div className="mt-2 sm:mt-3">
        <p className="text-xl font-black text-foreground leading-tight">{value}</p>
        <p className="text-xs font-semibold text-foreground mt-2">{label}</p>
        {sub && <p className="text-[11px] text-muted-foreground mt-1">{sub}</p>}
      </div>
    </div>
  );
}
