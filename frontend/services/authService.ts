import { supabase } from "./supabase/client";
import { callServerFunction } from "@services/serverFunction";
import type { AuthChangeEvent, Session, User } from "@supabase/supabase-js";
import { ServiceError, throwIfError } from "./serviceError";
import { isMissingRpcError } from "@services/missingRpc";
import { logError } from "@shared/lib/logger";
import { tl } from "@app/i18n/literals";
import type { AppRole } from "@shared/constants/permissionDefaults";

/**
 * Wrapper around callServerFunction() for internal /api/admin-update-user calls.
 * Detects unreachable server and throws a clear Arabic message.
 */
async function callAdminApi(
  body: Record<string, unknown>
): Promise<void>;
async function callAdminApi<T>(
  body: Record<string, unknown>,
  expectData: true
): Promise<T>;
async function callAdminApi<T = void>(
  body: Record<string, unknown>,
  expectData?: boolean
): Promise<T | void> {
  try {
    const data = await callServerFunction<T>('admin-update-user', body);
    if (expectData) {
      return data;
    }
  } catch (error) {
    if (error instanceof Error) {
      if (error.message.includes('Failed to fetch') || error.message.includes('NetworkError') || error.message.includes('fetch')) {
        throw new Error("الخادم غير متاح حالياً. يرجى الانتظار لحظة والمحاولة مجدداً.");
      }
      throw new Error(error.message || "تعذر الاتصال بالخادم. يرجى التحقق من أن الخادم يعمل والمحاولة مجدداً.");
    }
    throw new Error("تعذر الاتصال بالخادم. يرجى التحقق من أن الخادم يعمل والمحاولة مجدداً.");
  }
}

const APP_ROLES = new Set<AppRole>(["admin", "hr", "finance", "operations", "viewer"]);
const toAppRole = (value: unknown): AppRole | null =>
  typeof value === "string" && APP_ROLES.has(value as AppRole)
    ? value as AppRole
    : null;

export interface UserProfile {
  id: string;
  name: string | null;
  email: string | null;
  avatar_url: string | null;
  is_active: boolean;
  is_super_admin: boolean;
}

export interface AdminCreateUserInput {
  email: string;
  password: string;
  name: string;
  role: AppRole;
}

type AdminCreateUserResult = {
  user_id: string;
};

type ProfileActiveRow = {
  is_active?: boolean;
  sessions_revoked_at?: string | null;
};

// In-flight deduplication: if the same call is already running, reuse its promise.
const _inFlight: Record<string, Promise<unknown>> = {};
function dedupe<T>(key: string, fn: () => Promise<T>): Promise<T> {
  if (Object.hasOwn(_inFlight, key)) return _inFlight[key] as Promise<T>;
  const pendingRequest = fn().finally(() => { Reflect.deleteProperty(_inFlight, key); });
  _inFlight[key] = pendingRequest;
  return pendingRequest;
}

function isMissingSessionError(error: unknown): boolean {
  const rawMessage = (error as { message?: unknown } | null)?.message;
  const message = (typeof rawMessage === 'string' ? rawMessage : '').toLowerCase();
  return message.includes('session') && message.includes('missing');
}

export const authService = {
  signIn: async (email: string, password: string): Promise<{ session: Session | null; user: User | null }> => {
    // Normalize the same way admin user-creation does (email trimmed+lowercased,
    // password trimmed). Without this, an invisible stray space in either field
    // — common with autofill, paste, or mobile keyboards — makes Supabase return
    // a generic "Invalid login credentials" that looks like a wrong password.
    const normalizedEmail = email.trim().toLowerCase();
    const normalizedPassword = password.trim();
    const { data, error } = await supabase.auth.signInWithPassword({
      email: normalizedEmail,
      password: normalizedPassword,
    });
    throwIfError(error, "authService.signIn");
    if (data.user) {
      const rpcRes = await supabase.rpc('log_client_audit_event' as never, {
        p_action: 'auth.login',
        p_table_name: 'auth.users',
        p_record_id: data.user.id,
        p_meta: { email: normalizedEmail },
      } as never);
      if (rpcRes?.error) {
        if (isMissingRpcError(rpcRes.error)) {
          const { error: auditErr } = await supabase.from('audit_log').insert({
            user_id: data.user.id,
            action: 'auth.login',
            table_name: 'auth.users',
            new_value: { meta: { email: normalizedEmail } },
          });
          if (auditErr) logError('[authService] Failed to log login action', auditErr, { level: 'warn' });
        } else {
          logError('[authService] Failed to log login action', rpcRes.error, { level: 'warn' });
        }
      }
    }
    return { session: data.session, user: data.user };
  },

  /**
   * Signs the user out everywhere, not just in this tab.
   *
   * `scope: "local"` only cleared the local storage entry and left the refresh
   * token valid on Supabase until it expired naturally, so "log out" did not mean
   * what the user is told it means — and a user who suspects their token leaked
   * had no way to invalidate it themselves. `scope: "global"` revokes it
   * server-side, matching what forceSignOut already does for deactivated
   * accounts via the admin revoke_session endpoint.
   *
   * Trade-off accepted: signing out in one tab now ends the session in every tab
   * and on every device. That is the expected behaviour for a logout control.
   */
  signOut: async (scope: 'global' | 'local' = 'global'): Promise<void> => {
    const { error } = await supabase.auth.signOut({ scope });
    if (!error) return;
    if (isMissingSessionError(error)) return;
    throwIfError(error, "authService.signOut");
  },

  getSession: async (): Promise<Session | null> => {
    const { data, error } = await supabase.auth.getSession();
    throwIfError(error, "authService.getSession");
    return data.session;
  },

  getCurrentUser: async (): Promise<User | null> => {
    const { data, error } = await supabase.auth.getUser();
    throwIfError(error, "authService.getCurrentUser");
    return data.user;
  },

  fetchUserRole: (userId: string): Promise<AppRole | null> =>
    dedupe(`role:${userId}`, async () => {
      const { data: rpcRole, error: rpcError } = await supabase.rpc("get_my_role");
      if (!rpcError) {
        return toAppRole(rpcRole);
      }

      const { data, error } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", userId)
        .limit(1)
        .maybeSingle();
      throwIfError(error, "authService.fetchUserRole");
      return toAppRole(data?.role);
    }),

  /**
   * Whether the account is active. Fails CLOSED.
   *
   * The fallback used to end with `return data?.is_active !== false`, which
   * evaluates to `true` when `maybeSingle()` yields null — i.e. when the profile
   * row is missing OR when RLS hides it without raising an error. A deactivated
   * user whose row had gone could therefore be treated as active and be handed a
   * populated UI. The server side already fails closed (api/_lib.js returns 503
   * on error and 403 on inactive), so this only ever granted UI access, but it
   * broke the expectation that deactivation takes effect immediately.
   *
   * Absence of proof of activity is not proof of activity.
   */
  fetchIsActive: (userId: string): Promise<boolean> =>
    dedupe(`active:${userId}`, async () => {
      const { data: rpcActive, error: rpcError } = await supabase.rpc("is_active_user", {
        _user_id: userId,
      });
      if (!rpcError && typeof rpcActive === "boolean") {
        return rpcActive;
      }

      const { data, error } = await supabase
        .from("profiles")
        .select("is_active, sessions_revoked_at")
        .eq("id", userId)
        .maybeSingle<ProfileActiveRow>();
      throwIfError(error, "authService.fetchIsActive");
      if (!data) return false;
      // Only the RPC can prove that the current session was created after a revocation.
      return data.is_active === true && !data.sessions_revoked_at;
    }),

  fetchProfile: (userId: string): Promise<UserProfile | null> => dedupe(`profile:${userId}`, async () => {
    const { data, error } = await supabase
      .from("profiles")
      .select("id, name, email, avatar_url, is_active, is_super_admin")
      .eq("id", userId)
      .maybeSingle();
    throwIfError(error, "authService.fetchProfile");
    if (!data) return null;
    return { ...data, is_super_admin: data.is_super_admin === true };
  }),

  fetchIsSuperAdmin: (userId: string): Promise<boolean> =>
    dedupe(`superadmin:${userId}`, async () => {
      const profile = await authService.fetchProfile(userId);
      return profile?.is_super_admin === true && profile.is_active === true;
    }),

  /**
   * Changes the password only after the current one is proven, so an unattended
   * signed-in browser cannot be used to take over the account.
   */
  changePassword: async (currentPassword: string, newPassword: string): Promise<void> => {
    const { data: userData, error: userError } = await supabase.auth.getUser();
    throwIfError(userError, "authService.changePassword.getUser");
    const email = userData.user?.email;
    if (!email) throw new ServiceError(tl('تعذر التحقق من الحساب الحالي'));
    const { error: verifyError } = await supabase.auth.signInWithPassword({ email, password: currentPassword });
    if (verifyError) throw new ServiceError(tl('كلمة المرور الحالية غير صحيحة'), verifyError);
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    throwIfError(error, "authService.changePassword");
  },

  updatePassword: async (newPassword: string): Promise<void> => {
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    throwIfError(error, "authService.updatePassword");
  },

  refreshSession: async (): Promise<{ session: Session | null; user: User | null }> => {
    const { data, error } = await supabase.auth.refreshSession();
    if (isMissingSessionError(error)) return { session: null, user: null };
    throwIfError(error, "authService.refreshSession");
    return { session: data.session, user: data.user };
  },

  onAuthStateChange: (callback: (event: AuthChangeEvent, session: Session | null) => void) => {
    const { data } = supabase.auth.onAuthStateChange(callback);
    return data.subscription;
  },

  subscribeToProfileActiveChanges: (
    userId: string,
    callback: (payload: { new: ProfileActiveRow }) => void
  ) => {
    return supabase
      .channel(`profile-active-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "profiles",
          filter: `id=eq.${userId}`,
        },
        callback
      )
      .subscribe();
  },

  removeRealtimeChannel: (channel: ReturnType<typeof supabase.channel>) => {
    supabase.removeChannel(channel);
  },

  revokeSession: async (userId: string | null): Promise<void> => {
    if (!userId) throw new Error("authService.revokeSession: userId is required");
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) throw new Error("authService.revokeSession: not authenticated");
    await callAdminApi({ user_id: userId, action: "revoke_session" });
  },

  createManagedUser: async (input: AdminCreateUserInput): Promise<AdminCreateUserResult> => {
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) throw new Error("authService.createManagedUser: not authenticated");
    const result = await callAdminApi<AdminCreateUserResult & { user_id?: string }>(
      {
        action: "create_user",
        email: input.email,
        password: input.password,
        name: input.name,
        role: input.role,
      },
      true
    );
    if (!result?.user_id) throw new Error("authService.createManagedUser: missing user_id");
    return result;
  },

  updateManagedUser: async (userId: string | null, input: Partial<AdminCreateUserInput> & { is_active?: boolean }): Promise<void> => {
    if (!userId) throw new Error("authService.updateManagedUser: userId is required");
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) throw new Error("authService.updateManagedUser: not authenticated");
    await callAdminApi({
      action: "update_user",
      user_id: userId,
      email: input.email,
      password: input.password,
      name: input.name,
      role: input.role,
      is_active: input.is_active,
    });
  },

  deleteManagedUser: async (userId: string | null): Promise<void> => {
    if (!userId) throw new Error("authService.deleteManagedUser: userId is required");
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) throw new Error("authService.deleteManagedUser: not authenticated");
    await callAdminApi({ user_id: userId, action: "delete_user" });
  },
};
