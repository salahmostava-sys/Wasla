import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import type { FormEvent, PropsWithChildren } from 'react';
import { useLoginForm } from '@modules/auth/hooks/useLoginForm';

const { signIn } = vi.hoisted(() => ({ signIn: vi.fn() }));
// Supply controlled responses at the authentication boundary while exercising the real form hook.
vi.mock('@app/providers/AuthContext', () => ({ useAuth: () => ({ signIn }) }));

const wrapper = ({ children }: PropsWithChildren) => <MemoryRouter>{children}</MemoryRouter>;
const submitEvent = { preventDefault() {} } as FormEvent<HTMLFormElement>;

describe('login failures while editing credentials', () => {
  beforeEach(() => {
    signIn.mockReset();
    localStorage.clear();
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('null', {
      status: 200, headers: { 'Content-Type': 'application/json' },
    }));
  });
  afterEach(() => { vi.restoreAllMocks(); });

  it('starts with remember-me unchecked so shared devices opt in explicitly', async () => {
    const { result } = renderHook(useLoginForm, { wrapper });
    await act(async () => { await Promise.resolve(); });
    expect(result.current.rememberMe).toBe(false);
  });

  it.each(['email', 'password'] as const)('ignores a pending failure after changing %s', async (field) => {
    let finish!: (value: { error: { message: string } }) => void;
    signIn.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    const { result } = renderHook(useLoginForm, { wrapper });
    await act(async () => { await Promise.resolve(); });
    act(() => {
      result.current.setEmail('old@example.invalid');
      result.current.setPassword('OldPassword');
    });
    let pending!: Promise<void>;
    act(() => { pending = result.current.handleLogin(submitEvent); });
    act(() => {
      if (field === 'email') result.current.setEmail('new@example.invalid');
      else result.current.setPassword('NewPassword');
    });
    await act(async () => {
      finish({ error: { message: 'Invalid login credentials' } });
      await pending;
    });
    expect(result.current.loginError).toBe('');
    expect(result.current.credentialsInvalid).toBe(false);
    expect(result.current.loading).toBe(false);
  });

  it('shows a failure when the submitted credentials are unchanged', async () => {
    signIn.mockResolvedValue({ error: { message: 'Invalid login credentials' } });
    const { result } = renderHook(useLoginForm, { wrapper });
    act(() => {
      result.current.setEmail('old@example.invalid');
      result.current.setPassword('OldPassword');
    });
    await act(async () => { await result.current.handleLogin(submitEvent); });
    expect(result.current.loginError).not.toBe('');
    expect(result.current.credentialsInvalid).toBe(true);
  });
});
