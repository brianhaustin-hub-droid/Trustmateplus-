/**
 * Supabase browser client (public URL + publishable/anon key only).
 * Session persistence, refresh and "remember session" are handled here.
 * Never import service-role keys or server secrets into this file.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getSupabasePublicConfig } from '../config/runtime';

const AUTH_STORAGE_KEY = 'trustmateplus.auth.session';
const REMEMBER_KEY = 'trustmateplus_remember_session';

export function setRememberSession(remember: boolean): void {
  try {
    window.localStorage.setItem(REMEMBER_KEY, remember ? '1' : '0');
  } catch {
    // Ignore storage availability errors.
  }
}

function rememberSession(): boolean {
  try {
    return window.localStorage.getItem(REMEMBER_KEY) !== '0';
  } catch {
    return true;
  }
}

const authStorage = {
  getItem(key: string): string | null {
    try {
      if (rememberSession()) return window.localStorage.getItem(key);
      const fromSession = window.sessionStorage.getItem(key);
      if (fromSession) return fromSession;
      // A user may have signed in with "remember" unchecked in another tab.
      return null;
    } catch {
      return null;
    }
  },
  setItem(key: string, value: string): void {
    try {
      if (rememberSession()) {
        window.localStorage.setItem(key, value);
        window.sessionStorage.removeItem(key);
      } else {
        window.sessionStorage.setItem(key, value);
        window.localStorage.removeItem(key);
      }
    } catch {
      // Ignore storage availability errors.
    }
  },
  removeItem(key: string): void {
    try {
      window.localStorage.removeItem(key);
      window.sessionStorage.removeItem(key);
    } catch {
      // Ignore storage availability errors.
    }
  },
};

const config = getSupabasePublicConfig();

export const supabase: SupabaseClient | null =
  config.url && config.anonKey
    ? createClient(config.url, config.anonKey, {
        auth: {
          storage: authStorage,
          storageKey: AUTH_STORAGE_KEY,
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: false, // Callback code is exchanged explicitly for hash routing.
          flowType: 'pkce',
        },
      })
    : null;

export function isSupabaseConfigured(): boolean {
  return Boolean(supabase);
}
