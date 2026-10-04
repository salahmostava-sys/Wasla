export const state = { active: true, listener: null, signOutScopes: [], failSignOut: false, checks: 0, rpc: null, profile: null, selected: '' };
export const authService = {
  getSession: async () => ({ user: { id: 'fixture-user' }, access_token: 'fixture-only' }),
  refreshSession: async () => ({ session: null, user: null }),
  fetchIsActive: async () => { state.checks++; return state.active; },
  fetchUserRole: async () => 'viewer', fetchIsSuperAdmin: async () => false,
  signOut: async (scope) => { state.signOutScopes.push(scope); if (state.failSignOut) throw new Error('Fixture offline'); },
  onAuthStateChange: () => ({ unsubscribe() {} }),
  subscribeToProfileActiveChanges: (_id, listener) => { state.listener = listener; return {}; },
  removeRealtimeChannel() {},
};
export const supabase = {
  rpc: async () => state.rpc,
  from: () => ({ select(columns) { state.selected = columns; return this; }, eq() { return this; }, maybeSingle: async () => ({ data: state.profile, error: null }) }),
};
export const useSessionManager = () => {};
export const logError = () => {};
export const logInfo = () => {};
export const logDebug = () => {};
export const callServerFunction = async () => {};
