import { createClient } from '@supabase/supabase-js';

// The project URL and the publishable (anon) key are public by design: they are also in .env.example and sent to every browser.
// The fallback keeps the app working where no .env can be set (e.g. a fresh Bolt import).
export const SUPABASE_URL = ((import.meta.env.VITE_SUPABASE_URL as string | undefined) || 'https://mgrwskfcykcpyvxhildr.supabase.co');
export const SUPABASE_ANON_KEY = ((import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1ncndza2ZjeWtjcHl2eGhpbGRyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTg0MDk2MzYsImV4cCI6MjExMzk4NTYzNn0.wpl3l2dhxVf9JdCMQwUagU7lB9AjsDQ0PM8ncGvH5vo');

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  throw new Error('Missing Supabase environment variables. Check .env for VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.');
}

export const REMEMBER_KEY = 'aap:remember_session';

const adaptiveStorage = {
  getItem(key: string): string | null {
    if (localStorage.getItem(REMEMBER_KEY) === 'session') {
      return sessionStorage.getItem(key);
    }
    return localStorage.getItem(key);
  },
  setItem(key: string, value: string): void {
    if (localStorage.getItem(REMEMBER_KEY) === 'session') {
      sessionStorage.setItem(key, value);
    } else {
      localStorage.setItem(key, value);
    }
  },
  removeItem(key: string): void {
    if (localStorage.getItem(REMEMBER_KEY) === 'session') {
      sessionStorage.removeItem(key);
    } else {
      localStorage.removeItem(key);
    }
  },
};

/** Our own backend on Cloudflare (cloudflare/staff) instead of Supabase. */
export const ON_CLOUDFLARE = !/\.supabase\.co\/?$/.test(SUPABASE_URL);

/** On Cloudflare the browser does the slow password hashing and the password itself never leaves it (see "signing in" in cloudflare/staff/src/worker.js). */
export async function passwordProof(password: string, email?: string): Promise<string> {
  const { default: bcrypt } = await import('bcryptjs');
  if (email === undefined) return bcrypt.hash(password, 10);
  const r = await fetch(`${SUPABASE_URL}/auth/v1/salt`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) });
  const { salt } = await r.json() as { salt?: string };
  return salt ? bcrypt.hash(password, salt) : '';
}
const cloudflareFetch: typeof fetch = async (input, init) => {
  const url = String(input);
  if (typeof init?.body === 'string' && /\/auth\/v1\/(token\?grant_type=password|signup|user)/.test(url)) {
    const { password, ...body } = JSON.parse(init.body) as { password?: string; email?: string };
    if (password) return fetch(input, { ...init, body: JSON.stringify({ ...body, proof: await passwordProof(password, url.includes('/token') ? body.email ?? '' : undefined) }) });
  }
  // Pictures go as they are: a form would have to be taken apart by the server.
  const file = init?.body instanceof FormData ? init.body.get('') : null;
  if (file instanceof Blob) { const headers = new Headers(init?.headers); headers.set('Content-Type', file.type); return fetch(input, { ...init, headers, body: file }); }
  return fetch(input, init);
};

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  ...(ON_CLOUDFLARE && { global: { fetch: cloudflareFetch } }),
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    storage: adaptiveStorage,
    storageKey: 'aap:auth',
  },
});
