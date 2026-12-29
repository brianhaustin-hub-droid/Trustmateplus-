// POST /functions/v1/provider-availability-manage   (authenticated: provider owner or admin)
// Upserts one availability day for the provider's own profile.
import { preflight } from '../_shared/cors.ts';
import { errorResponse, hasEnv, json, notConfigured } from '../_shared/http.ts';
import { adminClient, requireUser } from '../_shared/supabase.ts';

Deno.serve(async (request) => {
  const pre = preflight(request);
  if (pre) return pre;
  if (request.method !== 'POST') return errorResponse(request, 405, 'METHOD_NOT_ALLOWED', 'Use POST.');
  if (!hasEnv('SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY')) return notConfigured(request, 'Supabase');

  const admin = adminClient();
  const caller = await requireUser(request, admin);
  if (!caller) return errorResponse(request, 401, 'UNAUTHENTICATED', 'Sign in first.');

  const body = await request.json().catch(() => null) as {
    providerId?: string;
    date?: string;
    status?: 'available' | 'unavailable';
    timeSlots?: string[];
  } | null;
  if (!body?.providerId || !body.date || !body.status) {
    return errorResponse(request, 400, 'INVALID_BODY', 'providerId, date and status are required.');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(body.date)) {
    return errorResponse(request, 400, 'INVALID_DATE', 'date must use YYYY-MM-DD.');
  }

  const isAdmin = caller.roles.includes('admin');
  const { data: provider } = await admin
    .from('provider_profiles')
    .select('id, owner_user_id')
    .eq('id', body.providerId)
    .maybeSingle();
  if (!provider) return errorResponse(request, 404, 'NOT_FOUND', 'Provider profile not found.');
  if (!isAdmin && provider.owner_user_id !== caller.user.id) {
    return errorResponse(request, 403, 'FORBIDDEN', 'Not your provider profile.');
  }

  const timeSlots = Array.isArray(body.timeSlots) ? body.timeSlots.map(String).slice(0, 12) : [];
  const { data, error } = await admin
    .from('provider_availability')
    .upsert(
      {
        provider_id: provider.id,
        date: body.date,
        status: body.status,
        time_slots: body.status === 'available' ? timeSlots : [],
      },
      { onConflict: 'provider_id,date' }
    )
    .select('id, provider_id, date, status, time_slots')
    .single();
  if (error || !data) return errorResponse(request, 500, 'DB_ERROR', 'Could not save availability.');

  return json(request, { ok: true, data });
});
