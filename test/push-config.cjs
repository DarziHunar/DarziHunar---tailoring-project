const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const assert = require('node:assert/strict');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dh-check-'));
const file = path.join(dir, 'config.json');
function test(value, expected) {
  if (value) fs.writeFileSync(file, JSON.stringify(value));
  const result = require('node:child_process').spawnSync(
    process.execPath,
    [path.resolve(__dirname, '../scripts/check-android-push.cjs')],
    { env: { ...process.env, GOOGLE_SERVICES_JSON: file }, encoding: 'utf8' },
  );
  assert.equal(result.status, expected, result.stderr);
  assert(!String(result.stdout + result.stderr).includes('secret-placeholder'));
}
try {
  test(null, 1);
  test({ type: 'service_account', private_key: 'secret-placeholder' }, 1);
  const data = {
    project_info: { project_id: 'example', project_number: '123' },
    client: [
      {
        client_info: { mobilesdk_app_id: 'example', android_client_info: { package_name: 'wrong' } },
        api_key: [{ current_key: 'secret-placeholder' }],
      },
    ],
  };
  test(data, 1);
  data.client[0].client_info.android_client_info.package_name = 'com.tailoringproject.mobile';
  test(data, 0);
  console.log('Android client preflight tests passed');
} finally {
  fs.rmSync(dir, { recursive: true });
}
