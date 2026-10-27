/**
 * PerformanceScoreBadge — Colored badge displaying a rider's performance score (0-100).
 */

import { useTranslation } from 'react-i18next';
import {
  classifyPerformance,
  tierColorClass,
  tierBgClass,
  type PerformanceTier,
} from '@modules/dashboard/lib/performanceEngine';

/** i18n keys for the tier names (the engine's `tierLabel` is Arabic-only). */
const TIER_LABEL_KEYS: Record<PerformanceTier, string> = {
  excellent: 'dashTierExcellent',
  good: 'dashTierGood',
  average: 'dashTierAverage',
  weak: 'dashTierWeak',
};

interface PerformanceScoreBadgeProps {
  score: number;
  size?: 'sm' | 'md' | 'lg';
  showLabel?: boolean;
}

export function PerformanceScoreBadge({
  score,
  size = 'md',
  showLabel = true,
}: Readonly<PerformanceScoreBadgeProps>) {
  const { t } = useTranslation();
  const tier = classifyPerformance(score);
  const color = tierColorClass(tier);
  const bg = tierBgClass(tier);
  const label = t(TIER_LABEL_KEYS[tier]);

  const sizeClasses = {
    sm: 'w-8 h-8 text-xs',
    md: 'w-10 h-10 text-sm',
    lg: 'w-14 h-14 text-lg',
  };

  const labelSize = {
    sm: 'text-xs',
    md: 'text-xs',
    lg: 'text-sm',
  };

  return (
    <div className="flex items-center gap-2">
      <div
        className={`${sizeClasses[size]} ${bg} ${color} rounded-xl flex items-center justify-center font-semibold`}
      >
        {score}
      </div>
      {showLabel && (
        <span className={`${labelSize[size]} font-bold ${color}`}>{label}</span>
      )}
    </div>
  );
}

/**
 * Inline score ring for table cells — minimal footprint.
 */
export function ScoreRing({ score }: Readonly<{ score: number }>) {
  const tier = classifyPerformance(score);
  const color = tierColorClass(tier);
  const bg = tierBgClass(tier);

  return (
    <span
      className={`inline-flex items-center justify-center w-8 h-8 rounded-lg text-xs font-semibold ${bg} ${color}`}
    >
      {score}
    </span>
  );
}
