import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Skeleton, SkeletonPage, SkeletonTableRows } from './skeleton';

describe('SkeletonTableRows', () => {
  it('renders the requested rows and cells of shimmer placeholders inside a tbody', () => {
    const { container } = render(
      <table>
        <tbody>
          <SkeletonTableRows columns={4} rows={3} />
        </tbody>
      </table>,
    );

    const rows = container.querySelectorAll('tr[data-slot="skeleton-row"]');
    expect(rows).toHaveLength(3);
    rows.forEach((row) => {
      expect(row.querySelectorAll('td')).toHaveLength(4);
      expect(row.querySelectorAll('[data-slot="skeleton"]')).toHaveLength(4);
    });
    // Shimmer, never the old pulse.
    expect(container.querySelector('.animate-pulse')).toBeNull();
  });

  it('defaults to five rows', () => {
    const { container } = render(
      <table>
        <tbody>
          <SkeletonTableRows columns={2} />
        </tbody>
      </table>,
    );

    expect(container.querySelectorAll('tr[data-slot="skeleton-row"]')).toHaveLength(5);
  });
});

describe('SkeletonPage', () => {
  it('is a busy live region named by its label, without a spinner', () => {
    const { container } = render(<SkeletonPage label="جاري التحميل..." />);

    const status = screen.getByRole('status');
    expect(status).toHaveAttribute('aria-busy', 'true');
    expect(status).toHaveTextContent('جاري التحميل...');
    expect(container.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(4);
    expect(container.querySelector('.animate-spin')).toBeNull();
  });

  it('drops the KPI strip in the section variant', () => {
    const { container } = render(<SkeletonPage label="Loading" variant="section" />);

    expect(container.querySelector('[data-slot="skeleton-page"]')).toHaveAttribute('data-variant', 'section');
    expect(container.querySelector('.lg\\:grid-cols-4')).toBeNull();
  });
});

const base = (container: HTMLElement) => container.querySelector('div');

describe('Skeleton component', () => {
  it('renders a placeholder carrying the app surface and shimmer', () => {
    const { container } = render(<Skeleton className="h-10 w-full" />);

    expect(base(container)).toHaveAttribute('data-slot', 'skeleton');
    expect(base(container)).toHaveClass('before:animate-shimmer');
    expect(base(container)).toHaveClass('bg-muted');
    expect(base(container)).toHaveClass('h-10');
  });

  it('lets a caller override the surface, since there is no second background layer to show through', () => {
    const { container } = render(<Skeleton className="bg-muted/40" />);

    expect(base(container)).toHaveClass('bg-muted/40');
    expect(base(container)).not.toHaveClass('bg-muted');
  });
});
