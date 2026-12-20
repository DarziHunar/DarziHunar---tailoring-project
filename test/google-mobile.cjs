// Node test for the real mobile service and provider functions with isolated native adapters.
const ts = require('typescript'),
  assert = require('node:assert/strict'),
  fs = require('node:fs');
const values = new Map(),
  state = [],
  effects = [];
const fakeReact = {
  createContext: () => ({ Provider: true }),
  createElement: (_, props) => props.value,
  useMemo: (f) => f(),
  useCallback: (f) => f,
  useEffect: (f) => effects.push(f),
  useState: (v) => {
    const i = state.length;
    state.push(v);
    return [v, (x) => (state[i] = x)];
  },
};
const mocks = {
  react: { ...fakeReact, default: fakeReact },
  'expo-secure-store': {
    getItemAsync: async (k) => values.get(k),
    setItemAsync: async (k, v) => values.set(k, v),
    deleteItemAsync: async (k) => values.delete(k),
  },
  '../services/devicePush': { watchPush() {}, onboardPush: async () => {}, disablePush: async () => {} },
  'expo-web-browser': { maybeCompleteAuthSession() {} },
};
function compile(path) {
  const result = {};
  const js = ts.transpileModule(fs.readFileSync('mobile/src/' + path, 'utf8'), {
    fileName: path,
    compilerOptions: {
      jsx: ts.JsxEmit.React,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ESNext,
    },
  }).outputText;
  new Function('exports', 'require', js)(result, (k) => {
    assert.ok(mocks[k], k);
    return mocks[k];
  });
  return result;
}
async function test() {
  process.env.EXPO_PUBLIC_API_URL = 'https://api.invalid';
  process.env.EXPO_PUBLIC_COGNITO_DOMAIN = 'test.invalid';
  process.env.EXPO_PUBLIC_COGNITO_CLIENT_ID = 'test';
  const { redirectSystemPath: route } = compile('app/+native-intent.ts');
  const path = 'darzihunar://callback?code=fixture';
  assert.equal(route({ path, initial: false }), null);
  assert.equal(route({ path, initial: true }), '/');
  assert.equal(route({ path: 'darzihunar://orders', initial: false }), 'darzihunar://orders');
  let flow = 'cancel',
    role = 'CUSTOMER';
  mocks['expo-auth-session'] = {
    makeRedirectUri: () => path.split('?')[0],
    AuthRequest: class {
      constructor(o) {
        assert.equal(o.usePKCE, true);
        this.codeVerifier = 'test';
      }
      async promptAsync() {
        return { type: flow, params: { code: 'fixture' } };
      }
    },
    ResponseType: { Code: 'code' },
  };
  const user = () => ({ id: 17, role, email: 'fixture@example.org', fullName: 'Fixture' });
  global.fetch = async (url, o) => {
    if (url.endsWith('/oauth2/token')) return Response.json({ id_token: 'identity' });
    if (url.endsWith('/users/17')) {
      assert.equal(o.headers.Authorization, 'Bearer api-session');
      return Response.json(user());
    }
    const body = JSON.parse(o.body);
    assert.equal(body.idToken, 'identity');
    if (body.intent === 'PREVIEW') {
      assert.equal(body.role, role);
      return Response.json(user());
    }
    if (body.intent === 'REGISTER') assert.equal(body.role, role);
    return Response.json({ accessToken: 'api-session', user: user() });
  };
  mocks['../services/api'] = mocks['./api'] = compile('services/api.ts');
  mocks['../services/authService'] = compile('services/authService.ts');
  mocks['../services/cognitoAuthService'] = compile('services/cognitoAuthService.ts');
  const { AuthProvider } = compile('context/AuthContext.tsx');
  const mount = async () => {
    effects.length = state.length = 0;
    const api = AuthProvider({});
    effects[0]();
    await new Promise((r) => setImmediate(r));
    return api;
  };
  const auth = await mount();
  await assert.rejects(auth.previewGoogle('TAILOR'), /cancelled/);
  flow = 'error';
  await assert.rejects(auth.previewGoogle('TAILOR'));
  assert.equal(values.size, 0);
  flow = 'success';
  for (role of ['CUSTOMER', 'TAILOR']) {
    const api = await mount();
    const draft = await api.previewGoogle(role);
    await assert.rejects(api.registerGoogle(draft, { role: 'ADMIN' }));
    await api.registerGoogle(draft, { role });
    assert.equal(values.get('darzihunar.accessToken'), 'api-session');
    assert.equal(JSON.parse(values.get('darzihunar.user')).role, role);
    const restored = await mount();
    assert.equal(state[0].role, role);
    assert.equal(state[1], 'api-session');
    await restored.signOut();
    assert.equal(values.size, 0);
    await restored.signInWithGoogle();
    assert.equal(state[0].role, role);
    await restored.signOut();
  }
  console.log(
    'Passed callback ownership, cancellation, failed authorization, role retention, API session storage, simulated restart, logout and Google login.',
  );
}
test().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
