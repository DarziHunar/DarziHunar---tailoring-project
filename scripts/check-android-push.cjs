// Local only. No credentials are printed or sent to a server.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const mobile = path.join(__dirname, '..', 'mobile');
function check() {
  const config = require('../mobile/app.json').expo;
  const file = path.resolve(mobile, process.env.GOOGLE_SERVICES_JSON || 'google-services.json');
  assert(
    fs.existsSync(file),
    'Missing mobile/google-services.json. Download the Android client file from Firebase.',
  );
  let json;
  try {
    json = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    throw Error('Firebase client file is unreadable or invalid JSON.');
  }
  assert(
    json && !json.private_key && json.type !== 'service_account',
    'Never put a service account key in the app. Use the Firebase Android client file.',
  );
  const resolved = require('../mobile/app.config.js')({ config });
  const pkg = config.android.package;
  const client = json.client.find((item) => item.client_info?.android_client_info?.package_name === pkg);
  assert(
    json.project_info?.project_number &&
      json.project_info?.project_id &&
      client.client_info.mobilesdk_app_id &&
      client.api_key?.some((k) => k.current_key),
    'Incomplete Firebase configuration. Download the full Android client file.',
  );
  assert(
    resolved.extra.eas?.projectId &&
      resolved.extra.firebaseConfigured &&
      resolved.plugins.includes('expo-notifications'),
    'Check Expo project ID and notification plugin.',
  );
  console.log('Local Android config passed for', pkg);
  console.log(
    'Firebase project:',
    json.project_info.project_id,
    'Expo project:',
    resolved.extra.eas.projectId,
  );
  console.log(
    'Confirm the matching FCM V1 key in EAS. Remote credentials and delivery have not been tested.',
  );
}
try {
  check();
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
