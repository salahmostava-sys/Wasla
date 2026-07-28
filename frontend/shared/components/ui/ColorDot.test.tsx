import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ColorDot } from './ColorDot';

describe('ColorDot component', () => {
  it('renders dot with aria-hidden', () => {
    const { container } = render(<ColorDot color="#00ff00" />);
    const span = container.querySelector('span');
    expect(span).toBeDefined();
    expect(span).toHaveAttribute('aria-hidden', 'true');
  });

  it('uses default muted background when color is missing', () => {
    const { container } = render(<ColorDot />);
    const span = container.querySelector('span');
    expect(span).toHaveClass('bg-muted');
  });
});
