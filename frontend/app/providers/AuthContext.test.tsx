import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { AuthProvider, useAuth } from './AuthContext';
import { authService } from '@services/authService';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import React from 'react';
import { emitAuthFailure } from '@shared/lib/auth/authFailureBus';

vi.mock('@services/authService', () => ({
  authService: {
    fetchUserRole: vi.fn(),
    fetchIsActive: vi.fn(),
    fetchIsSuperAdmin: vi.fn(),
    signIn: vi.fn(),
    signOut: vi.fn(),
    removeRealtimeChannel: vi.fn(),
    subscribeToProfileActiveChanges: vi.fn(() => ({
      unsubscribe: vi.fn()
    })),
    onAuthStateChange: vi.fn(() => ({
      unsubscribe: vi.fn()
    })),
    getSession: vi.fn(),
    getCurrentUser: vi.fn(),
    refreshSession: vi.fn(),
  },
}));

vi.mock('@shared/lib/logger', () => ({
  logError: vi.fn(),
  logInfo: vi.fn(),
  logDebug: vi.fn(),
}));

// A test component to consume context
const TestConsumer = () => {
  const { user, role, loading, authLoading, signIn, signOut } = useAuth();
  
  if (loading || authLoading) return <div data-testid="loading">Loading...</div>;
  
  return (
    <div>
      <div data-testid="user-id">{user?.id || 'no-user'}</div>
      <div data-testid="role">{role || 'no-role'}</div>
      <button onClick={() => signIn('test@test.com', 'pass')} data-testid="btn-signin">Sign In</button>
      <button onClick={() => signOut()} data-testid="btn-signout">Sign Out</button>
    </div>
  );
};

describe('AuthContext', () => {
  let queryClient: QueryClient;

  const renderWithProviders = (ui: React.ReactNode) => {
    return render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <AuthProvider>{ui}</AuthProvider>
        </MemoryRouter>
      </QueryClientProvider>
    );
  };

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
      },
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  it('refreshes stale data on wake while retaining fresh cached data', async () => {
    const mockSession = { user: { id: 'user-123' }, access_token: 'token' };
    vi.mocked(authService.getSession).mockResolvedValue(mockSession as never);
    vi.mocked(authService.fetchUserRole).mockResolvedValue('admin');
    vi.mocked(authService.fetchIsActive).mockResolvedValue(true);
    vi.mocked(authService.fetchIsSuperAdmin).mockResolvedValue(false);
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(1)));
    vi.stubGlobal('fetch', fetchMock);
    queryClient.setQueryData(['wake-fresh'], 0);
    queryClient.setQueryData(['wake-stale'], 0);
    const queryOptions = {
      refetchOnMount: false, refetchOnWindowFocus: false, refetchOnReconnect: false,
    };
    function DataConsumer() {
      const fresh = useQuery({ ...queryOptions, queryKey: ['wake-fresh'], staleTime: Infinity,
        queryFn: async () => (await fetch('/wake-fresh')).json() });
      const stale = useQuery({ ...queryOptions, queryKey: ['wake-stale'], staleTime: 0,
        queryFn: async () => (await fetch('/wake-stale')).json() });
      return <><TestConsumer /><span data-testid="fresh-data">{fresh.data}</span>
        <span data-testid="stale-data">{stale.data}</span></>;
    }
    renderWithProviders(<DataConsumer />);
    await waitFor(() => expect(screen.getByTestId('user-id')).toHaveTextContent('user-123'));
    fireEvent.focus(window);
    await waitFor(() => expect(screen.getByTestId('stale-data')).toHaveTextContent('1'));
    expect(screen.getByTestId('fresh-data')).toHaveTextContent('0');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('/wake-stale');
  });

  it('keeps a valid session when the active check cannot reach the server', async () => {
    const mockSession = { user: { id: 'user-123' }, access_token: 'token' };
    vi.mocked(authService.getSession).mockResolvedValue(mockSession as never);
    vi.mocked(authService.fetchUserRole).mockResolvedValue('admin');
    vi.mocked(authService.fetchIsActive).mockRejectedValue(new Error('network down'));
    vi.mocked(authService.fetchIsSuperAdmin).mockResolvedValue(false);

    renderWithProviders(<TestConsumer />);

    await waitFor(() => expect(screen.getByTestId('user-id')).toHaveTextContent('user-123'));
    expect(authService.signOut).not.toHaveBeenCalled();
  });

  it('provides null user and role when not authenticated', async () => {
    vi.mocked(authService.getSession).mockResolvedValue(null);
    vi.mocked(authService.refreshSession).mockResolvedValue({ session: null, user: null });

    renderWithProviders(<TestConsumer />);
    
    await waitFor(() => {
      expect(screen.queryByTestId('loading')).not.toBeInTheDocument();
    });

    expect(screen.getByTestId('user-id')).toHaveTextContent('no-user');
    expect(screen.getByTestId('role')).toHaveTextContent('no-role');
    await waitFor(() => expect(authService.refreshSession).toHaveBeenCalledTimes(1));
  });

  it('provides user and role when authenticated', async () => {
    const mockUser = { id: 'user-123', email: 'test@test.com' };
    const mockSession = { user: mockUser, access_token: 'token' };
    
    vi.mocked(authService.getSession).mockResolvedValue(mockSession as any);
    vi.mocked(authService.fetchUserRole).mockResolvedValue('admin');
    vi.mocked(authService.fetchIsActive).mockResolvedValue(true);
    vi.mocked(authService.fetchIsSuperAdmin).mockResolvedValue(false);

    renderWithProviders(<TestConsumer />);
    
    await waitFor(() => {
      expect(screen.queryByTestId('loading')).not.toBeInTheDocument();
    });

    expect(screen.getByTestId('user-id')).toHaveTextContent('user-123');
    expect(screen.getByTestId('role')).toHaveTextContent('admin');
  });

  it.each([false, true])('rechecks session revocation and retains only a valid session (%s)', async (active) => {
    vi.mocked(authService.getSession).mockResolvedValue({ user: { id: 'revoked-user' }, access_token: 'fixture' } as never);
    vi.mocked(authService.fetchUserRole).mockResolvedValue('viewer');
    vi.mocked(authService.fetchIsActive).mockResolvedValue(true);
    vi.mocked(authService.fetchIsSuperAdmin).mockResolvedValue(false);
    vi.mocked(authService.signOut).mockResolvedValue();
    renderWithProviders(<TestConsumer />);
    await waitFor(() => expect(screen.getByTestId('user-id')).toHaveTextContent('revoked-user'));
    queryClient.setQueryData(['private-fixture'], 'private data');
    vi.mocked(authService.fetchIsActive).mockResolvedValue(active);
    const calls = vi.mocked(authService.fetchIsActive).mock.calls.length;
    // The subscription is registered by an effect that runs after the user renders, so
    // under load it can lag the `user-id` assertion above.
    await waitFor(() => expect(authService.subscribeToProfileActiveChanges).toHaveBeenCalled());
    const subscription = vi.mocked(authService.subscribeToProfileActiveChanges).mock.calls.at(-1);
    if (!subscription) throw new Error('Expected a profile activity subscription');
    const listener = subscription[1];
    await listener({ new: { is_active: true, sessions_revoked_at: '2026-10-04T12:00:00Z' } });
    await waitFor(() => expect(authService.fetchIsActive).toHaveBeenCalledTimes(calls + 1));
    await waitFor(() => expect(screen.getByTestId('user-id')).toHaveTextContent(active ? 'revoked-user' : 'no-user'));
    if (active) {
      expect(authService.signOut).not.toHaveBeenCalled();
      expect(queryClient.getQueryData(['private-fixture'])).toBe('private data');
    } else {
      expect(authService.signOut).toHaveBeenCalledWith('local');
      expect(queryClient.getQueryData(['private-fixture'])).toBeUndefined();
    }
  });

  it.each([true, false])('signs out after a rejected request only when the auth server confirms it (session valid: %s)', async (stillValid) => {
    const mockSession = { user: { id: 'user-123' }, access_token: 'token' };
    vi.mocked(authService.getSession).mockResolvedValue(mockSession as never);
    vi.mocked(authService.fetchUserRole).mockResolvedValue('admin');
    vi.mocked(authService.fetchIsActive).mockResolvedValue(true);
    vi.mocked(authService.fetchIsSuperAdmin).mockResolvedValue(false);
    vi.mocked(authService.refreshSession).mockResolvedValue({ session: null, user: null });
    vi.mocked(authService.getCurrentUser).mockResolvedValue(stillValid ? ({ id: 'user-123' } as never) : null);
    vi.mocked(authService.signOut).mockImplementation(async () => {
      vi.mocked(authService.getSession).mockResolvedValue(null);
    });
    renderWithProviders(<TestConsumer />);
    await waitFor(() => expect(screen.getByTestId('user-id')).toHaveTextContent('user-123'));

    emitAuthFailure({ source: 'query', reason: 'unauthenticated' });

    await waitFor(() => expect(authService.getCurrentUser).toHaveBeenCalled());
    if (stillValid) {
      await new Promise((r) => setTimeout(r, 20));
      expect(screen.getByTestId('user-id')).toHaveTextContent('user-123');
      expect(authService.signOut).not.toHaveBeenCalled();
    } else {
      await waitFor(() => expect(screen.getByTestId('user-id')).toHaveTextContent('no-user'));
      expect(authService.signOut).toHaveBeenCalledWith('local');
    }
  });

  it('handles signIn', async () => {
    vi.mocked(authService.getSession).mockResolvedValue(null);
    vi.mocked(authService.signIn).mockResolvedValue({ error: null } as any);

    renderWithProviders(<TestConsumer />);
    
    await waitFor(() => {
      expect(screen.queryByTestId('loading')).not.toBeInTheDocument();
    });

    const btn = screen.getByTestId('btn-signin');
    fireEvent.click(btn);

    await waitFor(() => {
      expect(authService.signIn).toHaveBeenCalledWith('test@test.com', 'pass');
    });
  });

  it('handles signOut', async () => {
    const mockUser = { id: 'user-123', email: 'test@test.com' };
    const mockSession = { user: mockUser, access_token: 'token' };
    
    vi.mocked(authService.getSession).mockResolvedValue(mockSession as any);
    vi.mocked(authService.fetchUserRole).mockResolvedValue('admin');
    vi.mocked(authService.fetchIsActive).mockResolvedValue(true);
    vi.mocked(authService.fetchIsSuperAdmin).mockResolvedValue(false);
    vi.mocked(authService.signOut).mockResolvedValue({ error: null } as any);

    renderWithProviders(<TestConsumer />);
    
    await waitFor(() => {
      expect(screen.queryByTestId('loading')).not.toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('btn-signout'));

    expect(authService.signOut).toHaveBeenCalled();
  });

  it('looks up the role while the active check is still in flight, and applies it once active', async () => {
    let resolveActive: ((active: boolean) => void) | undefined;
    vi.mocked(authService.getSession).mockResolvedValue({ user: { id: 'user-123' }, access_token: 'token' } as never);
    vi.mocked(authService.fetchIsActive).mockReturnValue(new Promise((resolve) => { resolveActive = resolve; }));
    vi.mocked(authService.fetchUserRole).mockResolvedValue('admin');
    vi.mocked(authService.fetchIsSuperAdmin).mockResolvedValue(false);

    renderWithProviders(<TestConsumer />);

    await waitFor(() => expect(authService.fetchUserRole).toHaveBeenCalledWith('user-123'));
    expect(screen.getByTestId('loading')).toBeInTheDocument();

    resolveActive?.(true);
    await waitFor(() => expect(screen.getByTestId('role')).toHaveTextContent('admin'));
    expect(screen.getByTestId('user-id')).toHaveTextContent('user-123');
  });

  it('never applies the session or role of an inactive account, even when the role lookup succeeds', async () => {
    vi.mocked(authService.getSession).mockResolvedValue({ user: { id: 'user-123' }, access_token: 'token' } as never);
    vi.mocked(authService.fetchIsActive).mockResolvedValue(false);
    vi.mocked(authService.fetchUserRole).mockResolvedValue('admin');
    vi.mocked(authService.fetchIsSuperAdmin).mockResolvedValue(true);
    vi.mocked(authService.signOut).mockResolvedValue();
    vi.mocked(authService.refreshSession).mockResolvedValue({ session: null, user: null });

    renderWithProviders(<TestConsumer />);

    await waitFor(() => expect(authService.signOut).toHaveBeenCalledWith('local'));
    await waitFor(() => expect(screen.queryByTestId('loading')).not.toBeInTheDocument());
    expect(screen.getByTestId('user-id')).toHaveTextContent('no-user');
    expect(screen.getByTestId('role')).toHaveTextContent('no-role');
  });
});
