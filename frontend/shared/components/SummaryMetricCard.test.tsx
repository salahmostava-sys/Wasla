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

  it('is a tinted tile with no icon: label, then a big figure, then the caption', () => {
    const { container } = render(
      <SummaryMetricCard icon={CircleCheck} label="label" value={3} tone="warning" description="caption" />,
    );
    const tile = container.firstElementChild as HTMLElement;
    expect(tile).toHaveAttribute('data-summary-tone', 'warning');
    expect(tile.querySelector('svg')).toBeNull();
    const texts = [...tile.querySelectorAll('p')].map((node) => node.textContent);
    expect(texts).toEqual(['label', '3', 'caption']);
    expect(screen.getByText('3')).toHaveClass('kpi-value', 'sm:text-[2.375rem]');
    expect(screen.getByText('label')).toHaveClass('text-[13px]', 'text-muted-foreground');
    expect(screen.getByText('caption')).toHaveClass('text-xs');
  });

  it('needs no icon from new callers', () => {
    render(<SummaryMetricCard label="بدون أيقونة" value={7} />);
    expect(screen.getByText('7')).toBeInTheDocument();
  });
});
