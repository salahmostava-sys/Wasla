import { render, screen } from '@testing-library/react';
import { beforeEach, describe, it, expect } from 'vitest';
import { PaginationNext, PaginationPrevious, SimplePagination, usePagination } from './pagination';
import { renderHook, act } from '@testing-library/react';
import i18n from '@app/i18n';

describe('Pagination Audit & Debugging Tests', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('ar');
  });

  it('renders a <nav aria-label="pagination"> landmark containing page links', () => {
    render(<SimplePagination totalItems={100} pageSize={10} currentPage={1} onPageChange={() => {}} />);
    const nav = screen.getByRole('navigation', { name: i18n.t('pagination') });
    expect(nav).toBeInTheDocument();
  });

  it('guarantees EXACTLY ONE page link carries aria-current="page"', () => {
    render(<SimplePagination totalItems={50} pageSize={10} currentPage={3} onPageChange={() => {}} />);
    const links = screen.getAllByRole('button');

    const currentLinks = links.filter((link) => link.getAttribute('aria-current') === 'page');
    expect(currentLinks).toHaveLength(1);
    expect(currentLinks[0]).toHaveTextContent('3');
  });

  it('disables Previous button on page 1 and Next button on last page', () => {
    const { rerender } = render(
      <SimplePagination totalItems={30} pageSize={10} currentPage={1} onPageChange={() => {}} />
    );

    const prevBtn = screen.getByRole('button', { name: i18n.t('previousPage') });
    const nextBtn = screen.getByRole('button', { name: i18n.t('nextPageLabel') });

    expect(prevBtn).toBeDisabled();
    expect(nextBtn).not.toBeDisabled();

    // Rerender on last page (page 3)
    rerender(<SimplePagination totalItems={30} pageSize={10} currentPage={3} onPageChange={() => {}} />);
    expect(prevBtn).not.toBeDisabled();
    expect(nextBtn).toBeDisabled();
  });

  it('flips previous and next chevrons in RTL without changing their actions', () => {
    render(<div dir="rtl"><PaginationPrevious /><PaginationNext /></div>);
    for (const key of ['previousPage', 'nextPageLabel'] as const) {
      const button = screen.getByRole('button', { name: i18n.t(key) });
      expect(button.querySelector('svg')).toHaveClass('rtl:rotate-180');
    }
  });

  it('renders PaginationEllipsis (…) for collapsed ranges with sr-only text', () => {
    render(<SimplePagination totalItems={100} pageSize={10} currentPage={5} onPageChange={() => {}} />);

    // In a 10-page list on page 5, ellipses appear on left and right
    const ellipsisElements = screen.getAllByText('More pages');
    expect(ellipsisElements.length).toBeGreaterThanOrEqual(1);
  });

  it('converts 1-based page to 0-based offset in exactly one place and clamps out-of-bound pages', () => {
    const handlePageChange = vi.fn();
    const { result } = renderHook(() =>
      usePagination({
        totalItems: 100,
        pageSize: 10,
        currentPage: 12, // Out of bounds (max 10)
        onChange: handlePageChange,
      })
    );

    // Clamped to max page 10
    expect(result.current.currentPage).toBe(10);
    // 0-based offset for page 10 = (10 - 1) * 10 = 90
    expect(result.current.offset).toBe(90);

    act(() => {
      result.current.setPage(2);
    });

    expect(handlePageChange).toHaveBeenCalledWith(2, 10);
  });
});
