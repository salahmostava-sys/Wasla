import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { BentoGrid, BentoCard } from './bento-grid';

describe('BentoGrid Audit & Debugging Tests', () => {
  it('renders a grid container region with responsive track skeleton', () => {
    render(
      <BentoGrid cols={4}>
        <BentoCard title="Tile 1" />
      </BentoGrid>
    );

    const region = screen.getByRole('region', { name: 'Feature bento grid' });
    expect(region).toBeInTheDocument();
    expect(region).toHaveClass('grid');
  });

  it('applies grid-column span 2 and grid-row span 2 to 2x2 spanning tiles', () => {
    render(
      <BentoGrid cols={4}>
        <BentoCard colSpan={2} rowSpan={2} title="Hero Feature" description="Main 2x2 bento tile" />
      </BentoGrid>
    );

    const titleEl = screen.getByText('Hero Feature');
    const cardEl = titleEl.closest('[data-col-span]');

    expect(cardEl).toHaveAttribute('data-col-span', '2');
    expect(cardEl).toHaveAttribute('data-row-span', '2');
    expect(cardEl).toHaveClass('md:col-span-2');
    expect(cardEl).toHaveClass('md:row-span-2');
  });

  it('renders badge, graphic, title, description, and footer slots correctly', () => {
    render(
      <BentoGrid cols={3}>
        <BentoCard
          badge="NEW"
          title="Smart Dispatch"
          description="Automated rider order assignment algorithm"
          graphic={<div data-testid="chart-graphic">Chart</div>}
          footer={<button>Learn More</button>}
        />
      </BentoGrid>
    );

    expect(screen.getByText('NEW')).toBeInTheDocument();
    expect(screen.getByText('Smart Dispatch')).toBeInTheDocument();
    expect(screen.getByText('Automated rider order assignment algorithm')).toBeInTheDocument();
    expect(screen.getByTestId('chart-graphic')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Learn More' })).toBeInTheDocument();
  });
});
