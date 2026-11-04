import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { OrdersGridTable } from './OrdersGridTable';

vi.mock('@shared/hooks/useAppColors', () => ({
  getAppColor: () => ({ bg: '#11111122', text: '#111111', cellBg: '#ffffff', val: '#111111' }),
}));

const VIEWPORT_HEIGHT = 400;
const ROW_HEIGHT = 36;

// jsdom has no layout, so the virtualizer sees a 0px scroll box and 0px rows.
// Give the scroll container a real viewport and every other element a row height.
const originalOffsetHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight');
const originalOffsetWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth');

beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
    configurable: true,
    get(this: HTMLElement) {
      return this.classList.contains('orders-grid-scroll') ? VIEWPORT_HEIGHT : ROW_HEIGHT;
    },
  });
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
    configurable: true,
    get: () => 1200,
  });
});

afterAll(() => {
  if (originalOffsetHeight) Object.defineProperty(HTMLElement.prototype, 'offsetHeight', originalOffsetHeight);
  if (originalOffsetWidth) Object.defineProperty(HTMLElement.prototype, 'offsetWidth', originalOffsetWidth);
});

afterEach(() => {
  vi.clearAllMocks();
});

const riders = (count: number) =>
  Array.from({ length: count }, (_, i) => ({ id: `emp-${i}`, name: `Rider ${i}` }));

const baseProps = {
  loading: false,
  tableRef: { current: null },
  seqColMin: 36,
  repColMin: 132,
  days: 2,
  year: 2026,
  month: 3,
  today: -1,
  visibleApps: [{ id: 'app-1', name: 'Talabat' }],
  appColorsList: [],
  expandedEmp: new Set<string>(),
  cellPopover: null,
  canEditMonth: true,
  dayArr: [1, 2],
  getVal: () => 0,
  getActiveApps: () => [{ id: 'app-1', name: 'Talabat' }],
  empDayTotal: () => 0,
  empMonthTotal: () => 0,
  empAppMonthTotal: () => 0,
  shortName: (name: string) => name,
  toggleExpand: vi.fn(),
  handleCellClick: vi.fn(),
};

describe('OrdersGridTable virtualisation', () => {
  it('mounts only the rows near the viewport for a large roster', () => {
    const { container } = render(<OrdersGridTable {...baseProps} filteredEmployees={riders(300)} />);

    const mounted = container.querySelectorAll('tbody tr').length;
    expect(mounted).toBeGreaterThan(0);
    expect(mounted).toBeLessThan(60);
  });

  it('keeps the totals row and column headers even when rows are windowed', () => {
    const { container } = render(<OrdersGridTable {...baseProps} filteredEmployees={riders(300)} />);

    expect(screen.getByRole('columnheader', { name: 'المجموع' })).toBeInTheDocument();
    const lastRow = container.querySelector('tbody:last-of-type tr');
    expect(lastRow?.className).toContain('border-t-2');
    expect(lastRow?.querySelectorAll('td')).toHaveLength(2 + 2);
    expect(screen.getByRole('button', { name: 'عرض منصات Rider 0' })).toBeInTheDocument();
  });

  it('renders every row when asked to (used while printing)', () => {
    const { container } = render(<OrdersGridTable {...baseProps} renderAllRows filteredEmployees={riders(300)} />);

    expect(container.querySelectorAll('button[data-emp-idx][data-day="1"]')).toHaveLength(300);
  });

  it('stripes by rider index parity, not by position in the mounted window', () => {
    const { container } = render(<OrdersGridTable {...baseProps} filteredEmployees={riders(300)} />);

    const main = [...container.querySelectorAll<HTMLElement>('tbody[data-index] > tr:first-child')];
    expect(main.length).toBeGreaterThan(1);
    for (const row of main) {
      const idx = Number(row.parentElement?.getAttribute('data-index'));
      expect(row.classList.contains('grid-row-even')).toBe(idx % 2 === 1);
    }
  });

  it('uses the real rider index for parity and marks expanded platform rows as detail', () => {
    const { container } = render(
      <OrdersGridTable
        {...baseProps}
        filteredEmployees={riders(3)}
        expandedEmp={new Set(['emp-1'])}
      />,
    );

    const bodies = [...container.querySelectorAll<HTMLElement>('tbody[data-index]')];
    expect(bodies[0].querySelector('tr')?.classList.contains('grid-row-even')).toBe(false);
    expect(bodies[1].querySelector('tr')?.classList.contains('grid-row-even')).toBe(true);
    expect(bodies[2].querySelector('tr')?.classList.contains('grid-row-even')).toBe(false);
    expect(bodies[1].querySelectorAll('tr.grid-row-detail')).toHaveLength(1);
  });
});

describe('OrdersGridTable header stacking', () => {
  const zOf = (el: Element | null | undefined) => {
    const match = /(?:^|\s)z-(\d+)(?:\s|$)/.exec(el?.className ?? '');
    return match ? Number(match[1]) : 0;
  };

  it('keeps the sticky header above every sticky body cell', () => {
    const { container } = render(<OrdersGridTable {...baseProps} filteredEmployees={riders(5)} />);

    const thead = container.querySelector('thead');
    const bodySeqCell = container.querySelector('tbody[data-index] td.sticky.start-0');
    const bodyZ = Math.max(
      ...[...container.querySelectorAll('tbody td.sticky, tbody th.sticky')].map((cell) => zOf(cell)),
    );
    expect(zOf(thead)).toBeGreaterThan(zOf(bodySeqCell));
    expect(zOf(thead)).toBeGreaterThan(bodyZ);
  });
});

describe('OrdersGridTable keyboard navigation across the virtual window', () => {
  const lastMountedIndex = (container: HTMLElement) =>
    Math.max(
      ...[...container.querySelectorAll<HTMLButtonElement>('button[data-emp-idx][data-day="1"]')].map((b) =>
        Number(b.dataset.empIdx),
      ),
    );

  // The virtualizer clamps scroll targets to scrollHeight - clientHeight, both 0 in jsdom.
  const giveScrollRange = (container: HTMLElement) => {
    const scroller = container.querySelector<HTMLElement>('.orders-grid-scroll')!;
    Object.defineProperty(scroller, 'scrollHeight', { configurable: true, value: 300 * ROW_HEIGHT * 2 });
    Object.defineProperty(scroller, 'clientHeight', { configurable: true, value: VIEWPORT_HEIGHT });
  };

  // jsdom never scrolls: stand in for the browser by applying the requested offset and
  // dispatching the scroll event after `delayMs`, the way a long jump lands over several frames.
  const stubScrollTo = (delayMs: number) => {
    const requested: number[] = [];
    const original = HTMLElement.prototype.scrollTo;
    HTMLElement.prototype.scrollTo = function scrollTo(this: HTMLElement, arg?: ScrollToOptions | number) {
      const top = typeof arg === 'object' ? (arg.top ?? 0) : 0;
      requested.push(top);
      setTimeout(() => {
        this.scrollTop = top;
        fireEvent.scroll(this);
      }, delayMs);
    } as typeof HTMLElement.prototype.scrollTo;
    return {
      requested,
      restore: () => {
        HTMLElement.prototype.scrollTo = original;
      },
    };
  };

  it('moves focus to a rider that mounts several frames after the scroll', async () => {
    const scroll = stubScrollTo(120);
    try {
      const { container } = render(<OrdersGridTable {...baseProps} filteredEmployees={riders(300)} />);
      giveScrollRange(container);
      const last = lastMountedIndex(container);
      const from = container.querySelector<HTMLButtonElement>(`button[data-emp-idx="${last}"][data-day="1"]`)!;
      from.focus();

      fireEvent.keyDown(from, { key: 'ArrowDown' });

      await waitFor(() => {
        expect(document.activeElement).toBe(
          container.querySelector(`button[data-emp-idx="${last + 1}"][data-day="1"]`),
        );
      });
    } finally {
      scroll.restore();
    }
  });

  it('scrolls far enough that the target row clears the sticky header', async () => {
    const scroll = stubScrollTo(0);
    try {
      const { container } = render(<OrdersGridTable {...baseProps} filteredEmployees={riders(300)} />);
      giveScrollRange(container);
      const last = lastMountedIndex(container);
      const from = container.querySelector<HTMLButtonElement>(`button[data-emp-idx="${last}"][data-day="1"]`)!;
      from.focus();

      await act(async () => {
        fireEvent.keyDown(from, { key: 'ArrowDown' });
      });

      // Header (36) + the rows above and including the target, minus the viewport: the
      // target's bottom edge lands on the viewport's bottom edge only when the header's
      // own height is counted as part of the scrolled content.
      const headerHeight = ROW_HEIGHT;
      const targetBottom = headerHeight + (last + 2) * ROW_HEIGHT;
      expect(scroll.requested.at(-1)).toBeGreaterThanOrEqual(targetBottom - VIEWPORT_HEIGHT);
    } finally {
      scroll.restore();
    }
  });

  it('drops a pending far move when a later key press focuses a mounted cell directly', async () => {
    const scroll = stubScrollTo(120);
    try {
      const { container } = render(<OrdersGridTable {...baseProps} filteredEmployees={riders(300)} />);
      giveScrollRange(container);
      const last = lastMountedIndex(container);
      const from = container.querySelector<HTMLButtonElement>(`button[data-emp-idx="${last}"][data-day="1"]`)!;
      from.focus();

      fireEvent.keyDown(from, { key: 'ArrowDown' }); // target not mounted yet: scroll + wait
      fireEvent.keyDown(from, { key: 'ArrowUp' }); // mounted: focuses directly
      const direct = container.querySelector(`button[data-emp-idx="${last - 1}"][data-day="1"]`);
      expect(document.activeElement).toBe(direct);

      await waitFor(() => expect(scroll.requested.length).toBeGreaterThan(1));
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 250));
      });

      expect(document.activeElement).toBe(direct);
    } finally {
      scroll.restore();
    }
  });
});
