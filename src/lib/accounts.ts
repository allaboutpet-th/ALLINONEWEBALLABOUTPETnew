import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';

/**
 * Accounts remembered on this device, for quick switching (like Facebook's account switcher).
 * Each keeps its latest refresh token; switching exchanges it for a fresh session, so no password is needed.
 * Kept in localStorage on this device only. "เอาออก" forgets an account here; it does not sign it out elsewhere.
 */
export interface SavedAccount { id: string; email: string; name: string; avatar: string | null; token: string; at: number }

const KEY = 'aap:accounts';
const read = (): SavedAccount[] => { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } };
const write = (a: SavedAccount[]) => { try { localStorage.setItem(KEY, JSON.stringify(a)); } catch { /* private mode */ } window.dispatchEvent(new Event(KEY)); };

export const savedAccounts = () => read().sort((a, b) => b.at - a.at);

/** Remember (or refresh) the signed-in account. Called on every sign-in and token refresh. */
export function rememberAccount(s: Session | null, profile?: { full_name?: string | null; nickname?: string | null; avatar_url?: string | null } | null) {
  if (!s?.user || !s.refresh_token) return;
  const list = read(), old = list.find((a) => a.id === s.user.id);
  const me: SavedAccount = {
    id: s.user.id, email: s.user.email ?? old?.email ?? '', token: s.refresh_token, at: Date.now(),
    name: profile?.nickname || profile?.full_name || old?.name || s.user.email?.split('@')[0] || '',
    avatar: profile?.avatar_url ?? old?.avatar ?? null,
  };
  write([me, ...list.filter((a) => a.id !== me.id)].slice(0, 8));
}

export function forgetAccount(id: string) { write(read().filter((a) => a.id !== id)); }

/** Switch to a remembered account. Returns an error message when its saved login no longer works (then it must sign in again). */
export async function switchAccount(id: string): Promise<string | null> {
  const a = read().find((x) => x.id === id);
  if (!a) return 'ไม่พบบัญชีนี้ในเครื่อง';
  // Leave the current account signed in for later: only this tab's session changes (scope local).
  const { data: cur } = await supabase.auth.getSession();
  if (cur.session) rememberAccount(cur.session);
  const { data, error } = await supabase.auth.refreshSession({ refresh_token: a.token });
  if (error || !data.session) {
    forgetAccount(id);
    // A failed refresh can drop the current session: put it back (its refresh token was never used).
    if (cur.session) await supabase.auth.setSession({ access_token: cur.session.access_token, refresh_token: cur.session.refresh_token }).catch(() => {});
    return 'บัญชีนี้ต้องเข้าสู่ระบบใหม่ (ลบออกจากรายการแล้ว)';
  }
  rememberAccount(data.session);
  return null;
}

/**
 * Go to the login screen to add another account, keeping the current one remembered and still valid.
 * Not supabase.auth.signOut: that revokes the session on the server, and the remembered login would stop working.
 * Only this browser's copy of the login is dropped, then the page reloads to the login screen.
 */
export async function addAccount() {
  const { data } = await supabase.auth.getSession();
  if (data.session) rememberAccount(data.session);
  for (const st of [localStorage, sessionStorage]) { try { st.removeItem('aap:auth'); } catch { /* private mode */ } }
  window.location.reload();
}

/** Sign out this account: forget it on this device too. */
export async function signOutAndForget() {
  const { data } = await supabase.auth.getSession();
  if (data.session) forgetAccount(data.session.user.id);
  await supabase.auth.signOut({ scope: 'local' });
}

export const ACCOUNTS_EVENT = KEY;
