import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { state } from './frontend-fixtures.mjs';

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://fixture.invalid/login' });
for (const name of ['window', 'document', 'navigator', 'sessionStorage', 'HTMLElement', 'MutationObserver']) {
  Object.defineProperty(globalThis, name, { value: dom.window[name], configurable: true });
}
globalThis.addEventListener = dom.window.addEventListener.bind(dom.window);
globalThis.removeEventListener = dom.window.removeEventListener.bind(dom.window);
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const React = await import('react');
const { render, waitFor, act, cleanup } = await import('@testing-library/react');
const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
const { MemoryRouter } = await import('react-router-dom');
const { AuthProvider, useAuth } = await import('../../../frontend/app/providers/AuthContext.tsx');
const { authService: realAuthService } = await import('../../../frontend/services/authService.ts');

test('actual auth service fails closed after revocation if session validation is unavailable', async () => {
  state.rpc = { data: null, error: new Error('Fixture RPC down') };
  state.profile = { is_active: true, sessions_revoked_at: '2026-10-04T12:00:00Z' };
  assert.equal(await realAuthService.fetchIsActive('revoked'), false);
  assert.equal(state.selected, 'is_active, sessions_revoked_at');
  state.profile = { is_active: true, sessions_revoked_at: null };
  assert.equal(await realAuthService.fetchIsActive('never-revoked'), true);
  state.profile = null;
  assert.equal(await realAuthService.fetchIsActive('missing'), false);
  state.rpc = { data: true, error: null };
  assert.equal(await realAuthService.fetchIsActive('fresh-session-rpc'), true);
});

for (const [active, failSignOut] of [[true, false], [false, false], [false, true]]) {
  test(`actual AuthProvider revocation: valid=${active}, offline logout=${failSignOut}`, async () => {
    Object.assign(state, { active: true, failSignOut, signOutScopes: [], checks: 0, listener: null });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    function Consumer() { const auth = useAuth(); return React.createElement('span', { 'data-testid': 'user' }, auth.user?.id ?? 'none'); }
    const result = render(React.createElement(QueryClientProvider, { client: queryClient },
      React.createElement(MemoryRouter, { initialEntries: ['/login'] },
        React.createElement(AuthProvider, null, React.createElement(Consumer)))));
    try {
      await waitFor(() => assert.equal(result.getByTestId('user').textContent, 'fixture-user'));
      queryClient.setQueryData(['private-fixture'], 'private data');
      sessionStorage.setItem('global_selected_month', 'fixture month');
      state.active = active;
      const before = state.checks;
      await act(() => state.listener({ new: { is_active: true, sessions_revoked_at: '2026-10-04T12:00:00Z' } }));
      assert.equal(state.checks, before + 1);
      assert.equal(result.getByTestId('user').textContent, active ? 'fixture-user' : 'none');
      assert.deepEqual(state.signOutScopes, active ? [] : ['local']);
      assert.equal(queryClient.getQueryData(['private-fixture']), active ? 'private data' : undefined);
      if (!active) assert.equal(sessionStorage.getItem('global_selected_month'), null);
    } finally { result.unmount(); cleanup(); queryClient.clear(); }
  });
}
