import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { Spinner, ProgressRing, ProgressBar, ProgressFill, progressScale } from './progress-indicators';

describe('Progress Indicators Audit Tests', () => {
  it('renders an indeterminate Spinner with role="progressbar" and NO aria-valuenow', () => {
    render(<Spinner label="Loading dataset..." />);
    const spinner = screen.getByRole('progressbar');

    expect(spinner).toBeInTheDocument();
    expect(spinner).not.toHaveAttribute('aria-valuenow');
    expect(screen.getByText('Loading dataset...')).toBeInTheDocument();
  });

  it('renders a determinate ProgressRing with role="progressbar" and aria-valuenow', () => {
    render(<ProgressRing value={72} showLabel={true} />);
    const ring = screen.getByRole('progressbar');

    expect(ring).toBeInTheDocument();
    expect(ring).toHaveAttribute('aria-valuenow', '72');
    expect(ring).toHaveAttribute('aria-valuemin', '0');
    expect(ring).toHaveAttribute('aria-valuemax', '100');
    expect(screen.getByText('72%')).toBeInTheDocument();
  });

  it('renders a determinate linear ProgressBar with HTML <progress> element', () => {
    render(<ProgressBar value={45} max={100} label="Upload Status" showLabel={true} />);

    expect(screen.getByText('Upload Status')).toBeInTheDocument();
    expect(screen.getByText('45%')).toBeInTheDocument();

    const progressEl = screen.getByRole('progressbar');
    expect(progressEl).toHaveAttribute('value', '45');
    expect(progressEl).toHaveAttribute('max', '100');
  });

  it('fills the ProgressBar with a transform, not an animated width', () => {
    const { container } = render(<ProgressBar value={45} label="Upload" />);
    const fill = container.querySelector<HTMLElement>('[data-slot="progress-fill"]');

    expect(fill).not.toBeNull();
    expect(fill!.style.width).toBe('');
    expect(fill!.style.transform).toBe('scaleX(0.45)');
    expect(fill).not.toHaveClass('transition-all');
  });
});

describe('ProgressFill', () => {
  it('renders full width and scales from the inline-start edge in both directions', () => {
    const { container } = render(<ProgressFill value={30} className="bg-primary" />);
    const fill = container.firstChild as HTMLElement;

    expect(fill).toHaveClass('w-full', 'origin-left', 'rtl:origin-right', 'transition-transform');
    expect(fill).toHaveClass('motion-reduce:transition-none');
    expect(fill).toHaveAttribute('aria-hidden', 'true');
    expect(fill.style.transform).toBe('scaleX(0.3)');
  });

  it('clamps out-of-range and non-finite values', () => {
    expect(progressScale(-10)).toBe(0);
    expect(progressScale(150)).toBe(1);
    expect(progressScale(Number.NaN)).toBe(0);
    expect(progressScale(62.5)).toBe(0.625);
  });

  it('lets a caller colour the fill without overriding the transform', () => {
    const { container } = render(
      <ProgressFill value={50} style={{ backgroundColor: 'rgb(1, 2, 3)', transform: 'none' }} />,
    );
    const fill = container.firstChild as HTMLElement;

    expect(fill.style.backgroundColor).toBe('rgb(1, 2, 3)');
    expect(fill.style.transform).toBe('scaleX(0.5)');
  });
});
