import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const platform = process.argv[2];
if (!['ios', 'android'].includes(platform) || process.argv.length !== 3) {
  console.error('Usage: node scripts/upload-native-config.mjs ios|android');
  process.exit(1);
}
const apiUrl = process.env.EXPO_PUBLIC_API_URL ?? process.env.EXPO_PUBLIC_API_BASE_URL ?? '';
const config = JSON.stringify({
  EXPO_PUBLIC_API_URL: apiUrl,
  EXPO_PUBLIC_API_BASE_URL: apiUrl,
  ...(process.env.EXPO_PUBLIC_MEDIA_BASE_URL ? { EXPO_PUBLIC_MEDIA_BASE_URL: process.env.EXPO_PUBLIC_MEDIA_BASE_URL } : {}),
  EXPO_PUBLIC_SAICOMMONS_API_URL: process.env.EXPO_PUBLIC_SAICOMMONS_API_URL ?? '',
  EXPO_PUBLIC_SAICOMMONS_API_KEY: process.env.EXPO_PUBLIC_SAICOMMONS_API_KEY ?? '',
  EXPO_PUBLIC_ENABLE_REVIEW_LOGIN: process.env.EXPO_PUBLIC_ENABLE_REVIEW_LOGIN ?? '',
  ...(process.env.EXPO_PUBLIC_ANDROID_SSO_SHA256 ? { EXPO_PUBLIC_ANDROID_SSO_SHA256: process.env.EXPO_PUBLIC_ANDROID_SSO_SHA256 } : {}),
});
const result = spawnSync('npx', [
  'eas-cli@latest', 'env:set', '--environment', 'production', '--scope', 'project',
  '--name', `SAIBHAJANSTUDIO_${platform.toUpperCase()}_APP_CONFIG`, '--value', config,
  '--visibility', 'secret', '--non-interactive',
], { cwd: fileURLToPath(new URL('../src/', import.meta.url)), stdio: 'inherit' });
if (result.error) {
  console.error(`Failed to upload ${platform} app configuration: ${result.error.message}`);
  process.exit(1);
}
if (result.signal || result.status !== 0) {
  console.error(`Failed to upload ${platform} app configuration${result.signal ? `: ${result.signal}` : ''}.`);
  process.exit(result.status || 1);
}
