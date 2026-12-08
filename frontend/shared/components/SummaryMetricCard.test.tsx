import { render, screen } from '@testing-library/react';
import { CircleCheck } from 'lucide-react';
import { describe, expect, it } from 'vitest';
import { SummaryMetricCard } from './SummaryMetricCard';

describe('SummaryMetricCard', () => {
  it('presents a labelled, aligned metric with optional context', () => {
    render(
      <SummaryMetricCard
        icon={CircleCheck}
        label="المركبات النشطة"
        value={142}
        description="من إجمالي الأسطول"
        tone="success"
      />,
    );

    expect(screen.getByText('المركبات النشطة')).toBeInTheDocument();
    expect(screen.getByText('142')).toHaveClass('kpi-value', 'text-foreground');
    expect(screen.getByText('من إجمالي الأسطول')).toBeInTheDocument();
  });

  it('sits its tone icon on a light chip over the tinted tile', () => {
    const { container } = render(
      <SummaryMetricCard icon={CircleCheck} label="label" value={3} tone="warning" />,
    );
    expect(container.firstElementChild).toHaveAttribute('data-summary-tone', 'warning');
    expect(container.querySelector('span[aria-hidden="true"]')).toHaveClass('bg-card/70', 'text-warning');
    expect(screen.getByText('3')).toHaveClass('text-2xl');
  });
});
