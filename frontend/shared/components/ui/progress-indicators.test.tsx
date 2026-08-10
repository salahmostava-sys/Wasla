import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { Spinner, ProgressRing, ProgressBar } from './progress-indicators';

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
});
