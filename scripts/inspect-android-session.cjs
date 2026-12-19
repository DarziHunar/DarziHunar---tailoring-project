// Read-only diagnostic. Keep log text on the laptop and print counts, never message bodies.
const { execFileSync } = require('node:child_process');
const { android } = require('../mobile/app.json').expo;
function adb(...args) {
  return execFileSync('adb', args, {
    encoding: 'utf8',
    maxBuffer: 12 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}
const patterns = [
  /Text strings must be rendered within a <Text> component/i,
  /configured linking in multiple places/i,
  /multiple navigation containers consuming the shared imperative routing queue/i,
];
function counts(s) {
  return patterns.map((p) => s.split('\n').filter((line) => p.test(line)).length);
}
if (process.argv.includes('--self-test')) {
  require('node:assert/strict').deepEqual(
    counts(
      'No errors\nText strings must be rendered within a <Text> component.\nLooks like you have configured linking in multiple places.\nLooks like you have multiple navigation containers consuming the shared imperative routing queue.',
    ),
    [1, 1, 1],
  );
  console.log('Log parser passed');
} else {
  try {
    const id = android.package;
    const pids = adb('shell', 'pidof', id)
      .split(/\s+/)
      .filter((p) => /^\d+$/.test(p));
    if (!pids.length) throw Error('missing app');
    const activities = adb('shell', 'dumpsys', 'activity', 'activities')
      .split('\n')
      .filter((line) => line.includes(id) && line.includes('MainActivity') && line.includes('Hist #')).length;
    console.log('App processes:', pids.length, 'Activity history entries:', activities);
    for (const pid of pids) {
      const output = adb('logcat', '-d', '--pid=' + pid, 'ReactNativeJS:V', '*:S');
      const [text, linking, queue] = counts(output);
      console.log({ pid, hasReactNativeLogs: !!output, text, linking, queue });
      if (text || linking || queue || activities > 1) process.exitCode = 1;
      if (!output) console.log('No ReactNativeJS log buffer. Check the Metro terminal directly.');
    }
    console.log(
      'The buffer can include earlier interactions. Compare with a fresh launch and the Metro terminal.',
    );
  } catch {
    console.error(
      'Open the installed Android app and connect one authorised adb device. Set ANDROID_SERIAL if needed.',
    );
    process.exitCode = 2;
  }
}
