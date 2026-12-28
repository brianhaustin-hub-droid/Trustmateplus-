import { AUTH_CONFIGURED, AUTH_UNAVAILABLE_MESSAGE } from '../config/runtime';

/**
 * Auth Service Layer
 * -----------------------------------------------------------------------------
 * All seeded demo accounts, hardcoded credentials, and local mock authentication
 * helpers have been removed for production cleanup.
 *
 * When a real authentication provider (e.g. Supabase Auth) is connected via a
 * secure backend, replace `getAuthServiceStatus()` and add verified sign-in,
 * registration, OAuth, and password recovery handlers backed by server-verified
 * sessions and RBAC claims. Never trust client-side localStorage for roles.
 */

export interface AuthServiceStatus {
  configured: boolean;
  message: string;
}

export function getAuthServiceStatus(): AuthServiceStatus {
  return {
    configured: AUTH_CONFIGURED,
    message: AUTH_UNAVAILABLE_MESSAGE,
  };
}
