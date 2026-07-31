import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Skeleton } from './skeleton';

const base = (container: HTMLElement) => container.querySelector('div');

describe('Skeleton component', () => {
  it('renders an unloaded HeroUI placeholder carrying the app surface', () => {
    const { container } = render(<Skeleton className="h-10 w-full" />);

    // HeroUI drives the shimmer off the absence of `data-loaded`; it replaced the
    // `animate-pulse` class the previous implementation used.
    expect(base(container)).not.toHaveAttribute('data-loaded');
    expect(base(container)).toHaveClass('before:animate-[shimmer_2s_infinite]');
    expect(base(container)).toHaveClass('bg-muted');
    expect(base(container)).toHaveClass('h-10');
  });

  it('lets a caller override the surface without HeroUI showing through', () => {
    // The `after:` layer sits behind the base background, so it has to be off for
    // a translucent caller colour to look translucent. Several call sites pass one.
    const { container } = render(<Skeleton className="bg-muted/40" />);

    expect(base(container)).toHaveClass('bg-muted/40');
    expect(base(container)).toHaveClass('after:bg-transparent');
    expect(base(container)).not.toHaveClass('bg-muted');
  });

  it('keeps HeroUI from reclaiming the surface in dark mode', () => {
    // Regression guard: HeroUI ships `dark:bg-content2` / `dark:after:bg-content2`,
    // and tailwind-merge will not drop those for an unprefixed override — so
    // without explicit dark twins the placeholder changes colour with the theme.
    const { container } = render(<Skeleton />);

    expect(base(container)).not.toHaveClass('dark:bg-content2');
    expect(base(container)).not.toHaveClass('dark:after:bg-content2');
  });
});
