// POST /functions/v1/unlock-provider-contact   (verify_jwt = false)
// Access: authenticated customer (user JWT) OR guest with BOTH a valid
// server-issued guest session token (x-guest-session) AND the one-time paid
// unlock token (x-unlock-token). A guest session ID alone is never enough.
// Private contact details come only from provider_private_contacts, which has
// no anonymous read access. Contact details are released only after a verified
// successful payment and a matching contact_unlocks row.
import { preflight } from '../_shared/cors.ts';
import { errorResponse, hasEnv, json, notConfigured } from '../_shared/http.ts';
import { adminClient, requireUser } from '../_shared/supabase.ts';
import { hashToken, requireGuestSession, unlockToken } from '../_shared/guest.ts';

Deno.serve(async (request) => {
  const pre = preflight(request);
  if (pre) return pre;
  if (request.method !== 'POST') return errorResponse(request, 405, 'METHOD_NOT_ALLOWED', 'Use POST.');
  if (!hasEnv('SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY')) return notConfigured(request, 'Supabase');

  const body = await request.json().catch(() => null) as { providerId?: string } | null;
  if (!body?.providerId) return errorResponse(request, 400, 'INVALID_BODY', 'providerId is required.');

  const admin = adminClient();
  const caller = await requireUser(request, admin);

  let unlock: { id: string; channel: string; unlocked_at: string } | null = null;

  if (caller) {
    const { data } = await admin
      .from('contact_unlocks')
      .select('id, channel, unlocked_at, payments!inner(status)')
      .eq('provider_id', body.providerId)
      .eq('user_id', caller.user.id)
      .eq('payments.status', 'successful')
      .maybeSingle();
    unlock = data;
  } else {
    const guestSession = await requireGuestSession(request, admin);
    const presentedToken = unlockToken(request);
    if (!guestSession || !presentedToken) {
      return errorResponse(request, 401, 'UNLOCK_PROOF_REQUIRED', 'A guest session and paid unlock token are required.');
    }
    const tokenHash = await hashToken(presentedToken);
    const { data } = await admin
      .from('contact_unlocks')
      .select('id, channel, unlocked_at, payments!inner(status)')
      .eq('provider_id', body.providerId)
      .eq('guest_session_id', guestSession.id)
      .eq('unlock_token_hash', tokenHash)
      .eq('payments.status', 'successful')
      .maybeSingle();
    unlock = data ?? null;
  }

  if (!unlock) {
    return errorResponse(request, 402, 'PAYMENT_REQUIRED', 'A verified KES 100 payment is required before contact details are released.');
  }

  const { data: provider } = await admin
    .from('provider_profiles')
    .select('id, display_name, listing_status')
    .eq('id', body.providerId)
    .maybeSingle();
  if (!provider || provider.listing_status !== 'published') {
    return errorResponse(request, 404, 'NOT_FOUND', 'Provider not found.');
  }

  const { data: contacts } = await admin
    .from('provider_private_contacts')
    .select('phone_number, whatsapp_number, contact_visibility')
    .eq('provider_id', provider.id)
    .maybeSingle();

  // Hidden or admin-only contacts are never released by this endpoint.
  const releaseAllowed = contacts?.contact_visibility === 'paid_unlock';
  if (!releaseAllowed) {
    return json(request, {
      ok: true,
      data: {
        providerId: provider.id,
        displayName: provider.display_name,
        channel: unlock.channel,
        unlockedAt: unlock.unlocked_at,
        notice: 'Contact details for this provider are not available for direct release.',
      },
    });
  }

  return json(request, {
    ok: true,
    data: {
      providerId: provider.id,
      displayName: provider.display_name,
      whatsappNumber: contacts?.whatsapp_number || undefined,
      phoneNumber: contacts?.phone_number || undefined,
      channel: unlock.channel,
      unlockedAt: unlock.unlocked_at,
    },
  });
});
