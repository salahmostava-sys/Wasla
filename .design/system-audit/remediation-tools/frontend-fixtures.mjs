export const state = { active: true, listener: null, signOutScopes: [], failSignOut: false, checks: 0, rpc: null, profile: null, selected: '' };
export const authService = {
  getSession: () => Promise.resolve({ user: { id: 'fixture-user' }, access_token: 'fixture-only' }),
  refreshSession: () => Promise.resolve({ session: null, user: null }),
  fetchIsActive: () => { state.checks++; return Promise.resolve(state.active); },
  fetchUserRole: () => Promise.resolve('viewer'), fetchIsSuperAdmin: () => Promise.resolve(false),
  signOut: (scope) => {
    state.signOutScopes.push(scope);
    return state.failSignOut ? Promise.reject(new Error('Fixture offline')) : Promise.resolve();
  },
  onAuthStateChange: () => ({ unsubscribe: () => undefined }),
  subscribeToProfileActiveChanges: (_id, listener) => { state.listener = listener; return {}; },
  removeRealtimeChannel: () => undefined,
};
export const supabase = {
  rpc: () => Promise.resolve(state.rpc),
  from: () => ({ select(columns) { state.selected = columns; return this; }, eq() { return this; }, maybeSingle: () => Promise.resolve({ data: state.profile, error: null }) }),
};
// Inactivity and logging are inert boundaries in these session-only fixtures.
export const useSessionManager = () => undefined;
export const logError = () => undefined;
export const logInfo = () => undefined;
export const logDebug = () => undefined;
export const callServerFunction = () => Promise.resolve();
