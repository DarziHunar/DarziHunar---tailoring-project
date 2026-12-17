// Local Android bridge doubles. No Firebase credentials or remote calls.
const assert = require('node:assert/strict'),
  ts = require('typescript'),
  fs = require('node:fs');
const source = ts.transpileModule(fs.readFileSync('mobile/src/services/devicePush.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
async function test() {
  const extra = {},
    calls = [],
    service = {};
  let stored,
    listener,
    granted = false,
    reject = true;
  const mods = {
    'expo-constants': {
      __esModule: true,
      default: { expoConfig: { extra }, easConfig: { projectId: 'test' } },
    },
    'react-native': { Platform: { OS: 'android' } },
    'expo-secure-store': {
      setItemAsync: async (k, v) => {
        stored = v;
      },
      getItemAsync: async () => stored,
      deleteItemAsync: async () => {
        stored = undefined;
      },
    },
    'expo-notifications': {
      AndroidImportance: { DEFAULT: 3 },
      setNotificationChannelAsync: async () => undefined,
      getPermissionsAsync: async () => ({ granted }),
      requestPermissionsAsync: async () => ({ granted }),
      getExpoPushTokenAsync: async ({ devicePushToken }) => {
        if (reject) throw Error('Native messaging unavailable');
        return { data: devicePushToken ? 'new' : 'old' };
      },
      addPushTokenListener: (l) => {
        listener = l;
        return {
          remove: () => {
            listener = null;
          },
        };
      },
    },
    './api': {
      apiRequest: async (path, opts) => {
        assert.equal(path, '/notifications/push');
        calls.push(opts);
        return { enabled: true, available: true };
      },
    },
  };
  new Function('exports', 'require', source)(service, (n) => mods[n]);
  await assert.rejects(service.enablePush('session'), /Firebase setup/);
  extra.firebaseConfigured = true;
  await assert.rejects(service.enablePush('session'), /Allow notifications/);
  granted = true;
  await assert.rejects(service.enablePush('session'), /registration failed/);
  assert.equal(calls.length, 0);
  reject = false;
  await service.enablePush('session');
  assert.equal(stored, 'old');
  const stop = service.watchPush('session');
  listener({ type: 'android', data: 'newDeviceToken' });
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(calls[1].body, { token: 'new', previous: 'old' });
  assert.equal(stored, 'new');
  await service.disablePush('session', true);
  assert.equal(stored, undefined);
  assert.deepEqual(calls[2].body, { token: 'new' });
  stop();
  assert.equal(listener, null);
  console.log(
    'Simulated Android configuration, permissions, token failure, registration, rotation and logout passed',
  );
}
test().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
