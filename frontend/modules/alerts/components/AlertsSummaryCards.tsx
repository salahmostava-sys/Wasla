import { useTranslation } from 'react-i18next';
import { Button } from '@shared/components/ui/button';
import { cn } from '@shared/lib/utils';
import { formatAlertCost, type AlertAttentionFilter, type AlertStats, type ResidencyCostCardViewModel } from '../lib/alertsViewModel';

/**
 * بطاقات ملخص التنبيهات: أزرار تبديل تضبط الفلاتر، كلها بلاطات ملخص ملوّنة بنبرتها
 * (`.summary-tone-card`)؛ البطاقة المختارة تأخذ حلقة داخلية بلون نبرتها عبر `aria-pressed`.
 */
type SummaryCardProps = Readonly<{
  title: string;
  value: string;
  hint: string;
  /**
   * Semantic tone of the tile (`.summary-tone-card` in components.css): one token per
   * meaning — overdue = destructive, due soon = warning, unassigned = info, neutral
   * counts = primary (DESIGN.md §2/§8).
   */
  tone: 'primary' | 'destructive' | 'warning' | 'info';
  selected: boolean;
  onClick: () => void;
  className?: string;
  valueSize?: "text-xl" | "text-2xl";
}>;

function SummaryCard({ title, value, hint, tone, selected, onClick, className = '', valueSize = 'text-2xl' }: SummaryCardProps) {
  return (
    <Button
      variant="ghost"
      type="button"
      data-summary-tone={tone}
      className={cn(
        'summary-tone-card h-auto min-w-0 w-full cursor-pointer flex-col items-stretch justify-start gap-1.5 whitespace-normal px-5 py-[18px] text-start',
        className,
      )}
      onClick={onClick}
      aria-pressed={selected}
    >
      <span className="min-w-0 text-[13px] font-medium leading-5 text-muted-foreground">{title}</span>
      <p className={`kpi-value break-words leading-none text-foreground ${valueSize}`}>{value}</p>
      <p className="text-xs font-medium leading-relaxed text-muted-foreground">{hint}</p>
    </Button>
  );
}

const count = (value: number) => value.toLocaleString('en-US');

type AttentionCardConfig = {
  filter: Exclude<AlertAttentionFilter, 'all'> | 'all';
  titleKey: string;
  hintKey: string;
  tone: SummaryCardProps['tone'];
};

const ATTENTION_CARDS: readonly AttentionCardConfig[] = [
  { filter: 'all', titleKey: 'alertsCardActive', hintKey: 'alertsCardActiveHint', tone: 'primary' },
  { filter: 'overdue', titleKey: 'alertAttentionOverdue', hintKey: 'alertsCardOverdueHint', tone: 'destructive' },
  { filter: 'due_7_days', titleKey: 'alertAttentionDue7Days', hintKey: 'alertsCardDue7Hint', tone: 'warning' },
  { filter: 'unassigned', titleKey: 'alertAttentionUnassigned', hintKey: 'alertsCardUnassignedHint', tone: 'info' },
];

const attentionValue = (filter: AttentionCardConfig['filter'], stats: AlertStats): number => {
  if (filter === 'overdue') return stats.overdueCount;
  if (filter === 'due_7_days') return stats.dueWithinWeekCount;
  if (filter === 'unassigned') return stats.unassignedCount;
  return stats.activeCount;
};

export function AlertsSummaryCards({
  stats,
  residencyCostCard,
  attentionFilter,
  onAttentionFilterChange,
  typeFilter,
  onTypeFilterToggle,
  hasActiveFilters,
}: Readonly<{
  stats: AlertStats;
  residencyCostCard: ResidencyCostCardViewModel;
  attentionFilter: AlertAttentionFilter;
  onAttentionFilterChange: (next: AlertAttentionFilter) => void;
  typeFilter: string;
  onTypeFilterToggle: (next: ResidencyCostCardViewModel['filterType']) => void;
  hasActiveFilters: boolean;
}>) {
  const { t } = useTranslation();
  const costCardSelected = typeFilter === residencyCostCard.filterType;

  return (
    <section className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5" aria-label={t('alertsSummaryLabel')}>
      {ATTENTION_CARDS.map((card) => (
        <SummaryCard
          key={card.filter}
          title={t(card.titleKey)}
          value={count(attentionValue(card.filter, stats))}
          // البطاقات تعكس بقية الفلاتر (البحث، الفترة، السجل)، والوصف يقول ذلك بدل
          // «كل الاستحقاقات المفتوحة» الذي كان يتغيّر أثناء الكتابة في البحث.
          hint={card.filter === 'all' && hasActiveFilters ? t('alertsCardWithinFilters') : t(card.hintKey)}
          tone={card.tone}
          selected={attentionFilter === card.filter}
          onClick={() => onAttentionFilterChange(
            card.filter !== 'all' && attentionFilter === card.filter ? 'all' : card.filter,
          )}
        />
      ))}

      <SummaryCard
        title={t(residencyCostCard.titleKey)}
        valueSize="text-xl"
        value={formatAlertCost(residencyCostCard.cost)}
        // عدد مُنسَّق كنص لا رقماً: i18next يُدخل الأرقام كما هي فيضيع فاصل الآلاف.
        hint={t('alertsCardCostHint', { count: count(residencyCostCard.missingCostCount) })}
        // A cost total is neither good nor bad news, so it takes the neutral primary tone.
        tone="primary"
        className="col-span-2 xl:col-span-1"
        selected={costCardSelected}
        onClick={() => onTypeFilterToggle(residencyCostCard.filterType)}
      />
    </section>
  );
}
