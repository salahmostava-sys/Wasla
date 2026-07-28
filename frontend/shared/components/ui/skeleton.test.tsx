import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Skeleton } from './skeleton';

describe('Skeleton component', () => {
  it('renders skeleton placeholder with pulse animation class', () => {
    const { container } = render(<Skeleton className="h-10 w-full" />);
    const div = container.querySelector('div');
    expect(div).toHaveClass('animate-pulse');
    expect(div).toHaveClass('bg-muted');
    expect(div).toHaveClass('h-10');
  });
});
