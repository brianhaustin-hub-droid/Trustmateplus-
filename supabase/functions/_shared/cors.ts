// Shared CORS helper. Only TrustMatePlus website origins are allowed.
// Values come from backend secrets APP_ORIGINS / APP_DEV_ORIGIN.

function allowedOrigins(): string[] {
  const list = (Deno.env.get('APP_ORIGINS') ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  // Localhost is allowed only when APP_DEV_ORIGIN is explicitly configured.
  const devOrigin = Deno.env.get('APP_DEV_ORIGIN');
  if (devOrigin) list.push(devOrigin.trim());
  return list;
}

export function corsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get('Origin') ?? '';
  const allowed = allowedOrigins();
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-guest-session, x-unlock-token',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin',
  };
  if (origin && allowed.includes(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  return headers;
}

export function preflight(request: Request): Response | null {
  if (request.method !== 'OPTIONS') return null;
  // 204 responses must have no body.
  return new Response(null, { status: 204, headers: corsHeaders(request) });
}
