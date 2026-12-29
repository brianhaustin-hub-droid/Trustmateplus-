// POST /functions/v1/provider-profile-manage   (authenticated: provider owner or admin)
// Providers edit only their own authorized profile. Admin-only fields
// (verification, listing status, ownership, consent) are rejected here.
import { preflight } from '../_shared/cors.ts';
import { errorResponse, hasEnv, json, notConfigured } from '../_shared/http.ts';
import { adminClient, requireUser, writeAuditLog } from '../_shared/supabase.ts';

const OWNER_EDITABLE_FIELDS = [
  'display_name',
  'city',
  'neighborhood',
  'county_id',
  'town_id',
  'neighbourhood_id',
  'public_map_enabled',
  'public_map_latitude',
  'public_map_longitude',
  'location_precision',
  'tagline',
  'description',
  'experience',
  'interests',
  'languages',
  'hourly_rate_kes',
  'event_rate_kes',
  'avatar_url',
  'availability_label',
  'is_available_now',
] as const;
// consent_status, verification_status, listing_status, ownership and consent
// timestamps are administrator-controlled (also guarded by a DB trigger).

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
    updates?: Record<string, unknown>;
    contacts?: {
      phoneNumber?: string;
      whatsappNumber?: string;
      legalNamePrivate?: string;
      emailPrivate?: string;
    };
  } | null;
  if (!body?.providerId || (!body.updates && !body.contacts)) {
    return errorResponse(request, 400, 'INVALID_BODY', 'providerId and updates or contacts are required.');
  }
  const rawUpdates = body.updates ?? {};

  const isAdmin = caller.roles.includes('admin');
  const { data: provider } = await admin
    .from('provider_profiles')
    .select('id, owner_user_id, listing_status')
    .eq('id', body.providerId)
    .maybeSingle();
  if (!provider) return errorResponse(request, 404, 'NOT_FOUND', 'Provider profile not found.');
  if (!isAdmin && provider.owner_user_id !== caller.user.id) {
    return errorResponse(request, 403, 'FORBIDDEN', 'Not your provider profile.');
  }

  const allowed: readonly string[] = isAdmin ? Object.keys(rawUpdates) : OWNER_EDITABLE_FIELDS;
  const updates: Record<string, unknown> = {};
  for (const key of Object.keys(rawUpdates)) {
    if (allowed.includes(key)) updates[key] = rawUpdates[key];
  }
  const contactUpdate: Record<string, unknown> = {};
  if (body.contacts) {
    if (body.contacts.phoneNumber !== undefined) contactUpdate.phone_number = String(body.contacts.phoneNumber).trim();
    if (body.contacts.whatsappNumber !== undefined) contactUpdate.whatsapp_number = String(body.contacts.whatsappNumber).trim();
    if (isAdmin && body.contacts.legalNamePrivate !== undefined) contactUpdate.legal_name_private = String(body.contacts.legalNamePrivate).trim();
    if (isAdmin && body.contacts.emailPrivate !== undefined) contactUpdate.email_private = String(body.contacts.emailPrivate).trim().toLowerCase();
  }
  if (Object.keys(updates).length === 0 && Object.keys(contactUpdate).length === 0) {
    return errorResponse(request, 400, 'NO_ALLOWED_FIELDS', 'No editable fields were provided.');
  }

  let updated: { id: string; listing_status: string; verification_status: string; updated_at: string } | null = null;
  if (Object.keys(updates).length > 0) {
    const { data, error } = await admin
      .from('provider_profiles')
      .update(updates)
      .eq('id', provider.id)
      .select('id, listing_status, verification_status, updated_at')
      .single();
    if (error || !data) return errorResponse(request, 500, 'DB_ERROR', 'Could not update the profile.');
    updated = data;
  } else {
    const { data } = await admin
      .from('provider_profiles')
      .select('id, listing_status, verification_status, updated_at')
      .eq('id', provider.id)
      .single();
    updated = data;
  }

  if (Object.keys(contactUpdate).length > 0) {
    // Private contacts live in a separate protected table (no anonymous read).
    // Contact visibility stays 'paid_unlock' unless an admin changes it directly.
    const { error: contactError } = await admin
      .from('provider_private_contacts')
      .upsert({ provider_id: provider.id, ...contactUpdate }, { onConflict: 'provider_id' });
    if (contactError) return errorResponse(request, 500, 'DB_ERROR', 'Could not update private contact details.');
  }

  if (isAdmin) {
    await writeAuditLog(admin, {
      actorUserId: caller.user.id,
      action: 'provider_profile.update',
      entityType: 'provider_profile',
      entityId: provider.id,
      after: { ...updates, privateContactFieldsChanged: Object.keys(contactUpdate) },
    });
  }

  return json(request, { ok: true, data: updated });
});
