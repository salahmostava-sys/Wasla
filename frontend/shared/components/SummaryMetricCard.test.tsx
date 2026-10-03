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
    expect(screen.getByText('142')).toHaveClass('font-mono', 'text-foreground');
    expect(screen.getByText('من إجمالي الأسطول')).toBeInTheDocument();
  });
});
