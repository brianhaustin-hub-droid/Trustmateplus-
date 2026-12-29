// Shared HTTP helpers for TrustMatePlus Edge Functions.
import { corsHeaders } from './cors.ts';

export function json(request: Request, body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(request), 'Content-Type': 'application/json' },
  });
}

export function errorResponse(
  request: Request,
  status: number,
  code: string,
  message: string
): Response {
  return json(request, { ok: false, error: { code, message } }, status);
}

export function notConfigured(request: Request, service: string): Response {
  return errorResponse(
    request,
    501,
    'SERVICE_NOT_CONFIGURED',
    `${service} is not configured yet. Add the backend secrets before enabling this endpoint.`
  );
}

export function requireEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing backend secret: ${name}`);
  return value;
}

export function hasEnv(...names: string[]): boolean {
  return names.every((name) => Boolean(Deno.env.get(name)));
}

export function bearerToken(request: Request): string | null {
  const header = request.headers.get('Authorization') ?? '';
  if (!header.toLowerCase().startsWith('bearer ')) return null;
  const token = header.slice(7).trim();
  return token || null;
}

// Guest credentials live in ./guest.ts (server-issued random tokens only).

export function clientIp(request: Request): string | null {
  return (
    request.headers.get('cf-connecting-ip') ??
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    null
  );
}
