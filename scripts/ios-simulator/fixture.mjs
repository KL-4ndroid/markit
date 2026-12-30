// Runs only in an ephemeral Simulator WKWebView or the offline WebKit rehearsal.
// The release generator and the exported app never import this module.
export function installFixture(capabilities) {
  const simulator = location.protocol === 'capacitor:' && location.hostname === 'localhost';
  if (!simulator && location.origin !== 'https://ios-bundle.invalid') throw Error('fixture_origin');
  const user = {
    id: '00000000-0000-4000-8000-000000000001', email: 'owner@fixture.invalid',
    role: 'authenticated', aud: 'authenticated', app_metadata: { provider: 'email' }, user_metadata: {},
    created_at: '2026-01-01T00:00:00.000Z', email_confirmed_at: '2026-01-01T00:00:00.000Z',
  };
  const access = 'synthetic-simulator-only';
  const local = window.fetch.bind(window);
  const state = { signedIn: false, plan: false, errors: [], calls: [] };
  window.__probe = state;
  window.addEventListener('error', e => { if (e.error) state.errors.push('script'); });
  window.addEventListener('unhandledrejection', () => state.errors.push('promise'));
  const reply = (body, status = 200) => new Response(JSON.stringify(body), {
    status, headers: { 'content-type': 'application/json', 'content-range': '*/0' },
  });
  window.fetch = async (input, options) => {
    const url = new URL(typeof input === 'string' ? input : input.url || input.href, location.href);
    const method = (options?.method || input.method || 'GET').toUpperCase();
    const path = url.pathname;
    if (url.protocol === location.protocol && url.host === location.host &&
        !path.startsWith('/api/') && ['GET', 'HEAD'].includes(method)) return local(input, options);
    const auth = url.origin === 'https://markit-auth.invalid';
    const api = url.origin === 'https://mobile-api.invalid';
    if (!auth && !api) {
      state.errors.push('unexpected_origin');
      throw Error('fixture_origin');
    }
    state.calls.push(method + ' ' + path);
    if (auth && path === '/auth/v1/token' && method === 'POST' &&
        url.searchParams.get('grant_type') === 'password') {
      const body = JSON.parse(options.body);
      if (body.email !== user.email || body.password !== 'local-probe-only') return reply({}, 403);
      state.signedIn = true;
      return reply({ user, token_type: 'bearer', access_token: access, refresh_token: 'synthetic-offline',
        expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600 });
    }
    const headers = new Headers(options?.headers || input.headers);
    if (headers.get('authorization') !== 'Bearer ' + access) {
      state.errors.push('authorization');
      return reply({}, 401);
    }
    if (auth && method === 'GET' && path === '/auth/v1/user') return reply(user);
    if (api && method === 'GET' && path === '/api/account-capabilities') {
      state.plan = true;
      capabilities.capabilities.capabilityEvaluatedAt = new Date().toISOString();
      capabilities.capabilities.capabilityRefreshAfter = new Date(Date.now() + 300000).toISOString();
      return reply(capabilities);
    }
    if (auth && method === 'POST' && path === '/rest/v1/rpc/read_subscription_data_scope') {
      return reply({ ownerId: user.id, enforced: true, scope: 'paid' });
    }
    if (auth && method === 'GET' && path === '/rest/v1/profiles') {
      const profile = { id: user.id, email: user.email, brand_name: '模擬市集小店' };
      return reply(headers.get('accept')?.includes('object') ? profile : [profile]);
    }
    if (auth && method === 'GET' && [
      '/rest/v1/staff_relationships', '/rest/v1/market_members', '/rest/v1/owner_accessible_markets',
      '/rest/v1/owner_accessible_events', '/rest/v1/user_settings',
    ].includes(path)) return reply([]);
    state.errors.push('unexpected_request');
    return reply({}, 404);
  };
}
