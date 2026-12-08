const { spawnSync } = require('node:child_process');

if (process.env.EAS_BUILD !== 'true') {
  console.error('The EAS app configuration hook requires an EAS build.');
  process.exit(1);
}
if (process.env.EAS_BUILD_PROFILE !== 'production') process.exit(0);

const platform = process.env.EAS_BUILD_PLATFORM;
if (!['ios', 'android'].includes(platform)) {
  console.error('The EAS app configuration hook requires an iOS or Android build.');
  process.exit(1);
}
const name = `SAIBHAJANSTUDIO_${platform.toUpperCase()}_APP_CONFIG`;
let config;
try {
  config = JSON.parse(process.env[name] || '');
} catch {
  console.error(`${name} must contain the uploaded app configuration.`);
  process.exit(1);
}
const keys = [
  'EXPO_PUBLIC_API_URL',
];
if (!config || keys.some((key) => typeof config[key] !== 'string')) {
  console.error(`${name} contains invalid app configuration.`);
  process.exit(1);
}
for (const key of keys) {
  const result = spawnSync('set-env', [key, config[key]], { stdio: 'inherit' });
  if (result.error || result.signal || result.status !== 0) {
    console.error(`Failed to configure ${key}: ${result.error?.message || result.signal || `exit ${result.status}`}.`);
    process.exit(result.status || 1);
  }
}
