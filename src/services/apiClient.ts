/**
 * TrustMatePlus — Edge Function client
 * -----------------------------------------------------------------------------
 * Calls Supabase Edge Functions with the caller's session (when signed in).
 * Only public frontend values are read here. Never add R2, Paystack or
 * service-role secrets to VITE_ variables: Vite exposes them to the browser.
 */

import type { ApiError, ApiResult, EdgeFunctionName } from './contracts';
import { getSupabasePublicConfig } from '../config/runtime';
import { supabase } from './supabase';

export interface BackendRuntimeConfig {
  supabaseUrl: string | null;
  supabaseAnonKey: string | null;
  apiBaseUrl: string | null;
}

function readEnv(key: string): string | null {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  const value = env?.[key];
  return value && value.trim() ? value.trim() : null;
}

export function getBackendRuntimeConfig(): BackendRuntimeConfig {
  const pub = getSupabasePublicConfig();
  return {
    supabaseUrl: readEnv('VITE_SUPABASE_URL') ?? pub.url,
    supabaseAnonKey: readEnv('VITE_SUPABASE_ANON_KEY') ?? pub.anonKey,
    apiBaseUrl: readEnv('VITE_API_BASE_URL'),
  };
}

export function isBackendConfigured(): boolean {
  const cfg = getBackendRuntimeConfig();
  return Boolean(cfg.supabaseUrl && cfg.supabaseAnonKey);
}

function asApiError(value: unknown, fallback: string): ApiError {
  if (typeof value === 'object' && value !== null) {
    const obj = value as { code?: unknown; message?: unknown };
    if (typeof obj.message === 'string' && obj.message.trim()) {
      return {
        code: typeof obj.code === 'string' ? obj.code : 'BACKEND_ERROR',
        message: obj.message,
      };
    }
  }
  return { code: 'BACKEND_ERROR', message: fallback };
}

/**
 * Invoke a Supabase Edge Function and unwrap the TrustMatePlus envelope
 * `{ ok: true, data }` / `{ ok: false, error }`. Never logs request bodies.
 */
export interface InvokeEdgeOptions {
  /** Extra request headers such as x-guest-session or x-unlock-token. */
  headers?: Record<string, string>;
}

export async function invokeEdgeFunction<T>(
  name: EdgeFunctionName,
  body: unknown,
  options: InvokeEdgeOptions = {}
): Promise<ApiResult<T>> {
  if (!isBackendConfigured() || !supabase) {
    return {
      ok: false,
      error: {
        code: 'BACKEND_NOT_CONFIGURED',
        message:
          'The TrustMatePlus backend is not connected yet. Configure Supabase and deploy the Edge Functions first.',
      },
    };
  }
  try {
    const { data, error } = await supabase.functions.invoke(name, {
      body: body as Record<string, unknown>,
      ...(options.headers ? { headers: options.headers } : {}),
    });
    if (error) {
      const context = (error as { context?: Response }).context;
      if (context && typeof context.json === 'function') {
        try {
          const parsed = await context.clone().json();
          return {
            ok: false,
            error: asApiError(parsed?.error ?? parsed, 'The server rejected the request. Please try again.'),
          };
        } catch {
          // Fall through to a generic error below.
        }
      }
      return {
        ok: false,
        error: {
          code: 'EDGE_FUNCTION_FAILED',
          message: 'The server could not complete the request. Please try again.',
        },
      };
    }
    if (data && typeof data === 'object' && 'ok' in (data as Record<string, unknown>)) {
      const envelope = data as { ok: boolean; data?: T; error?: unknown };
      if (envelope.ok) return { ok: true, data: envelope.data as T };
      return {
        ok: false,
        error: asApiError(envelope.error, 'The request was not completed. Please try again.'),
      };
    }
    return { ok: true, data: data as T };
  } catch {
    return {
      ok: false,
      error: {
        code: 'NETWORK_ERROR',
        message: 'Could not reach the TrustMatePlus backend. Check your connection and try again.',
      },
    };
  }
}

/** @deprecated Use invokeEdgeFunction. Kept for existing imports. */
export async function callEdgeFunction<T>(
  name: EdgeFunctionName,
  body: unknown,
  options: InvokeEdgeOptions = {}
): Promise<ApiResult<T>> {
  return invokeEdgeFunction<T>(name, body, options);
}
