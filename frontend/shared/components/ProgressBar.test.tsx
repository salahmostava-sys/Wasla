import { act, render } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import NProgress from 'nprogress';
import { ProgressBar } from './ProgressBar';
import { trackChunkLoad } from '@shared/lib/pendingChunkLoads';

vi.mock('nprogress', () => ({
  default: { configure: vi.fn(), start: vi.fn(), done: vi.fn() },
}));

describe('ProgressBar', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it('shows while a lazy page chunk downloads and hides once it arrives', async () => {
    vi.useFakeTimers();
    const router = createMemoryRouter([{ path: '/', element: <ProgressBar /> }]);
    render(<RouterProvider router={router} />);
    expect(NProgress.start).not.toHaveBeenCalled();

    let finishDownload: () => void = () => {};
    await act(async () => {
      void trackChunkLoad(new Promise<void>((resolve) => { finishDownload = resolve; }));
    });
    expect(NProgress.start).toHaveBeenCalledTimes(1);

    vi.mocked(NProgress.done).mockClear();
    await act(async () => { finishDownload(); });
    await act(async () => { vi.advanceTimersByTime(120); });
    expect(NProgress.done).toHaveBeenCalledTimes(1);
  });
});
