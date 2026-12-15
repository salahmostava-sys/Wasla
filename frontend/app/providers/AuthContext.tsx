import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, ReactNode } from 'react';
import { User, Session } from '@supabase/supabase-js';
import { authService } from '@services/authService';
import { useQueryClient } from '@tanstack/react-query';
import { settingsQueryKeys } from '@shared/lib/queryKeys/settings';
import { useLocation, useNavigate } from 'react-router-dom';
import { onAuthFailure } from '@shared/lib/auth/authFailureBus';
import { logError } from '@shared/lib/logger';
import { useSessionManager } from '@shared/hooks/useSessionManager';
import { getErrorMessage } from '@services/serviceError';
import { tl as tlNow } from '@app/i18n/literals';
import type { AppRole } from '@shared/constants/permissionDefaults';

interface AuthContextType {
  user: User | null;
  session: Session | null;
  role: AppRole | null;
  isSuperAdmin: boolean;
  /** Initial auth resolution + session refresh in flight — use for UI spinners. */
  loading: boolean;
  /** Same as `loading` — use for React Query `enabled: … && !authLoading`. */
  authLoading: boolean;
  recoverSessionSilently: (opts?: { refetchActiveQueries?: boolean }) => Promise<boolean>;
  signIn: (email: string, password: string) => Promise<{ error: { message: string } | null }>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  session: null,
  role: null,
  isSuperAdmin: false,
  loading: true,
  authLoading: true,
  recoverSessionSilently: () => Promise.resolve(false),
  signIn: () => Promise.resolve({ error: { message: 'AuthContext not ready' } }),
  signOut: () => Promise.resolve(undefined),
});
const AUTH_SIGNIN_TIMEOUT_MS = 15_000;
const AUTH_ACTIVE_CHECK_TIMEOUT_MS = 10_000;

/** Races a promise against a timeout. Rejects with a `:timeout` error if the promise takes too long. */
const withTimeout = async <T,>(promise: Promise<T>, ms: number, label: string): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label}:timeout`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
};

const fetchRole = (userId: string): Promise<AppRole | null> => {
  return authService.fetchUserRole(userId);
};

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [role, setRole] = useState<AppRole | null>(null);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const queryClient = useQueryClient();
  const recoverInFlightRef = useRef<Promise<boolean> | null>(null);
  const unauthenticatedRecoveryAttemptedRef = useRef(false);
  const isFirstLoad = useRef(true);
  const redirectLockRef = useRef(false);
  const redirectCooldownUntilRef = useRef(0);
  const pathnameRef = useRef(location.pathname);
  pathnameRef.current = location.pathname;

  const isPublicAuthRoute = useCallback((pathname: string) => (
    pathname === '/login'
  ), []);

  const redirectToLoginIfNeeded = useCallback(() => {
    if (redirectLockRef.current) return;
    if (isPublicAuthRoute(pathnameRef.current)) return;
    const now = Date.now();
    if (now < redirectCooldownUntilRef.current) return;
    redirectLockRef.current = true;
    redirectCooldownUntilRef.current = now + 2000;
    navigate('/login', { replace: true, state: { from: pathnameRef.current } });
    setTimeout(() => { redirectLockRef.current = false; }, 300);
  }, [isPublicAuthRoute, navigate]);

  const handleUnauthenticatedState = useCallback(async (reason: string) => {
    try {
      await queryClient.cancelQueries();
      queryClient.clear();
    } catch (e) {
      logError('[Auth] queryClient cancel/clear failed', e);
    }
    setRefreshing(false);
    setLoading(false);
    setSession(null);
    setUser(null);
    setRole(null);
    setIsSuperAdmin(false);
    logError('[Auth] transitioning to unauthenticated state', { reason }, { level: 'warn' });
    redirectToLoginIfNeeded();
  }, [queryClient, redirectToLoginIfNeeded]);

  const forceSignOut = useCallback(async () => {
    try {
      // The server already revoked this session. Do not revoke a later login on another device.
      await authService.signOut('local');
    } catch (e) {
      logError('[Auth] clearing revoked session failed', e);
    } finally {
      sessionStorage.removeItem('global_selected_month');
      await handleUnauthenticatedState('forced_signout');
    }
  }, [handleUnauthenticatedState]);

  // FIX: cache the fetched role per userId to prevent redundant DB calls on every
  // tab focus, visibility change, and token refresh. The role almost never changes
  // during a session. Cache is invalidated on user switch (different userId).
  const cachedRoleRef = useRef<{ userId: string; role: AppRole | null; isSuperAdmin: boolean } | null>(null);

  const verifyCurrentUserActive = useCallback(async (
    userId: string,
    context: string,
  ): Promise<boolean> => {
    try {
      const active = await withTimeout(
        authService.fetchIsActive(userId),
        AUTH_ACTIVE_CHECK_TIMEOUT_MS,
        'authService.fetchIsActive',
      );
      if (!active) {
        await forceSignOut();
        return false;
      }
      return true;
    } catch (e) {
      // Could not check (timeout / network): that is not proof the account is
      // disabled. Keep the session; only an explicit inactive answer signs out,
      // and the server's RLS still refuses an inactive account's requests.
      logError(`[Auth] verifyCurrentUserActive failed (${context})`, e);
      return true;
    }
  }, [forceSignOut]);

  /**
   * Shared helper: checks if a user is still active, then applies the session to state.
   * Returns false and calls forceSignOut() if the user is deactivated.
   *
   * Extracted to eliminate the repeated pattern that was duplicated in 4 places:
   *   1. onAuthStateChange handler
   *   2. getSession() bootstrap
   *   (previously also in signIn and the profile-active polling effect)
   */
  const checkActiveAndApplySession = useCallback(async (
    sessionToApply: Session,
    context: string,
  ): Promise<boolean> => {
    const userId = sessionToApply.user.id;
    const cached = cachedRoleRef.current?.userId === userId ? cachedRoleRef.current : null;
    // Start the role lookups alongside the active check instead of after it: on boot
    // that is one round trip instead of two. Nothing they return is applied (nor
    // cached) until the active check passes, so an inactive account still never
    // gets a session or a role. The no-op catch only marks the promise handled for
    // the inactive path; the awaited promise below still rejects into the catch.
    const rolesPromise = cached ? null : Promise.all([
      withTimeout(fetchRole(userId), AUTH_ACTIVE_CHECK_TIMEOUT_MS, 'authService.fetchUserRole'),
      withTimeout(authService.fetchProfile(userId), AUTH_ACTIVE_CHECK_TIMEOUT_MS, 'authService.fetchProfile'),
    ]);
    rolesPromise?.catch(() => undefined);
    try {
      const active = await verifyCurrentUserActive(userId, context);
      if (!active) {
        return false;
      }
      let r: AppRole | null;
      let superAdmin = false;
      if (cached || !rolesPromise) {
        r = cached?.role ?? null;
        superAdmin = cached?.isSuperAdmin ?? false;
      } else {
        const [fetchedRole, profile] = await rolesPromise;
        r = fetchedRole;
        superAdmin = profile?.is_super_admin === true && profile.is_active === true;
        const profileKey = settingsQueryKeys.profile(userId);
        if (queryClient.getQueryData(profileKey) === undefined) {
          queryClient.setQueryData(profileKey, profile ? { name: profile.name, avatar_url: profile.avatar_url } : null);
        }
        cachedRoleRef.current = { userId, role: r, isSuperAdmin: superAdmin };
      }
      setSession(sessionToApply);
      setUser(sessionToApply.user);
      setRole(r);
      setIsSuperAdmin(superAdmin);
      return true;
    } catch (e) {
      logError(`[Auth] checkActiveAndApplySession failed (${context})`, e);
      return false;
    }
  }, [queryClient, verifyCurrentUserActive]);

  const recoverSessionSilently = useCallback((opts?: { refetchActiveQueries?: boolean }) => {
    if (recoverInFlightRef.current !== null) return recoverInFlightRef.current;

    const task = (async () => {
      setRefreshing(true);
      try {
        const current = await authService.getSession();
        if (current?.user) {
          if (opts?.refetchActiveQueries) {
            await queryClient.refetchQueries({ type: 'active' });
          }
          return true;
        }

        // Session missing or expired — attempt token refresh before giving up.
        try {
          await authService.refreshSession();
        } catch (refreshErr) {
          logError('[Auth] refreshSession during recovery failed', refreshErr);
          return false;
        }

        const after = await authService.getSession();
        if (after?.user) {
          if (opts?.refetchActiveQueries) {
            await queryClient.refetchQueries({ type: 'active' });
          }
          return true;
        }
        return false;
      } catch (e) {
        logError('[Auth] recoverSessionSilently failed', e);
        return false;
      } finally {
        setRefreshing(false);
      }
    })();

    recoverInFlightRef.current = task;
    return task.finally(() => {
      recoverInFlightRef.current = null;
    });
  }, [queryClient]);

  // ── Auth state change listener + bootstrap ────────────────────────────────
  useEffect(() => {
    const subscription = authService.onAuthStateChange((event, nextSession) => {
      (async () => {
        try {
          // INITIAL_SESSION is handled by the getSession() bootstrap below.
          // Skipping here prevents duplicate is_active_user + get_my_role calls on load.
          if ((event as string) === 'INITIAL_SESSION') return;

          if (isFirstLoad.current) {
            isFirstLoad.current = false;
          }
          if (event === 'SIGNED_OUT' || (event as string) === 'TOKEN_REFRESH_FAILED') {
            await handleUnauthenticatedState(event.toLowerCase());
            return;
          }
          if (nextSession?.user) {
            const applied = await checkActiveAndApplySession(nextSession, 'onAuthStateChange');
            if (!applied) setLoading(false);
          } else {
            setSession(null);
            setUser(null);
            setRole(null);
            setIsSuperAdmin(false);
          }
        } catch (e) {
          logError('[Auth] onAuthStateChange handler failed', e);
        }
      })().catch((e) => logError('[Auth] onAuthStateChange handler failed', e, { level: 'warn' }));
    });

    // Bootstrap: resolve current session on mount
    authService.getSession()
      .then(async (currentSession) => {
        if (currentSession?.user) {
          const applied = await checkActiveAndApplySession(currentSession, 'getSession.bootstrap');
          if (!applied) setLoading(false);
        }
      })
      .catch((e) => {
        logError('[Auth] getSession bootstrap failed', e);
      })
      .finally(() => {
        setLoading(false);
      });

    return () => subscription.unsubscribe();
  }, [checkActiveAndApplySession, handleUnauthenticatedState]);

  // ── Auth failure bus (React Query errors bubble up here) ──────────────────
  useEffect(() => {
    // One rejected request is not proof that the session is gone: a single
    // backend call can fail while the Supabase session is still valid. Ask the
    // auth server first (after a token refresh) and sign out only when it
    // confirms there is no user any more.
    let checkInFlight = false;
    return onAuthFailure(({ source, reason }) => {
      if (checkInFlight) return;
      checkInFlight = true;
      (async () => {
        try {
          const recovered = await recoverSessionSilently();
          const confirmedUser = recovered ? await authService.getCurrentUser().catch(() => null) : null;
          if (confirmedUser) {
            try {
              await authService.refreshSession();
            } catch (refreshErr) {
              logError('[Auth] refresh after rejected request failed', refreshErr, { level: 'warn' });
            }
            logError('[Auth] request rejected but session is still valid — staying signed in', { source, reason }, { level: 'warn' });
            return;
          }
          // Confirmed dead: drop the stored token too, so a remount cannot
          // re-apply the same rejected session.
          try {
            await authService.signOut('local');
          } catch (signOutErr) {
            logError('[Auth] clearing rejected session failed', signOutErr, { level: 'warn' });
          }
          await handleUnauthenticatedState(`${source}:${reason}`);
        } finally {
          checkInFlight = false;
        }
      })().catch((e) => logError('[Auth] auth failure check failed', e));
    });
  }, [handleUnauthenticatedState, recoverSessionSilently]);

  // ── Single redirect owner ─────────────────────────────────────────────────
  // Keep unauthenticated users off protected routes.
  // Try one silent recovery before giving up and redirecting.
  useEffect(() => {
    if (loading || refreshing) return;
    if (session) {
      unauthenticatedRecoveryAttemptedRef.current = false;
      return;
    }
    if (isPublicAuthRoute(pathnameRef.current)) return;
    if (unauthenticatedRecoveryAttemptedRef.current) {
      redirectToLoginIfNeeded();
      return;
    }
    unauthenticatedRecoveryAttemptedRef.current = true;
    recoverSessionSilently().then((recovered) => {
      if (!recovered) redirectToLoginIfNeeded();
    });
  }, [loading, refreshing, session, isPublicAuthRoute, redirectToLoginIfNeeded, recoverSessionSilently]);

  // ── Wake / reconnect: silent session recovery + data refresh ─────────────
  useEffect(() => {
    let lastRefreshAt = 0;
    const minMs = 240_000; // 4-minute cooldown between recovery attempts

    const onWake = async () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastRefreshAt < minMs) return;
      lastRefreshAt = now;
      const recovered = await recoverSessionSilently({ refetchActiveQueries: false });
      if (recovered) {
        const currentSession = await authService.getSession();
        if (currentSession?.user) {
          const active = await verifyCurrentUserActive(currentSession.user.id, 'wake_recheck');
          if (!active) return;
        }
        try {
          // Fresh queries already satisfy their cache lifetime; wake only refreshes stale data.
          await queryClient.refetchQueries({ type: 'active', stale: true });
        } catch (e) {
          logError('[Auth] refetchQueries on wake failed', e);
        }
      }
    };

    const onFocus = () => { onWake().catch(() => undefined); };
    const onOnline = () => { onWake().catch(() => undefined); };

    document.addEventListener('visibilitychange', onWake);
    globalThis.addEventListener('focus', onFocus);
    globalThis.addEventListener('online', onOnline);
    return () => {
      document.removeEventListener('visibilitychange', onWake);
      globalThis.removeEventListener('focus', onFocus);
      globalThis.removeEventListener('online', onOnline);
    };
  }, [queryClient, recoverSessionSilently, verifyCurrentUserActive]);

  // ── Realtime: profile.is_active changes ──────────────────────────────────
  const activeUserId = user?.id ?? null;
  useEffect(() => {
    if (!activeUserId) return;
    const channel = authService.subscribeToProfileActiveChanges(
      activeUserId,
      async (payload) => {
        const updated = payload.new;
        if (updated.is_active === false) {
          await forceSignOut();
        } else if (updated.sessions_revoked_at) {
          await verifyCurrentUserActive(activeUserId, 'session_revocation');
        }
      },
    );
    return () => { authService.removeRealtimeChannel(channel); };
  }, [activeUserId, forceSignOut, verifyCurrentUserActive]);

  // ── Periodic is_active polling (narrows deactivation window) ─────────────

  // ── Sign in ───────────────────────────────────────────────────────────────
  const signIn = useCallback(async (email: string, password: string) => {
    try {
      const data = await withTimeout(
        authService.signIn(email, password),
        AUTH_SIGNIN_TIMEOUT_MS,
        'authService.signIn',
      );

      if (data.user) {
        const active = await withTimeout(
          authService.fetchIsActive(data.user.id),
          AUTH_ACTIVE_CHECK_TIMEOUT_MS,
          'authService.fetchIsActive',
        );
        if (!active) {
          await authService.signOut();
          return { error: { code: 'account_disabled', message: tlNow('هذا الحساب معطّل. تواصل مع المسؤول.') } };
        }
      }

      return { error: null };
    } catch (e) {
      const msg = getErrorMessage(e, tlNow('تعذر تسجيل الدخول'));
      if (msg.includes(':timeout')) {
        return { error: { code: 'timeout', message: tlNow('انتهت مهلة الاتصال بالخادم. تحقّق من الإنترنت وإعدادات Supabase ثم حاول مجددًا.') } };
      }
      return { error: { message: msg } };
    }
  }, []);

  // ── Sign out ──────────────────────────────────────────────────────────────
  const signOut = useCallback(async () => {
    try {
      await authService.signOut();
    } catch (e) {
      logError('[Auth] signOut fallback: remote signOut failed, forcing local unauthenticated state', e, { level: 'warn' });
    } finally {
      await handleUnauthenticatedState('manual_signout');
    }
  }, [handleUnauthenticatedState]);

  // ── Session inactivity management (auto-logout + cross-tab sync) ──────────
  useSessionManager({ session, signOut, queryClient });

  // Only initial loading blocks the UI — silent background refreshes should NOT
  // set authLoading=true (which would disable queries and close modals).
  const busy = loading;
  const contextValue = useMemo<AuthContextType>(() => ({
    user,
    session,
    role,
    isSuperAdmin,
    loading: busy,
    authLoading: busy,
    recoverSessionSilently,
    signIn,
    signOut,
  }), [user, session, role, isSuperAdmin, busy, recoverSessionSilently, signIn, signOut]);

  return (
    <AuthContext.Provider value={contextValue}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
