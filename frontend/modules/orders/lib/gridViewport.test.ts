import { afterEach, describe, expect, it, vi } from 'vitest';
import { MIN_GRID_HEIGHT, computeGridMaxHeight } from './gridViewport';

const rect = (top: number): DOMRect => ({ top, bottom: top, left: 0, right: 0, width: 0, height: 0, x: 0, y: top, toJSON: () => ({}) });

function mount(opts: { scroller: boolean; top: number; scrollerTop?: number; clientHeight?: number; scrollTop?: number }) {
  const outer = document.createElement('div');
  const el = document.createElement('div');
  outer.appendChild(el);
  document.body.appendChild(outer);
  if (opts.scroller) {
    outer.style.overflowY = 'auto';
    outer.style.paddingBottom = '16px';
    vi.spyOn(outer, 'getBoundingClientRect').mockReturnValue(rect(opts.scrollerTop ?? 0));
    Object.defineProperty(outer, 'clientHeight', { configurable: true, value: opts.clientHeight ?? 0 });
    outer.scrollTop = opts.scrollTop ?? 0;
  }
  vi.spyOn(el, 'getBoundingClientRect').mockReturnValue(rect(opts.top));
  return el;
}

afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('computeGridMaxHeight', () => {
  it('fills the scroller below the grid top, minus its bottom padding', () => {
    const el = mount({ scroller: true, scrollerTop: 56, top: 448, clientHeight: 730 });
    // offset in content 392, 730 - 392 - 16
    expect(computeGridMaxHeight(el)).toBe(322);
  });

  it('is independent of how far the page has scrolled', () => {
    const el = mount({ scroller: true, scrollerTop: 56, top: 248, clientHeight: 730, scrollTop: 200 });
    expect(computeGridMaxHeight(el)).toBe(322);
  });

  it('falls back to the window when no ancestor scrolls', () => {
    vi.stubGlobal('innerHeight', 800);
    const el = mount({ scroller: false, top: 300 });
    expect(computeGridMaxHeight(el)).toBe(500);
    vi.unstubAllGlobals();
  });

  it('never goes below the minimum strip', () => {
    const el = mount({ scroller: true, top: 600, clientHeight: 700 });
    expect(computeGridMaxHeight(el)).toBe(MIN_GRID_HEIGHT);
  });

  it('returns null when there is no layout to measure', () => {
    const el = mount({ scroller: true, top: 0, clientHeight: 0 });
    expect(computeGridMaxHeight(el)).toBeNull();
  });
});
