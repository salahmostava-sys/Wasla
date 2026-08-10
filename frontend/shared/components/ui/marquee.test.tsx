import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { Marquee } from './marquee';

describe('Marquee Audit & Debugging Tests', () => {
  it('renders a region landmark with edge fade mask container', () => {
    render(
      <Marquee speed={20}>
        <span>Brand Logo 1</span>
        <span>Brand Logo 2</span>
      </Marquee>
    );

    const region = screen.getByRole('region', { name: 'Auto scrolling content marquee' });
    expect(region).toBeInTheDocument();
    expect(region).toHaveClass('[mask-image:linear-gradient(to_right,transparent,black_10%,black_90%,transparent)]');
  });

  it('duplicates children exactly repeat times (default 2x)', () => {
    render(
      <Marquee repeat={2}>
        <span data-testid="logo">Logo Item</span>
      </Marquee>
    );

    const items = screen.getAllByTestId('logo');
    expect(items).toHaveLength(2);
  });

  it('applies prefers-reduced-motion fallback classes stopping motion', () => {
    render(
      <Marquee speed={25} pauseOnHover={true}>
        <span>Brand</span>
      </Marquee>
    );

    const brandEl = screen.getAllByText('Brand')[0];
    const track = brandEl.parentElement;
    expect(track).toHaveClass('motion-reduce:animate-none');
    expect(track).toHaveClass('motion-reduce:transform-none');
    expect(track).toHaveClass('group-hover:[animation-play-state:paused]');
  });
});
