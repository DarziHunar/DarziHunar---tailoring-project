const fs = require('node:fs');
const path = require('node:path');

module.exports = ({ config }) => {
  const supplied = process.env.GOOGLE_SERVICES_JSON;
  const file = path.resolve(__dirname, supplied || 'google-services.json');
  const configured = !!supplied || fs.existsSync(file);
  if (configured) {
    const services = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (
      !services.client?.some(
        (c) => c.client_info?.android_client_info?.package_name === config.android.package,
      )
    )
      throw Error('Firebase Android client must match ' + config.android.package);
  }
  return {
    ...config,
    android: {
      ...config.android,
      ...(configured && { googleServicesFile: supplied || './google-services.json' }),
    },
    plugins: [...config.plugins, 'expo-notifications'],
    extra: { ...config.extra, firebaseConfigured: configured },
  };
};
