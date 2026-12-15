import { act, fireEvent, renderHook, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { UndoProvider, useUndo } from './UndoContext';
import { toast } from '@shared/components/ui/sonner';

vi.mock('@shared/components/ui/sonner', () => ({
  toast: { loading: vi.fn(), success: vi.fn(), error: vi.fn(), message: vi.fn() },
}));
vi.mock('@shared/lib/logger', () => ({ logError: vi.fn() }));

it('leaves native input undo alone and undoes the latest action outside inputs', async () => {
  const { result, unmount } = renderHook(useUndo, { wrapper: UndoProvider });
  const undoCommand = vi.fn().mockImplementation(() => Promise.resolve());
  act(() => result.current.registerAction({ description: 'edit', undoCommand }));
  const input = document.createElement('input');
  document.body.append(input);
  const shortcut = { ctrlKey: true, key: 'z' };
  expect(fireEvent.keyDown(input, shortcut)).toBe(true);
  input.remove();
  expect(undoCommand).not.toHaveBeenCalled();
  expect(fireEvent.keyDown(document.body, shortcut)).toBe(false);
  await waitFor(() => expect(toast.success).toHaveBeenCalledOnce());
  expect(undoCommand).toHaveBeenCalledOnce();
  expect(result.current.hasActions).toBe(false);
  unmount();
});

it('reports a failed undo once and removes it from the stack', async () => {
  const { result } = renderHook(useUndo, { wrapper: UndoProvider });
  const undoCommand = vi.fn().mockRejectedValue(new Error('failed'));
  act(() => result.current.registerAction({ description: 'edit', undoCommand }));
  await act(() => result.current.undoLastAction());
  await act(() => result.current.undoLastAction());
  expect(toast.error).toHaveBeenCalledOnce();
  expect(undoCommand).toHaveBeenCalledOnce();
  expect(result.current.hasActions).toBe(false);
});
