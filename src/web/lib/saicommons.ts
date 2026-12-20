import { configureApi } from '@saicommons/drawer';

export type { Center as SaiCommonsCenter, User as SaiCommonsUser } from '@saicommons/drawer';

export const SAICOMMONS_API_BASE = (
  process.env.EXPO_PUBLIC_SAICOMMONS_API_URL || 'https://saicommons-api.s9veda.org'
).replace(/\/+$/, '');

export const SAICOMMONS_API_KEY = process.env.EXPO_PUBLIC_SAICOMMONS_API_KEY || '';

configureApi({
  baseUrl: SAICOMMONS_API_BASE,
  apiKey: SAICOMMONS_API_KEY,
});
