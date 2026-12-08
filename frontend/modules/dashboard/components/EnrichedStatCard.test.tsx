import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { EnrichedStatCard } from './EnrichedStatCard';
import { Activity } from 'lucide-react';

describe('EnrichedStatCard', () => {
  it('renders label and primary value correctly', () => {
    render(
      <EnrichedStatCard
        label="إجمالي الطلبات"
        value="1,250"
        icon={Activity}
      />
    );

    expect(screen.getByText('إجمالي الطلبات')).toBeInTheDocument();
    expect(screen.getByText('1,250')).toBeInTheDocument();
  });

  it('renders comparison delta when provided', () => {
    render(
      <EnrichedStatCard
        label="معدل الإنجاز"
        value="95%"
        delta={{
          currentValue: 95,
          previousValue: 90,
          delta: 5,
          deltaPct: 5.5,
          direction: '↑',
          formattedDelta: '+5%',
        }}
        icon={Activity}
      />
    );

    expect(screen.getByText('+5%')).toBeInTheDocument();
  });

  it('renders secondary sub node when provided', () => {
    render(
      <EnrichedStatCard
        label="ساعات العمل"
        value="48 ساعة"
        sub={<span data-testid="sub-node">مستهدف أسبوعي</span>}
        icon={Activity}
      />
    );

    expect(screen.getByTestId('sub-node')).toBeInTheDocument();
    expect(screen.getByText('مستهدف أسبوعي')).toBeInTheDocument();
  });

  it('applies tier specific styles when tier prop is passed', () => {
    const { container } = render(
      <EnrichedStatCard
        label="التقييم"
        value="ممتاز"
        tier="excellent"
        icon={Activity}
      />
    );

    // The accent is the semantic token tone, not a hard-coded hex border.
    const card = container.firstChild as HTMLElement;
    expect(card).toHaveAttribute('data-summary-tone', 'success');
    expect(card.getAttribute('style') ?? '').not.toContain('#10b981');
  });

  it('reads as a summary tile: no icon, label above a big figure', () => {
    const { container } = render(<EnrichedStatCard label="الطلبات" value="320" icon={Activity} />);
    const card = container.firstChild as HTMLElement;
    expect(card.querySelector('svg')).toBeNull();
    expect(screen.getByText('320')).toHaveClass('kpi-value', 'sm:text-[2.375rem]');
    expect(screen.getByText('الطلبات')).toHaveClass('text-[13px]');
  });
});
