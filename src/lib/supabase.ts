import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

if (!supabaseUrl || !supabaseAnonKey) {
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

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    storage: adaptiveStorage,
    storageKey: 'aap:auth',
  },
});
