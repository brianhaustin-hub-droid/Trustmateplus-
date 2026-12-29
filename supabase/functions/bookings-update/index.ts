// POST /functions/v1/bookings-update   (authenticated: customer, provider owner, admin)
// Updates a booking status or cancellation state. Guest updates are not allowed
// from this endpoint; guests use their booking reference through support.
import { preflight } from '../_shared/cors.ts';
import { errorResponse, hasEnv, json, notConfigured } from '../_shared/http.ts';
import { adminClient, requireUser, writeAuditLog } from '../_shared/supabase.ts';
import { clientIp } from '../_shared/http.ts';

Deno.serve(async (request) => {
  const pre = preflight(request);
  if (pre) return pre;
  if (request.method !== 'POST') return errorResponse(request, 405, 'METHOD_NOT_ALLOWED', 'Use POST.');
  if (!hasEnv('SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY')) return notConfigured(request, 'Supabase');

  const admin = adminClient();
  const caller = await requireUser(request, admin);
  if (!caller) return errorResponse(request, 401, 'UNAUTHENTICATED', 'Sign in first.');

  const body = await request.json().catch(() => null) as {
    bookingId?: string;
    status?: 'accepted' | 'declined' | 'completed' | 'cancelled';
    cancellationReason?: string;
  } | null;
  if (!body?.bookingId || !body.status) {
    return errorResponse(request, 400, 'INVALID_BODY', 'bookingId and status are required.');
  }

  const { data: booking } = await admin
    .from('bookings')
    .select('id, customer_user_id, provider_id, status')
    .eq('id', body.bookingId)
    .maybeSingle();
  if (!booking) return errorResponse(request, 404, 'NOT_FOUND', 'Booking not found.');

  const isAdmin = caller.roles.includes('admin');
  const isCustomer = booking.customer_user_id === caller.user.id;
  let isProvider = false;
  if (!isCustomer && !isAdmin) {
    const { data: provider } = await admin
      .from('provider_profiles')
      .select('owner_user_id')
      .eq('id', booking.provider_id)
      .maybeSingle();
    isProvider = provider?.owner_user_id === caller.user.id;
  }
  if (!isAdmin && !isCustomer && !isProvider) {
    return errorResponse(request, 403, 'FORBIDDEN', 'Not allowed to update this booking.');
  }
  if (isCustomer && !isAdmin && body.status !== 'cancelled') {
    return errorResponse(request, 403, 'FORBIDDEN', 'Customers can only cancel their own booking.');
  }
  if (isProvider && !isAdmin && !['accepted', 'declined', 'completed', 'cancelled'].includes(body.status)) {
    return errorResponse(request, 403, 'FORBIDDEN', 'Providers cannot set that booking status.');
  }
  // Validate sensible transitions: once completed/cancelled/declined, no further changes.
  if (['completed', 'cancelled', 'declined'].includes(booking.status) && booking.status !== body.status) {
    return errorResponse(request, 409, 'INVALID_TRANSITION', 'This booking can no longer change status.');
  }

  const now = new Date().toISOString();
  const update: Record<string, unknown> = { status: body.status };
  if (body.status === 'cancelled') {
    update.cancellation_status = 'cancelled';
    update.cancelled_at = now;
    update.cancellation_reason = body.cancellationReason?.trim() || null;
  }

  const { data: updated, error } = await admin
    .from('bookings')
    .update(update)
    .eq('id', booking.id)
    .select('*')
    .single();
  if (error || !updated) return errorResponse(request, 500, 'DB_ERROR', 'Could not update the booking.');

  if (isAdmin) {
    await writeAuditLog(admin, {
      actorUserId: caller.user.id,
      action: `booking.status_${body.status}`,
      entityType: 'booking',
      entityId: booking.id,
      before: { status: booking.status },
      after: { status: body.status },
      reason: body.cancellationReason?.trim() || null,
      ip: clientIp(request),
      userAgent: request.headers.get('user-agent'),
    });
  }

  return json(request, { ok: true, data: updated });
});
