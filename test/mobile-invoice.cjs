const ts = require('typescript'),
  fs = require('fs'),
  assert = require('node:assert/strict');
const js = ts.transpileModule(fs.readFileSync('mobile/src/components/OrderTools.tsx', 'utf8'), {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
    jsx: ts.JsxEmit.ReactJSX,
  },
}).outputText;
async function test(hasFiles, hasShare) {
  const events = [],
    exports = {};
  const pdf = process.env.DH_TEST_INVOICE
    ? fs.readFileSync(process.env.DH_TEST_INVOICE).toString('base64')
    : Buffer.from('%PDF-1.3' + ' '.repeat(100)).toString('base64');
  let cancelled = false,
    corrupt = false;
  const saf = {
    requestDirectoryPermissionsAsync: async () => ({ granted: !cancelled, directoryUri: 'folder' }),
    createFileAsync: async (folder, name, mime) => {
      assert.equal(mime, 'application/pdf');
      return 'content://com.android.externalstorage.documents/tree/primary%3ADownload/document/primary%3ADownload%2FDarziHunar-1.pdf';
    },
    writeAsStringAsync: async (uri, data) => {
      assert.equal(data, pdf);
      events.push('saved');
    },
    readAsStringAsync: async () => (corrupt ? '' : pdf),
    deleteAsync: async () => events.push('deleted'),
  };
  const jsx = (type, props) => ({ type, props });
  const mods = {
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'frag' },
    react: { useState: (x) => [x, () => {}] },
    'react-native': { Platform: { OS: 'android' }, View: 'view', Text: 'text' },
    expo: {
      requireOptionalNativeModule: (name) => ((name === 'ExpoSharing' ? hasShare : hasFiles) ? {} : null),
    },
    '../theme/colors': { C: {} },
    '../utils/appAlert': {
      Alert: {
        alert: (title, loc) => {
          assert.equal(loc, 'Internal storage / Download/DarziHunar-1.pdf');
          events.push('alert');
        },
      },
    },
    './SwipeTabs': { useKeepDraft: () => {} },
    '../context/AuthContext': { useAuth: () => ({ accessToken: 'synthetic', user: { role: 'CUSTOMER' } }) },
    '../services/api': { apiRequest: async () => ({ pdf }) },
  };
  function load(n) {
    if (mods[n]) return mods[n];
    events.push(n);
    if (n === 'expo-sharing' && hasShare)
      return { isAvailableAsync: async () => true, shareAsync: async () => events.push('shared') };
    if (n === 'expo-file-system/legacy' && hasFiles)
      return { StorageAccessFramework: saf, EncodingType: { Base64: 'base64' } };
    if (n === 'expo-file-system' && hasFiles)
      return {
        Paths: {},
        File: class {
          size = 100;
          exists = true;
          create() {}
          write() {}
          copy() {
            events.push('saved');
          }
        },
      };
    throw Error('unexpected require ' + n);
  }
  new Function('exports', 'require', js)(exports, load);
  const tree = exports.OrderTools({
    order: { status: 'COMPLETED', id: 1, review: { rating: 4 }, payments: [{ status: 'SUCCESS' }] },
  });
  const buttons = {};
  function walk(v) {
    if (Array.isArray(v)) {
      v.forEach(walk);
      return;
    }
    if (!v?.props) return;
    if (v.props.title) buttons[v.props.title] = v.props.run;
    walk(v.props.children);
  }
  walk(tree);
  assert.deepEqual(events, []);
  const download = buttons['Download PDF invoice'],
    share = buttons['Open or share invoice'];
  if (!hasFiles) {
    await assert.rejects(download(), /updated/);
    await assert.rejects(share(), /updated/);
    assert.deepEqual(events, []);
  } else {
    cancelled = true;
    await download();
    assert.ok(!events.includes('saved'));
    cancelled = false;
    corrupt = true;
    await assert.rejects(download(), /verify/);
    assert.ok(events.includes('deleted'));
    assert.ok(!events.includes('alert'));
    corrupt = false;
    await download();
    assert.ok(events.includes('alert'));
    assert.ok(events.includes('saved'));
    assert.ok(!events.includes('expo-sharing'));
    if (!hasShare) {
      await assert.rejects(share(), /Download PDF/);
      assert.ok(!events.includes('expo-sharing'));
    } else {
      await share();
      assert.ok(events.includes('shared'));
    }
  }
  console.log('Passed startup and invoice actions', { hasFiles, hasShare });
}
(async () => {
  await test(false, false);
  await test(true, false);
  await test(true, true);
})();
