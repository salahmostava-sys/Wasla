import type { ReactNode } from 'react';
import { Bell, CalendarClock, CircleDollarSign, Clock, UserRoundX } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@shared/components/ui/button';
import { cn } from '@shared/lib/utils';
import { formatAlertCost, type AlertAttentionFilter, type AlertStats, type ResidencyCostCardViewModel } from '../lib/alertsViewModel';

/**
 * بطاقات ملخص التنبيهات: أزرار تبديل تضبط الفلاتر، كلها على هيكل واحد (`.high-end-kpi-card`)
 * بعد أن كانت بطاقة التكلفة تكتب هيكلها وألوانها يدوياً فتخرج عن بقية الصفحة.
 */
type SummaryCardProps = Readonly<{
  title: string;
  value: string;
  hint: string;
  icon: ReactNode;
  /**
   * Semantic tone of the card's accent bar (`.summary-tone-card` in components.css):
   * one token per meaning — overdue = destructive, due soon = warning, unassigned = info,
   * neutral counts = primary. Replaces per-card hex accents (DESIGN.md §2/§8).
   */
  tone: 'primary' | 'destructive' | 'warning' | 'info';
  valueClassName: string;
  iconClassName: string;
  selectedClassName: string;
  idleClassName: string;
  selected: boolean;
  onClick: () => void;
  className?: string;
}>;

function SummaryCard({
  title, value, hint, icon, tone, valueClassName, iconClassName,
  selectedClassName, idleClassName, selected, onClick, className = '',
}: SummaryCardProps) {
  return (
    <Button
      variant="ghost"
      type="button"
      data-summary-tone={tone}
      className={`summary-tone-card high-end-kpi-card before:hidden h-auto min-h-[112px] min-w-0 p-4 text-start w-full cursor-pointer flex flex-col items-stretch justify-between gap-3 whitespace-normal bg-card ${className} ${selected ? selectedClassName : idleClassName}`}
      onClick={onClick}
      aria-pressed={selected}
    >
      <div className="flex items-center justify-between gap-2 w-full">
        <span className="min-w-0 text-sm font-bold leading-relaxed text-foreground">{title}</span>
        <div className={`shrink-0 p-1.5 rounded-xl ${iconClassName}`}>{icon}</div>
      </div>
      <div>
        <p className={cn('text-2xl font-extrabold font-mono tabular-nums break-words leading-tight', valueClassName)}>{value}</p>
        <p className="mt-1 text-xs font-medium leading-relaxed text-muted-foreground">{hint}</p>
      </div>
    </Button>
  );
}

const count = (value: number) => value.toLocaleString('en-US');

type AttentionCardConfig = {
  filter: Exclude<AlertAttentionFilter, 'all'> | 'all';
  titleKey: string;
  hintKey: string;
  icon: ReactNode;
  tone: SummaryCardProps['tone'];
  valueClassName: string;
  iconClassName: string;
  selectedClassName: string;
  idleClassName: string;
};

const ATTENTION_CARDS: readonly AttentionCardConfig[] = [
  {
    filter: 'all',
    titleKey: 'alertsCardActive',
    hintKey: 'alertsCardActiveHint',
    icon: <Bell size={16} />,
    tone: 'primary',
    valueClassName: 'text-foreground',
    iconClassName: 'bg-primary/10 text-primary border border-primary/20',
    selectedClassName: 'border-primary ring-2 ring-primary/20 bg-card shadow-md',
    idleClassName: 'border-border/80 hover:border-primary/50 bg-card',
  },
  {
    filter: 'overdue',
    titleKey: 'alertAttentionOverdue',
    hintKey: 'alertsCardOverdueHint',
    icon: <CalendarClock size={16} />,
    tone: 'destructive',
    valueClassName: 'text-foreground',
    iconClassName: 'bg-destructive/10 text-destructive border border-destructive/20',
    selectedClassName: 'border-destructive ring-2 ring-destructive/20 bg-card shadow-md',
    idleClassName: 'border-border/80 hover:border-destructive/50 bg-card',
  },
  {
    filter: 'due_7_days',
    titleKey: 'alertAttentionDue7Days',
    hintKey: 'alertsCardDue7Hint',
    icon: <Clock size={16} />,
    tone: 'warning',
    valueClassName: 'text-foreground',
    iconClassName: 'bg-warning/10 text-warning border border-warning/20',
    selectedClassName: 'border-warning ring-2 ring-warning/20 bg-card shadow-md',
    idleClassName: 'border-border/80 hover:border-warning/50 bg-card',
  },
  {
    filter: 'unassigned',
    titleKey: 'alertAttentionUnassigned',
    hintKey: 'alertsCardUnassignedHint',
    icon: <UserRoundX size={16} />,
    tone: 'info',
    valueClassName: 'text-foreground',
    iconClassName: 'bg-info/10 text-info border border-info/20',
    selectedClassName: 'border-info ring-2 ring-info/20 bg-card shadow-md',
    idleClassName: 'border-border/80 hover:border-info/50 bg-card',
  },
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
    <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-5" aria-label={t('alertsSummaryLabel')}>
      {ATTENTION_CARDS.map((card) => (
        <SummaryCard
          key={card.filter}
          title={t(card.titleKey)}
          value={count(attentionValue(card.filter, stats))}
          // البطاقات تعكس بقية الفلاتر (البحث، الفترة، السجل)، والوصف يقول ذلك بدل
          // «كل الاستحقاقات المفتوحة» الذي كان يتغيّر أثناء الكتابة في البحث.
          hint={card.filter === 'all' && hasActiveFilters ? t('alertsCardWithinFilters') : t(card.hintKey)}
          icon={card.icon}
          tone={card.tone}
          valueClassName={card.valueClassName}
          iconClassName={card.iconClassName}
          selectedClassName={card.selectedClassName}
          idleClassName={card.idleClassName}
          selected={attentionFilter === card.filter}
          onClick={() => onAttentionFilterChange(
            card.filter !== 'all' && attentionFilter === card.filter ? 'all' : card.filter,
          )}
        />
      ))}

      <SummaryCard
        title={t(residencyCostCard.titleKey)}
        value={formatAlertCost(residencyCostCard.cost)}
        // عدد مُنسَّق كنص لا رقماً: i18next يُدخل الأرقام كما هي فيضيع فاصل الآلاف.
        hint={t('alertsCardCostHint', { count: count(residencyCostCard.missingCostCount) })}
        icon={<CircleDollarSign size={16} />}
        // A cost total is neither good nor bad news, so it takes the neutral primary tone.
        tone="primary"
        valueClassName="text-foreground text-xl"
        iconClassName="bg-primary/10 text-primary border border-primary/20"
        selectedClassName="border-primary ring-2 ring-primary/20 bg-card shadow-md"
        idleClassName="border-border/80 hover:border-primary/50 bg-card"
        className="sm:col-span-2 xl:col-span-1"
        selected={costCardSelected}
        onClick={() => onTypeFilterToggle(residencyCostCard.filterType)}
      />
    </section>
  );
}
