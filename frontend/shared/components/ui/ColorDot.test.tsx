import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ColorDot } from './ColorDot';

describe('ColorDot component', () => {
  it('renders decorative dot with custom --cdot variable when color is provided', () => {
    const { container } = render(<ColorDot color="#00ff00" />);
    const span = container.querySelector('span');
    expect(span).toBeInTheDocument();
    expect(span).toHaveAttribute('aria-hidden', 'true');
    expect(span?.style.getPropertyValue('--cdot')).toBe('#00ff00');
    expect(span).not.toHaveClass('bg-muted');
  });

  it('uses default muted background without --cdot when color is missing', () => {
    const { container } = render(<ColorDot />);
    const span = container.querySelector('span');
    expect(span).toBeInTheDocument();
    expect(span).toHaveClass('bg-muted');
    expect(span?.style.getPropertyValue('--cdot')).toBe('');
  });
});
