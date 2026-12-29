// POST /functions/v1/bookings-create
// Access: GUEST (x-guest-session) or authenticated customer (verify_jwt = false).
// Creates a real pending booking request. No fake confirmations are returned.
import { preflight } from '../_shared/cors.ts';
import { errorResponse, hasEnv, json, notConfigured } from '../_shared/http.ts';
import { adminClient, requireUser } from '../_shared/supabase.ts';
import { requireGuestSession } from '../_shared/guest.ts';

Deno.serve(async (request) => {
  const pre = preflight(request);
  if (pre) return pre;
  if (request.method !== 'POST') return errorResponse(request, 405, 'METHOD_NOT_ALLOWED', 'Use POST.');
  if (!hasEnv('SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY')) return notConfigured(request, 'Supabase');

  const body = await request.json().catch(() => null) as {
    providerId?: string;
    categoryId?: string;
    date?: string;
    timeSlot?: string;
    durationHours?: number;
    city?: string;
    venueNote?: string;
    message?: string;
    guestName?: string;
    guestEmail?: string;
    guestPhone?: string;
  } | null;
  if (!body?.providerId || !body.date || !body.timeSlot || !body.durationHours) {
    return errorResponse(request, 400, 'INVALID_BODY', 'providerId, date, timeSlot and durationHours are required.');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(body.date)) {
    return errorResponse(request, 400, 'INVALID_DATE', 'date must use YYYY-MM-DD.');
  }

  const admin = adminClient();
  const caller = await requireUser(request, admin);
  const guestSession = caller ? null : await requireGuestSession(request, admin);
  const sessionId = guestSession?.id ?? null;
  if (!caller && !sessionId) {
    return errorResponse(request, 401, 'GUEST_SESSION_REQUIRED', 'Sign in or create a valid guest session first.');
  }
  if (!caller && (!body.guestName || !body.guestEmail)) {
    return errorResponse(request, 400, 'GUEST_DETAILS_REQUIRED', 'Guest name and email are required.');
  }

  const { data: provider } = await admin
    .from('provider_profiles')
    .select('id, display_name, hourly_rate_kes, listing_status, owner_user_id, city')
    .eq('id', body.providerId)
    .maybeSingle();
  if (!provider || provider.listing_status !== 'published') {
    return errorResponse(request, 404, 'PROVIDER_NOT_FOUND', 'Published provider not found.');
  }

  const duration = Math.min(24, Math.max(1, Number(body.durationHours) || 1));
  const totalMinor = Math.round(Number(provider.hourly_rate_kes) * duration * 100);

  const { data: booking, error } = await admin
    .from('bookings')
    .insert({
      customer_user_id: caller?.user.id ?? null,
      guest_session_id: caller ? null : sessionId,
      customer_name: caller?.user.user_metadata?.full_name ?? body.guestName ?? '',
      guest_email: caller ? caller.user.email ?? null : body.guestEmail?.trim().toLowerCase() ?? null,
      guest_phone: caller ? null : body.guestPhone?.trim() ?? null,
      provider_id: provider.id,
      category_id: body.categoryId || null,
      requested_date: body.date,
      requested_time_slot: body.timeSlot,
      duration_hours: duration,
      city: body.city?.trim() || provider.city,
      venue_note: body.venueNote?.trim() ?? '',
      message: body.message?.trim() ?? '',
      total_amount_minor: totalMinor,
      status: 'pending',
      cancellation_status: 'none',
    })
    .select('*')
    .single();
  if (error || !booking) return errorResponse(request, 500, 'DB_ERROR', 'Could not create the booking request.');

  if (provider.owner_user_id) {
    const { data: existingNotification } = await admin
      .from('notifications')
      .select('id')
      .eq('user_id', provider.owner_user_id)
      .eq('title', 'New booking request')
      .eq('message', `${body.date} at ${body.timeSlot}`)
      .eq('link', '/dashboard/provider')
      .maybeSingle();
    if (!existingNotification) {
      await admin.from('notifications').insert({
        user_id: provider.owner_user_id,
        title: 'New booking request',
        message: `${body.date} at ${body.timeSlot}`,
        link: '/dashboard/provider',
      });
    }
  }

  return json(request, { ok: true, data: booking });
});
