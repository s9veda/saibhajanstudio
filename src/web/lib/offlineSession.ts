import { kvStorage } from './kvStorage';
import type { SingerUser } from './singers';

// The account last confirmed by Sai Commons, so it stays signed in without a connection.
const KEY = 'sai-bhajans:session-user:v1';

export async function saveSessionUser(user: SingerUser | null): Promise<void> {
  try {
    if (user) await kvStorage.setItem(KEY, JSON.stringify(user));
    else await kvStorage.removeItem(KEY);
  } catch {
    // Without storage the account is only remembered while the app is open.
  }
}

export async function readSessionUser(): Promise<SingerUser | null> {
  try {
    const raw = await kvStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as SingerUser) : null;
  } catch {
    return null;
  }
}
