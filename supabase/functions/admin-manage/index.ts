// POST /functions/v1/admin-manage   (authenticated: ADMIN ONLY)
// Single admin gateway for administrative actions. Every write is audited.
// Identity actions call Supabase Auth Admin API with the service role key.
// Passwords are never logged, returned or stored in application tables.
import { preflight } from '../_shared/cors.ts';
import { clientIp, errorResponse, hasEnv, json, notConfigured } from '../_shared/http.ts';
import { adminClient, requireAdmin, writeAuditLog } from '../_shared/supabase.ts';
import { verifyPaystackTransaction } from '../_shared/paystack.ts';
import { finalizePaymentFromGateway } from '../_shared/payments.ts';
import {
  isAdminRoles,
  parseAuditFilters,
  parsePaymentFilters,
  parseUnlockFilters,
  parseWebhookFilters,
  stripForbiddenAdminKeys,
} from '../_shared/paymentAdmin.ts';
import { planPaymentReconciliation } from '../_shared/paymentReconcile.ts';
import {
  firstDisplayName,
  isUuid,
  isValidEmail,
  isValidUsername,
  normalizePhoneE164,
  normalizeUsername,
  passwordPolicyError,
  sha256Hex,
} from '../_shared/auth.ts';

const BAN_DURATION = '876000h';
const APPLICATION_STATUSES = ['pending_review', 'approved', 'rejected', 'more_info_required', 'archived'];
const WEEKDAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const APPLICATION_EDITABLE_COLUMNS = [
  'full_name', 'display_name', 'phone_private', 'whatsapp_private', 'email',
  'county_id', 'town_id', 'neighbourhood_id', 'city', 'neighborhood',
  'short_bio', 'description', 'interests', 'languages',
  'hourly_rate_kes', 'event_rate_kes', 'daily_rate_kes',
  'minimum_booking_duration', 'additional_rates', 'available_days',
  'available_hours', 'preferred_booking_arrangements', 'availability_notes',
  'admin_notes', 'internal_notes',
] as const;
const PROVIDER_EDITABLE_COLUMNS = [
  'display_name', 'city', 'neighborhood', 'county_id', 'town_id', 'neighbourhood_id',
  'public_map_enabled', 'public_map_latitude', 'public_map_longitude', 'location_precision',
  'tagline', 'description', 'experience', 'interests', 'languages',
  'hourly_rate_kes', 'event_rate_kes', 'daily_rate_kes', 'minimum_booking_duration',
  'additional_rates', 'available_days', 'available_hours',
  'preferred_booking_arrangements', 'availability_label', 'is_available_now',
  'response_time_label', 'short_bio',
] as const;

function cleanText(value: unknown, max: number): string {
  return String(value ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, max);
}

function cleanStringArray(value: unknown, maxItems: number, maxLength: number): string[] {
  let items: unknown[] = [];
  if (Array.isArray(value)) items = value;
  else if (typeof value === 'string') items = value.split(',');
  const out: string[] = [];
  for (const item of items) {
    const text = cleanText(item, maxLength);
    if (text && !out.some((existing) => existing.toLowerCase() === text.toLowerCase())) out.push(text);
    if (out.length >= maxItems) break;
  }
  return out;
}

function cleanAdditionalRates(value: unknown): Array<{ label: string; amountKes: number }> {
  const out: Array<{ label: string; amountKes: number }> = [];
  if (!Array.isArray(value)) return out;
  for (const item of value.slice(0, 10)) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const label = cleanText(row.label, 80);
    const amount = Number(row.amountKes);
    if (label && Number.isFinite(amount) && amount >= 0 && amount <= 2000000) {
      out.push({ label, amountKes: Math.round(amount * 100) / 100 });
    }
  }
  return out;
}

function rolePriority(roles: string[]): string {
  if (roles.includes('admin')) return 'admin';
  if (roles.includes('provider')) return 'provider';
  return 'customer';
}

Deno.serve(async (request) => {
  const pre = preflight(request);
  if (pre) return pre;
  if (request.method !== 'POST') return errorResponse(request, 405, 'METHOD_NOT_ALLOWED', 'Use POST.');
  if (!hasEnv('SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY')) return notConfigured(request, 'Supabase');

  const admin = adminClient();
  const caller = await requireAdmin(request, admin);
  if (!caller || !isAdminRoles(caller.roles)) {
    return errorResponse(request, 403, 'FORBIDDEN', 'Administrator access required.');
  }

  const body = await request.json().catch(() => null) as {
    action?: string;
    payload?: Record<string, unknown>;
  } | null;
  if (!body?.action) return errorResponse(request, 400, 'INVALID_BODY', 'action is required.');
  const payload = body.payload ?? {};
  const ip = clientIp(request);
  const userAgent = request.headers.get('user-agent');

  const revokeSessions = async (userId: string): Promise<number | null> => {
    const { data, error } = await admin.rpc('admin_revoke_user_sessions', { p_user_id: userId });
    if (error) return null;
    return typeof data === 'number' ? data : 0;
  };

  const setBan = async (userId: string, banned: boolean): Promise<boolean> => {
    const { error } = await admin.auth.admin.updateUserById(userId, {
      ban_duration: banned ? BAN_DURATION : 'none',
    });
    return !error;
  };

  // Safe payment control state. Never returns secret values, only booleans.
  const paymentSettingsPayload = async () => {
    const { data, error } = await admin
      .from('platform_settings')
      .select('live_checkout_enabled, contact_unlock_fee_kes, live_checkout_note, updated_at, updated_by')
      .eq('id', true)
      .maybeSingle();
    if (error || !data) return null;
    const paystackSecretConfigured = hasEnv('PAYSTACK_SECRET_KEY');
    // Paystack signs webhooks with the secret key (X-Paystack-Signature); there
    // is no separate webhook signing secret to configure in the Paystack
    // dashboard. New checkout only needs the Paystack secret key.
    const missingSecrets: string[] = [];
    if (!paystackSecretConfigured) missingSecrets.push('PAYSTACK_SECRET_KEY');
    const configured = missingSecrets.length === 0;
    const checkoutEnabled = data.live_checkout_enabled === true;
    const status = !configured ? 'blocked' : checkoutEnabled ? 'enabled' : 'disabled';
    let webhookUrl: string | null = null;
    try {
      const supabaseUrl = Deno.env.get('SUPABASE_URL');
      if (supabaseUrl) webhookUrl = `${new URL(supabaseUrl).origin}/functions/v1/paystack-webhook`;
    } catch {
      webhookUrl = null;
    }
    return {
      checkoutEnabled,
      status,
      paystackSecretConfigured,
      missingSecrets,
      feeKes: Number(data.contact_unlock_fee_kes ?? 0),
      feeMinor: Number(data.contact_unlock_fee_kes ?? 0) * 100,
      currency: 'KES',
      checkoutNote: data.live_checkout_note ?? null,
      webhookUrl,
      updatedAt: data.updated_at ?? null,
      updatedBy: data.updated_by ?? null,
    };
  };

  switch (body.action) {
    case 'create_provider': {
      // Admin-managed profiles do not require a provider login account.
      // Consent must be recorded and verification defaults to unverified.
      if (payload.consentConfirmed !== true) {
        return errorResponse(request, 400, 'CONSENT_REQUIRED', 'Recorded provider consent is required.');
      }
      const displayName = cleanText(payload.displayName, 80);
      const fullNamePrivate = cleanText(payload.fullNamePrivate, 120);
      if (displayName.length < 2) {
        return errorResponse(request, 400, 'INVALID_NAME', 'Enter the public display name.');
      }
      if (fullNamePrivate.length < 2) {
        return errorResponse(request, 400, 'INVALID_NAME', 'Enter the provider full legal name.');
      }
      const emailPrivate = cleanText(payload.emailPrivate, 254).toLowerCase();
      if (emailPrivate && !isValidEmail(emailPrivate)) {
        return errorResponse(request, 400, 'INVALID_EMAIL', 'Enter a valid email address or leave it blank.');
      }
      const phoneRaw = cleanText(payload.phonePrivate, 40);
      const phone = phoneRaw ? normalizePhoneE164(phoneRaw) : '';
      if (phoneRaw && !phone) {
        return errorResponse(request, 400, 'INVALID_PHONE', 'Enter a valid phone number or leave it blank.');
      }
      const whatsappRaw = cleanText(payload.whatsappPrivate, 40);
      const whatsapp = whatsappRaw ? normalizePhoneE164(whatsappRaw) : (phone || '');
      if (whatsappRaw && !whatsapp) {
        return errorResponse(request, 400, 'INVALID_WHATSAPP', 'Enter a valid WhatsApp number or leave it blank.');
      }
      const requestedListing = String(payload.listingStatus ?? (payload.publishImmediately === true ? 'published' : 'unpublished'));
      const listingStatus = ['published', 'unpublished', 'draft', 'suspended'].includes(requestedListing)
        ? requestedListing
        : 'unpublished';
      const hourlyRate = Number(payload.hourlyRateKes);
      const eventRate = Number(payload.eventRateKes);
      const dailyRate = Number(payload.dailyRateKes);
      if ((Number.isFinite(hourlyRate) && hourlyRate < 0) || (Number.isFinite(eventRate) && eventRate < 0) || (Number.isFinite(dailyRate) && dailyRate < 0)) {
        return errorResponse(request, 400, 'INVALID_RATE', 'Rates cannot be negative.');
      }

      const { data, error } = await admin
        .from('provider_profiles')
        .insert({
          owner_user_id: null,
          managed_by_admin: true,
          ownership_type: 'administrator_managed',
          claim_status: 'unclaimed',
          consent_status: 'granted',
          consent_recorded_at: new Date().toISOString(),
          consent_recorded_by: caller.user.id,
          display_name: displayName,
          city: cleanText(payload.city, 120),
          neighborhood: payload.neighborhood ? cleanText(payload.neighborhood, 120) : null,
          county_id: payload.countyId ? String(payload.countyId) : null,
          town_id: payload.townId ? String(payload.townId) : null,
          neighbourhood_id: payload.neighbourhoodId ? String(payload.neighbourhoodId) : null,
          public_map_enabled: payload.publicMapEnabled === true,
          public_map_latitude: typeof payload.publicMapLatitude === 'number' ? payload.publicMapLatitude : null,
          public_map_longitude: typeof payload.publicMapLongitude === 'number' ? payload.publicMapLongitude : null,
          location_precision: ['neighbourhood', 'town', 'county'].includes(String(payload.locationPrecision))
            ? String(payload.locationPrecision)
            : 'town',
          tagline: cleanText(payload.tagline, 160),
          short_bio: cleanText(payload.shortBio, 600),
          description: cleanText(payload.description, 3000),
          experience: cleanText(payload.experience, 500),
          interests: cleanStringArray(payload.interests, 15, 60),
          languages: cleanStringArray(payload.languages, 10, 40),
          hourly_rate_kes: Number.isFinite(hourlyRate) ? Math.max(0, hourlyRate) : 0,
          event_rate_kes: Number.isFinite(eventRate) ? Math.max(0, eventRate) : 0,
          daily_rate_kes: Number.isFinite(dailyRate) ? Math.max(0, dailyRate) : 0,
          minimum_booking_duration: cleanText(payload.minimumBookingDuration, 80),
          additional_rates: cleanAdditionalRates(payload.additionalRates),
          available_days: cleanStringArray(payload.availableDays, 7, 12)
            .map((d) => d.toLowerCase())
            .filter((d) => WEEKDAYS.includes(d)),
          available_hours: cleanText(payload.availableHours, 200),
          preferred_booking_arrangements: cleanText(payload.preferredBookingArrangements, 500),
          availability_label: ['Available this week', 'Limited availability', 'By request'].includes(String(payload.availabilityLabel))
            ? String(payload.availabilityLabel)
            : 'By request',
          is_available_now: payload.isAvailableNow === true,
          verification_status: 'unverified',
          listing_status: listingStatus,
          application_status: 'approved',
          created_by: caller.user.id,
        })
        .select('*')
        .single();
      if (error || !data) return errorResponse(request, 500, 'DB_ERROR', 'Could not create provider profile.');
      const { error: contactError } = await admin.from('provider_private_contacts').upsert({
        provider_id: data.id,
        legal_name_private: fullNamePrivate,
        email_private: emailPrivate,
        phone_number: phone || '',
        whatsapp_number: whatsapp || '',
        contact_visibility: 'paid_unlock',
      }, { onConflict: 'provider_id' });
      if (contactError) {
        await admin.from('provider_profiles').delete().eq('id', data.id);
        return errorResponse(request, 500, 'DB_ERROR', 'Could not save private contact details.');
      }
      const categoryIds = Array.isArray(payload.categoryIds)
        ? payload.categoryIds.map((v) => String(v)).filter(isUuid).slice(0, 6)
        : [];
      if (categoryIds.length > 0) {
        const { error: catError } = await admin.from('provider_profile_categories').insert(
          categoryIds.map((categoryId) => ({ provider_id: data.id, category_id: categoryId }))
        );
        if (catError) {
          await admin.from('provider_profiles').delete().eq('id', data.id);
          return errorResponse(request, 400, 'INVALID_CATEGORY', 'Select valid service categories.');
        }
      }
      await writeAuditLog(admin, {
        actorUserId: caller.user.id,
        action: 'provider_profile.admin_create',
        entityType: 'provider_profile',
        entityId: data.id,
        after: { displayName: data.display_name, listingStatus: data.listing_status, loginCreated: false, ownership: 'administrator_managed' },
        ip,
        userAgent,
      });
      return json(request, { ok: true, data });
    }

    case 'list_users': {
      const [{ data: profiles, error: profilesError }, { data: roleRows }, { data: identities }, { data: providers }] =
        await Promise.all([
          admin
            .from('profiles')
            .select('id, full_name, display_name, email, username, status, auth_method, auth_provider, must_change_password, linked_provider_id, deactivation_requested_at, created_at')
            .order('created_at', { ascending: false })
            .limit(500),
          admin.from('user_roles').select('user_id, role'),
          admin
            .from('provider_login_identities')
            .select('user_id, phone_verified, phone_verification_method, phone_verified_at'),
          admin.from('provider_profiles').select('id, display_name, city, owner_user_id').limit(500),
        ]);
      if (profilesError) return errorResponse(request, 500, 'DB_ERROR', 'Could not list users.');

      const rolesByUser = new Map<string, string[]>();
      for (const row of roleRows ?? []) {
        const list = rolesByUser.get(row.user_id as string) ?? [];
        list.push(row.role as string);
        rolesByUser.set(row.user_id as string, list);
      }
      const identityByUser = new Map(
        (identities ?? []).map((row) => [row.user_id as string, row])
      );
      const providerById = new Map(
        (providers ?? []).map((row) => [row.id as string, row])
      );

      const search = String(payload.search ?? '').trim().toLowerCase();
      const users = (profiles ?? []).map((p) => {
        const roles = rolesByUser.get(p.id as string) ?? [];
        const identity = identityByUser.get(p.id as string);
        const provider = p.linked_provider_id
          ? providerById.get(p.linked_provider_id as string)
          : null;
        return {
          id: p.id as string,
          full_name: (p.full_name as string) ?? '',
          display_name: (p.display_name as string) ?? '',
          email: (p.email as string) ?? '',
          username: (p.username as string) ?? null,
          role: rolePriority(roles),
          roles,
          status: p.status as string,
          auth_method: p.auth_method as string,
          auth_provider: p.auth_provider as string,
          must_change_password: Boolean(p.must_change_password),
          linked_provider_id: (p.linked_provider_id as string) ?? null,
          linked_provider_name: provider ? (provider.display_name as string) : null,
          linked_provider_city: provider ? (provider.city as string) : null,
          deactivation_requested_at: (p.deactivation_requested_at as string) ?? null,
          created_at: p.created_at as string,
          phone_verified: identity ? Boolean(identity.phone_verified) : null,
          phone_verification_method: identity ? (identity.phone_verification_method as string) ?? null : null,
          phone_verified_at: identity ? (identity.phone_verified_at as string) ?? null : null,
          is_self: p.id === caller.user.id,
        };
      }).filter((u) => {
        if (!search) return true;
        const haystack = [
          u.full_name,
          u.display_name,
          u.username ?? '',
          u.email,
          u.linked_provider_name ?? '',
          u.role,
          u.status,
        ].join(' ').toLowerCase();
        return haystack.includes(search);
      });

      return json(request, { ok: true, data: { users } });
    }

    case 'list_providers': {
      const { data: providers, error } = await admin
        .from('provider_profiles')
        .select('*')
        .order('updated_at', { ascending: false })
        .limit(500);
      if (error) return errorResponse(request, 500, 'DB_ERROR', 'Could not list provider profiles.');
      const ids = (providers ?? []).map((p) => p.id as string);
      const [{ data: contacts }, { data: profileCats }, { data: categories }] = await Promise.all([
        ids.length
          ? admin.from('provider_private_contacts').select('*').in('provider_id', ids)
          : Promise.resolve({ data: [] }),
        ids.length
          ? admin.from('provider_profile_categories').select('provider_id, category_id').in('provider_id', ids)
          : Promise.resolve({ data: [] }),
        admin.from('categories').select('id, name, slug'),
      ]);
      const contactByProvider = new Map((contacts ?? []).map((c) => [c.provider_id as string, c]));
      const categoriesByProvider = new Map<string, string[]>();
      for (const row of profileCats ?? []) {
        const list = categoriesByProvider.get(row.provider_id as string) ?? [];
        list.push(row.category_id as string);
        categoriesByProvider.set(row.provider_id as string, list);
      }
      const withExtras = (providers ?? []).map((p) => ({
        ...p,
        category_ids: categoriesByProvider.get(p.id as string) ?? [],
        private_contact: contactByProvider.get(p.id as string) ?? null,
      }));
      return json(request, { ok: true, data: { providers: withExtras, categories: categories ?? [] } });
    }

    case 'list_applications': {
      const statusFilter = String(payload.status ?? '');
      let query = admin
        .from('provider_applications')
        .select('*')
        .order('submitted_at', { ascending: false })
        .limit(500);
      if (statusFilter && statusFilter !== 'all') {
        if (!APPLICATION_STATUSES.includes(statusFilter)) {
          return errorResponse(request, 400, 'INVALID_STATUS', 'Select a valid application status.');
        }
        query = query.eq('status', statusFilter);
      }
      const { data: applications, error } = await query;
      if (error) return errorResponse(request, 500, 'DB_ERROR', 'Could not list applications.');
      const ids = (applications ?? []).map((a) => a.id as string);
      const [{ data: appCats }, { data: categories }] = await Promise.all([
        ids.length
          ? admin.from('provider_application_categories').select('application_id, category_id').in('application_id', ids)
          : Promise.resolve({ data: [] }),
        admin.from('categories').select('id, name, slug'),
      ]);
      const catName = new Map((categories ?? []).map((c) => [c.id as string, c.name as string]));
      const catSlug = new Map((categories ?? []).map((c) => [c.id as string, c.slug as string]));
      const catsByApp = new Map<string, string[]>();
      for (const row of appCats ?? []) {
        const list = catsByApp.get(row.application_id as string) ?? [];
        list.push(row.category_id as string);
        catsByApp.set(row.application_id as string, list);
      }
      const enriched = (applications ?? []).map((a) => {
        const cids = catsByApp.get(a.id as string) ?? [];
        return {
          ...a,
          category_ids: cids,
          category_names: cids.map((id) => catName.get(id) ?? 'Unknown category'),
          category_slugs: cids.map((id) => catSlug.get(id) ?? ''),
        };
      });
      return json(request, { ok: true, data: { applications: enriched, categories: categories ?? [] } });
    }

    case 'get_application': {
      const applicationId = String(payload.applicationId ?? '');
      if (!isUuid(applicationId)) return errorResponse(request, 400, 'INVALID_BODY', 'applicationId is required.');
      const { data: application, error } = await admin
        .from('provider_applications')
        .select('*')
        .eq('id', applicationId)
        .maybeSingle();
      if (error || !application) return errorResponse(request, 404, 'NOT_FOUND', 'Application not found.');
      const [{ data: appCats }, { data: categories }, { data: auditLogs }] = await Promise.all([
        admin.from('provider_application_categories').select('category_id').eq('application_id', applicationId),
        admin.from('categories').select('id, name, slug'),
        admin.from('admin_audit_logs')
          .select('id, actor_user_id, action, entity_type, entity_id, before_state, after_state, reason, created_at')
          .eq('entity_type', 'provider_application')
          .eq('entity_id', applicationId)
          .order('created_at', { ascending: false })
          .limit(100),
      ]);
      const catName = new Map((categories ?? []).map((c) => [c.id as string, c.name as string]));
      const cids = (appCats ?? []).map((row) => row.category_id as string);
      return json(request, {
        ok: true,
        data: {
          application: {
            ...application,
            category_ids: cids,
            category_names: cids.map((id) => catName.get(id) ?? 'Unknown category'),
          },
          audit_logs: auditLogs ?? [],
        },
      });
    }

    case 'update_application': {
      const applicationId = String(payload.applicationId ?? '');
      if (!isUuid(applicationId)) return errorResponse(request, 400, 'INVALID_BODY', 'applicationId is required.');
      const { data: before } = await admin
        .from('provider_applications')
        .select('*')
        .eq('id', applicationId)
        .maybeSingle();
      if (!before) return errorResponse(request, 404, 'NOT_FOUND', 'Application not found.');
      const input = (payload.updates ?? payload) as Record<string, unknown>;
      const updates: Record<string, unknown> = {};
      for (const column of APPLICATION_EDITABLE_COLUMNS) {
        if (!(column in input)) continue;
        const value = input[column];
        if (['interests', 'languages'].includes(column)) updates[column] = cleanStringArray(value, 15, 60);
        else if (column === 'available_days') {
          updates[column] = cleanStringArray(value, 7, 12)
            .map((d) => d.toLowerCase())
            .filter((d) => WEEKDAYS.includes(d));
        } else if (column === 'additional_rates') updates[column] = cleanAdditionalRates(value);
        else if (['hourly_rate_kes', 'event_rate_kes', 'daily_rate_kes'].includes(column)) {
          const n = Number(value);
          if (!Number.isFinite(n) || n < 0) {
            return errorResponse(request, 400, 'INVALID_RATE', 'Rates cannot be negative.');
          }
          updates[column] = Math.round(n * 100) / 100;
        } else if (column === 'email') {
          const email = cleanText(value, 254).toLowerCase();
          if (email && !isValidEmail(email)) {
            return errorResponse(request, 400, 'INVALID_EMAIL', 'Enter a valid email address or leave it blank.');
          }
          updates[column] = email;
        } else if (column === 'phone_private') {
          const phone = normalizePhoneE164(value);
          if (!phone) return errorResponse(request, 400, 'INVALID_PHONE', 'Enter a valid phone number.');
          updates[column] = phone;
          updates.phone_hash = await sha256Hex(`phone:${phone}`);
        } else if (column === 'whatsapp_private') {
          const waRaw = cleanText(value, 40);
          const wa = waRaw ? normalizePhoneE164(waRaw) : '';
          if (waRaw && !wa) return errorResponse(request, 400, 'INVALID_WHATSAPP', 'Enter a valid WhatsApp number.');
          updates[column] = wa;
        } else if (column === 'full_name' || column === 'display_name') {
          const text = cleanText(value, column === 'full_name' ? 120 : 80);
          if (text.length < 2) return errorResponse(request, 400, 'INVALID_NAME', 'Names must be at least 2 characters.');
          updates[column] = text;
        } else if (['county_id', 'town_id', 'neighbourhood_id'].includes(column)) {
          const text = cleanText(value, 120);
          updates[column] = text || null;
        } else if (column === 'description') {
          updates[column] = cleanText(value, 3000);
        } else if (column === 'short_bio') {
          updates[column] = cleanText(value, 600);
        } else if (column === 'internal_notes' || column === 'admin_notes') {
          updates[column] = value === null ? null : cleanText(value, 5000);
        } else {
          updates[column] = cleanText(value, 500);
        }
      }
      if (Object.keys(updates).length > 0) {
        const { error } = await admin.from('provider_applications').update(updates).eq('id', applicationId);
        if (error) return errorResponse(request, 500, 'DB_ERROR', 'Could not update the application.');
      }
      if (Array.isArray(payload.categoryIds)) {
        const categoryIds = payload.categoryIds.map((v) => String(v)).filter(isUuid).slice(0, 6);
        await admin.from('provider_application_categories').delete().eq('application_id', applicationId);
        if (categoryIds.length > 0) {
          const { error: catError } = await admin.from('provider_application_categories').insert(
            categoryIds.map((categoryId) => ({ application_id: applicationId, category_id: categoryId }))
          );
          if (catError) return errorResponse(request, 400, 'INVALID_CATEGORY', 'Select valid categories.');
        }
      }
      const { data: after } = await admin.from('provider_applications').select('*').eq('id', applicationId).single();
      await writeAuditLog(admin, {
        actorUserId: caller.user.id,
        action: 'provider_application.update',
        entityType: 'provider_application',
        entityId: applicationId,
        before: { display_name: before.display_name, status: before.status },
        after: { fields: Object.keys(updates), display_name: after?.display_name ?? before.display_name },
        ip,
        userAgent,
      });
      return json(request, { ok: true, data: after });
    }

    case 'archive_application': {
      const applicationId = String(payload.applicationId ?? '');
      if (!isUuid(applicationId)) return errorResponse(request, 400, 'INVALID_BODY', 'applicationId is required.');
      const { data: before } = await admin
        .from('provider_applications')
        .select('id, reference, status')
        .eq('id', applicationId)
        .maybeSingle();
      if (!before) return errorResponse(request, 404, 'NOT_FOUND', 'Application not found.');
      const archiveUpdate: Record<string, unknown> = {
        status: 'archived',
        archived_at: new Date().toISOString(),
        reviewed_at: new Date().toISOString(),
        reviewed_by: caller.user.id,
      };
      if (payload.reason) archiveUpdate.admin_notes = cleanText(payload.reason, 2000);
      const { data, error } = await admin
        .from('provider_applications')
        .update(archiveUpdate)
        .eq('id', applicationId)
        .select('*')
        .single();
      if (error || !data) return errorResponse(request, 500, 'DB_ERROR', 'Could not archive the application.');
      await writeAuditLog(admin, {
        actorUserId: caller.user.id,
        action: 'provider_application.archive',
        entityType: 'provider_application',
        entityId: applicationId,
        before: { status: before.status },
        after: { status: 'archived', reference: before.reference },
        reason: payload.reason ? cleanText(payload.reason, 2000) : null,
        ip,
        userAgent,
      });
      return json(request, { ok: true, data });
    }

    case 'approve_application_create_provider':
    case 'convert_application_to_provider': {
      const applicationId = String(payload.applicationId ?? '');
      if (!isUuid(applicationId)) return errorResponse(request, 400, 'INVALID_BODY', 'applicationId is required.');
      const { data: app } = await admin
        .from('provider_applications')
        .select('*')
        .eq('id', applicationId)
        .maybeSingle();
      if (!app) return errorResponse(request, 404, 'NOT_FOUND', 'Application not found.');
      if (app.linked_provider_id) {
        return errorResponse(request, 409, 'ALREADY_CONVERTED', 'This application already has a provider profile.');
      }
      const { data: appCats } = await admin
        .from('provider_application_categories')
        .select('category_id')
        .eq('application_id', applicationId);
      const categoryIds = (appCats ?? []).map((row) => row.category_id as string);

      // Resolve display location names from the 914-record location directory.
      let city = String(app.city ?? '');
      let neighborhood = app.neighborhood ? String(app.neighborhood) : null;
      if (app.town_id) {
        const { data: town } = await admin.from('locations').select('name, town').eq('id', app.town_id).maybeSingle();
        if (town) city = String(town.name || town.town || city);
      }
      if (app.neighbourhood_id) {
        const { data: nbh } = await admin.from('locations').select('name').eq('id', app.neighbourhood_id).maybeSingle();
        if (nbh) neighborhood = String(nbh.name);
      }
      if (!city && app.county_id) {
        const { data: county } = await admin.from('locations').select('name, county').eq('id', app.county_id).maybeSingle();
        if (county) city = String(county.name || county.county || '');
      }
      const displayName = cleanText(app.display_name, 80);
      const shortBio = cleanText(app.short_bio, 600);
      const availableDays = Array.isArray(app.available_days) ? app.available_days : [];

      const { data: provider, error: profileError } = await admin
        .from('provider_profiles')
        .insert({
          owner_user_id: null,
          managed_by_admin: true,
          ownership_type: 'administrator_managed',
          claim_status: 'unclaimed',
          consent_status: 'granted',
          consent_recorded_at: new Date().toISOString(),
          consent_recorded_by: caller.user.id,
          display_name: displayName,
          city,
          neighborhood,
          county_id: app.county_id,
          town_id: app.town_id,
          neighbourhood_id: app.neighbourhood_id,
          public_map_enabled: Boolean(app.town_id || app.neighbourhood_id || app.county_id),
          location_precision: app.neighbourhood_id ? 'neighbourhood' : 'town',
          tagline: shortBio.slice(0, 160) || `${city || 'Kenya'} companion available on request.`,
          short_bio: shortBio,
          description: cleanText(app.description, 3000),
          experience: '',
          interests: Array.isArray(app.interests) ? app.interests : [],
          languages: Array.isArray(app.languages) ? app.languages : [],
          hourly_rate_kes: Number(app.hourly_rate_kes) || 0,
          event_rate_kes: Number(app.event_rate_kes) || 0,
          daily_rate_kes: Number(app.daily_rate_kes) || 0,
          minimum_booking_duration: app.minimum_booking_duration ?? '',
          additional_rates: app.additional_rates ?? [],
          available_days: availableDays,
          available_hours: app.available_hours ?? '',
          preferred_booking_arrangements: app.preferred_booking_arrangements ?? '',
          availability_label: availableDays.length > 0 ? 'Available this week' : 'By request',
          is_available_now: false,
          avatar_url: '',
          verification_status: 'unverified',
          listing_status: 'unpublished',
          application_status: 'approved',
          response_time_label: 'New profile',
          created_by: caller.user.id,
          source_application_id: app.id,
        })
        .select('*')
        .single();
      if (profileError || !provider) {
        return errorResponse(request, 500, 'DB_ERROR', 'Could not create the provider profile.');
      }

      const { error: contactError } = await admin.from('provider_private_contacts').upsert({
        provider_id: provider.id,
        legal_name_private: cleanText(app.full_name, 120),
        email_private: cleanText(app.email, 254).toLowerCase(),
        phone_number: cleanText(app.phone_private, 40),
        whatsapp_number: cleanText(app.whatsapp_private, 40) || cleanText(app.phone_private, 40),
        contact_visibility: 'paid_unlock',
      }, { onConflict: 'provider_id' });
      if (contactError) {
        await admin.from('provider_profiles').delete().eq('id', provider.id);
        return errorResponse(request, 500, 'DB_ERROR', 'Could not save private contact details.');
      }
      if (categoryIds.length > 0) {
        const { error: catError } = await admin.from('provider_profile_categories').insert(
          categoryIds.map((categoryId) => ({ provider_id: provider.id, category_id: categoryId }))
        );
        if (catError) {
          await admin.from('provider_profiles').delete().eq('id', provider.id);
          return errorResponse(request, 500, 'DB_ERROR', 'Could not copy service categories.');
        }
      }
      const { data: updatedApp, error: updateError } = await admin
        .from('provider_applications')
        .update({
          status: 'approved',
          linked_provider_id: provider.id,
          reviewed_at: new Date().toISOString(),
          reviewed_by: caller.user.id,
          ...(payload.adminNotes !== undefined ? { admin_notes: cleanText(payload.adminNotes, 5000) } : {}),
        })
        .eq('id', applicationId)
        .select('*')
        .single();
      if (updateError || !updatedApp) {
        await admin.from('provider_profiles').delete().eq('id', provider.id);
        return errorResponse(request, 500, 'DB_ERROR', 'Provider profile created, but the application could not be linked.');
      }

      await writeAuditLog(admin, {
        actorUserId: caller.user.id,
        action: 'provider_application.approve_and_create_provider',
        entityType: 'provider_application',
        entityId: applicationId,
        before: { status: app.status },
        after: {
          status: 'approved',
          reference: app.reference,
          provider_profile_id: provider.id,
          listing_status: provider.listing_status,
          verification_status: provider.verification_status,
          auth_account_created: false,
        },
        ip,
        userAgent,
      });
      await writeAuditLog(admin, {
        actorUserId: caller.user.id,
        action: 'provider_profile.create_from_application',
        entityType: 'provider_profile',
        entityId: provider.id,
        after: {
          display_name: provider.display_name,
          listing_status: provider.listing_status,
          ownership_type: provider.ownership_type,
          owner_user_id: null,
          source_application_id: app.id,
        },
        ip,
        userAgent,
      });
      return json(request, { ok: true, data: { provider, application: updatedApp } });
    }

    case 'update_provider': {
      const providerId = String(payload.providerId ?? '');
      if (!isUuid(providerId)) return errorResponse(request, 400, 'INVALID_BODY', 'providerId is required.');
      const { data: before } = await admin.from('provider_profiles').select('*').eq('id', providerId).maybeSingle();
      if (!before) return errorResponse(request, 404, 'NOT_FOUND', 'Provider profile not found.');
      const input = (payload.updates ?? {}) as Record<string, unknown>;
      const updates: Record<string, unknown> = {};
      for (const column of PROVIDER_EDITABLE_COLUMNS) {
        if (!(column in input)) continue;
        const value = input[column];
        if (['interests', 'languages'].includes(column)) updates[column] = cleanStringArray(value, 15, 60);
        else if (column === 'available_days') {
          updates[column] = cleanStringArray(value, 7, 12)
            .map((d) => d.toLowerCase())
            .filter((d) => WEEKDAYS.includes(d));
        } else if (column === 'additional_rates') updates[column] = cleanAdditionalRates(value);
        else if (['hourly_rate_kes', 'event_rate_kes', 'daily_rate_kes'].includes(column)) {
          const n = Number(value);
          if (!Number.isFinite(n) || n < 0) return errorResponse(request, 400, 'INVALID_RATE', 'Rates cannot be negative.');
          updates[column] = Math.round(n * 100) / 100;
        } else if (column === 'display_name') {
          const text = cleanText(value, 80);
          if (text.length < 2) return errorResponse(request, 400, 'INVALID_NAME', 'Enter the public display name.');
          updates[column] = text;
        } else if (['county_id', 'town_id', 'neighbourhood_id'].includes(column)) {
          updates[column] = cleanText(value, 120) || null;
        } else if (column === 'public_map_enabled' || column === 'is_available_now') {
          updates[column] = value === true;
        } else if (column === 'public_map_latitude' || column === 'public_map_longitude') {
          updates[column] = typeof value === 'number' && Number.isFinite(value) ? value : null;
        } else if (column === 'location_precision') {
          updates[column] = ['neighbourhood', 'town', 'county'].includes(String(value)) ? String(value) : 'town';
        } else if (column === 'availability_label') {
          updates[column] = ['Available this week', 'Limited availability', 'By request'].includes(String(value))
            ? String(value)
            : 'By request';
        } else if (column === 'description') updates[column] = cleanText(value, 3000);
        else if (column === 'short_bio') updates[column] = cleanText(value, 600);
        else if (column === 'tagline') updates[column] = cleanText(value, 160);
        else updates[column] = cleanText(value, 500);
      }
      if (Object.keys(updates).length > 0) {
        const { error } = await admin.from('provider_profiles').update(updates).eq('id', providerId);
        if (error) return errorResponse(request, 500, 'DB_ERROR', 'Could not update the provider profile.');
      }
      if (Array.isArray(payload.categoryIds)) {
        const categoryIds = payload.categoryIds.map((v) => String(v)).filter(isUuid).slice(0, 6);
        await admin.from('provider_profile_categories').delete().eq('provider_id', providerId);
        if (categoryIds.length > 0) {
          const { error: catError } = await admin.from('provider_profile_categories').insert(
            categoryIds.map((categoryId) => ({ provider_id: providerId, category_id: categoryId }))
          );
          if (catError) return errorResponse(request, 400, 'INVALID_CATEGORY', 'Select valid categories.');
        }
      }
      const contacts = payload.contacts as Record<string, unknown> | undefined;
      if (contacts && typeof contacts === 'object') {
        const contactUpdate: Record<string, unknown> = {};
        if ('legal_name_private' in contacts) contactUpdate.legal_name_private = cleanText(contacts.legal_name_private, 120);
        if ('email_private' in contacts) {
          const email = cleanText(contacts.email_private, 254).toLowerCase();
          if (email && !isValidEmail(email)) return errorResponse(request, 400, 'INVALID_EMAIL', 'Enter a valid email address.');
          contactUpdate.email_private = email;
        }
        if ('phone_number' in contacts) {
          const raw = cleanText(contacts.phone_number, 40);
          const normalized = raw ? normalizePhoneE164(raw) : '';
          if (raw && !normalized) return errorResponse(request, 400, 'INVALID_PHONE', 'Enter a valid phone number.');
          contactUpdate.phone_number = normalized || '';
        }
        if ('whatsapp_number' in contacts) {
          const raw = cleanText(contacts.whatsapp_number, 40);
          const normalized = raw ? normalizePhoneE164(raw) : '';
          if (raw && !normalized) return errorResponse(request, 400, 'INVALID_WHATSAPP', 'Enter a valid WhatsApp number.');
          contactUpdate.whatsapp_number = normalized || '';
        }
        if (Object.keys(contactUpdate).length > 0) {
          const { error: contactError } = await admin
            .from('provider_private_contacts')
            .upsert({ provider_id: providerId, ...contactUpdate }, { onConflict: 'provider_id' });
          if (contactError) return errorResponse(request, 500, 'DB_ERROR', 'Could not update private contact details.');
        }
      }
      const { data: after } = await admin.from('provider_profiles').select('*').eq('id', providerId).single();
      await writeAuditLog(admin, {
        actorUserId: caller.user.id,
        action: 'provider_profile.admin_update',
        entityType: 'provider_profile',
        entityId: providerId,
        before: { display_name: before.display_name, listing_status: before.listing_status },
        after: { changed_profile_fields: Object.keys(updates), contacts_changed: Boolean(contacts), categories_changed: Array.isArray(payload.categoryIds) },
        ip,
        userAgent,
      });
      return json(request, { ok: true, data: after });
    }

    case 'set_provider_listing_status': {
      const providerId = String(payload.providerId ?? '');
      const status = String(payload.status ?? '');
      if (!isUuid(providerId)) return errorResponse(request, 400, 'INVALID_BODY', 'providerId is required.');
      if (!['published', 'unpublished', 'suspended', 'draft'].includes(status)) {
        return errorResponse(request, 400, 'INVALID_STATUS', 'Select published, unpublished, suspended or draft.');
      }
      const { data: provider } = await admin
        .from('provider_profiles')
        .select('id, display_name, listing_status, consent_status, archived_at, city, county_id, town_id, description')
        .eq('id', providerId)
        .maybeSingle();
      if (!provider) return errorResponse(request, 404, 'NOT_FOUND', 'Provider profile not found.');
      if (status === 'published') {
        if (provider.archived_at) {
          return errorResponse(request, 409, 'ARCHIVED_PROFILE', 'Restore the profile from the archive before publishing it.');
        }
        if (provider.consent_status !== 'granted') {
          return errorResponse(request, 409, 'CONSENT_REQUIRED', 'Recorded provider consent is required before publishing.');
        }
        if (!String(provider.display_name ?? '').trim() || (!provider.county_id && !provider.town_id && !String(provider.city ?? '').trim())) {
          return errorResponse(request, 409, 'PROFILE_INCOMPLETE', 'Add a display name and public location before publishing.');
        }
      }
      const { data, error } = await admin
        .from('provider_profiles')
        .update({ listing_status: status })
        .eq('id', providerId)
        .select('*')
        .single();
      if (error || !data) return errorResponse(request, 500, 'DB_ERROR', 'Could not change the listing status.');
      await writeAuditLog(admin, {
        actorUserId: caller.user.id,
        action: status === 'published' ? 'provider_profile.publish' : `provider_profile.status_${status}`,
        entityType: 'provider_profile',
        entityId: providerId,
        before: { listing_status: provider.listing_status },
        after: { listing_status: status },
        ip,
        userAgent,
      });
      return json(request, { ok: true, data });
    }

    case 'archive_provider':
    case 'restore_archived_provider': {
      const providerId = String(payload.providerId ?? '');
      if (!isUuid(providerId)) return errorResponse(request, 400, 'INVALID_BODY', 'providerId is required.');
      const { data: provider } = await admin
        .from('provider_profiles')
        .select('id, display_name, listing_status, archived_at')
        .eq('id', providerId)
        .maybeSingle();
      if (!provider) return errorResponse(request, 404, 'NOT_FOUND', 'Provider profile not found.');
      const archiving = body.action === 'archive_provider';
      const { data, error } = await admin
        .from('provider_profiles')
        .update(archiving ? { archived_at: new Date().toISOString(), listing_status: 'unpublished' } : { archived_at: null })
        .eq('id', providerId)
        .select('*')
        .single();
      if (error || !data) return errorResponse(request, 500, 'DB_ERROR', 'Could not update the archive state.');
      await writeAuditLog(admin, {
        actorUserId: caller.user.id,
        action: archiving ? 'provider_profile.archive' : 'provider_profile.restore_archive',
        entityType: 'provider_profile',
        entityId: providerId,
        before: { listing_status: provider.listing_status, archived_at: provider.archived_at },
        after: { listing_status: data.listing_status, archived_at: data.archived_at },
        ip,
        userAgent,
      });
      return json(request, { ok: true, data });
    }

    case 'request_provider_deletion': {
      const providerId = String(payload.providerId ?? '');
      if (!isUuid(providerId)) return errorResponse(request, 400, 'INVALID_BODY', 'providerId is required.');
      const reason = cleanText(payload.reason, 2000);
      const { data: provider } = await admin
        .from('provider_profiles')
        .select('id, display_name, listing_status, deletion_requested_at')
        .eq('id', providerId)
        .maybeSingle();
      if (!provider) return errorResponse(request, 404, 'NOT_FOUND', 'Provider profile not found.');
      const { data, error } = await admin
        .from('provider_profiles')
        .update({
          deletion_requested_at: new Date().toISOString(),
          deletion_requested_by: caller.user.id,
          listing_status: 'unpublished',
        })
        .eq('id', providerId)
        .select('*')
        .single();
      if (error || !data) return errorResponse(request, 500, 'DB_ERROR', 'Could not record the deletion request.');
      await writeAuditLog(admin, {
        actorUserId: caller.user.id,
        action: 'provider_profile.deletion_requested',
        entityType: 'provider_profile',
        entityId: providerId,
        before: { listing_status: provider.listing_status },
        after: { deletion_requested_at: data.deletion_requested_at, listing_status: data.listing_status },
        reason: reason || null,
        ip,
        userAgent,
      });
      return json(request, { ok: true, data });
    }

    case 'permanently_delete_provider': {
      const providerId = String(payload.providerId ?? '');
      const confirmation = String(payload.confirmation ?? '').trim();
      if (!isUuid(providerId)) return errorResponse(request, 400, 'INVALID_BODY', 'providerId is required.');
      if (confirmation.toUpperCase() !== 'DELETE') {
        return errorResponse(request, 400, 'CONFIRMATION_REQUIRED', 'Type DELETE to confirm permanent deletion.');
      }
      const { data: provider } = await admin
        .from('provider_profiles')
        .select('id, display_name, city, listing_status, source_application_id, owner_user_id')
        .eq('id', providerId)
        .maybeSingle();
      if (!provider) return errorResponse(request, 404, 'NOT_FOUND', 'Provider profile not found.');
      const { data: contact } = await admin
        .from('provider_private_contacts')
        .select('legal_name_private, email_private, phone_number')
        .eq('provider_id', providerId)
        .maybeSingle();
      // Related profile data is removed by cascading foreign keys. Financial
      // records (payments) and booking history are kept with provider_id null.
      // Security audit logs are never deleted.
      const { error } = await admin.from('provider_profiles').delete().eq('id', providerId);
      if (error) return errorResponse(request, 500, 'DB_ERROR', 'Could not permanently delete the provider profile.');
      if (provider.owner_user_id) {
        await admin.from('profiles').update({ linked_provider_id: null }).eq('id', provider.owner_user_id);
      }
      await writeAuditLog(admin, {
        actorUserId: caller.user.id,
        action: 'provider_profile.permanently_deleted',
        entityType: 'provider_profile',
        entityId: providerId,
        before: {
          display_name: provider.display_name,
          city: provider.city,
          listing_status: provider.listing_status,
          source_application_id: provider.source_application_id,
          owner_user_id: provider.owner_user_id,
          private_contact_removed: Boolean(contact),
        },
        after: { deleted: true },
        reason: cleanText(payload.reason, 2000) || 'Permanent deletion confirmed by administrator.',
        ip,
        userAgent,
      });
      return json(request, { ok: true, data: { providerId, deleted: true } });
    }

    case 'create_provider_login': {
      const fullName = String(payload.providerFullName ?? '').trim();
      const username = normalizeUsername(payload.username);
      const linkedProviderId = String(payload.linkedProviderId ?? '');
      const phoneE164 = normalizePhoneE164(payload.phoneNumber);
      const emailRaw = String(payload.email ?? '').trim().toLowerCase();
      const initialPassword = typeof payload.initialPassword === 'string' ? payload.initialPassword : '';
      const requirePasswordChange = payload.requirePasswordChange !== false;
      const accountStatus = payload.accountStatus === 'suspended' ? 'suspended' : 'active';

      if (fullName.length < 2 || fullName.length > 120) {
        return errorResponse(request, 400, 'INVALID_NAME', 'Enter the provider full name.');
      }
      if (!isValidUsername(username)) {
        return errorResponse(
          request,
          400,
          'INVALID_USERNAME',
          'Username must be 3–32 characters: lowercase letters, numbers, dots, underscores or hyphens.'
        );
      }
      if (!isUuid(linkedProviderId)) {
        return errorResponse(request, 400, 'INVALID_PROVIDER', 'Select a linked provider profile.');
      }
      if (!phoneE164) {
        return errorResponse(request, 400, 'INVALID_PHONE', 'Enter a valid phone number (for example 0712345678 or +254712345678).');
      }
      if (emailRaw && !isValidEmail(emailRaw)) {
        return errorResponse(request, 400, 'INVALID_EMAIL', 'Enter a valid email address or leave it blank.');
      }
      const policyError = passwordPolicyError(initialPassword);
      if (policyError) return errorResponse(request, 400, 'WEAK_PASSWORD', policyError);

      // Check uniqueness before creating any Auth user.
      const [{ data: provider }, { data: usernameProfile }, { data: usernameIdentity }, { data: phoneIdentity }] =
        await Promise.all([
          admin
            .from('provider_profiles')
            .select('id, display_name, city, owner_user_id')
            .eq('id', linkedProviderId)
            .maybeSingle(),
          admin.from('profiles').select('id').eq('username', username).maybeSingle(),
          admin.from('provider_login_identities').select('user_id').eq('username_lower', username).maybeSingle(),
          admin.from('provider_login_identities').select('user_id').eq('phone_e164', phoneE164).maybeSingle(),
        ]);

      if (!provider) return errorResponse(request, 404, 'PROVIDER_NOT_FOUND', 'Provider profile not found.');
      if (provider.owner_user_id) {
        return errorResponse(request, 409, 'PROVIDER_ALREADY_LINKED', 'That provider profile is already linked to a login account.');
      }
      if (usernameProfile || usernameIdentity) {
        return errorResponse(request, 409, 'USERNAME_TAKEN', 'That username is already in use.');
      }
      if (phoneIdentity) {
        return errorResponse(request, 409, 'PHONE_TAKEN', 'That phone number is already linked to another login account.');
      }

      const displayName = firstDisplayName(fullName, provider.display_name || 'Provider');
      const { data: created, error: authError } = await admin.auth.admin.createUser({
        phone: phoneE164,
        password: initialPassword,
        phone_confirm: false, // Never mark unverified phone as confirmed.
        user_metadata: {
          full_name: fullName,
          display_name: displayName,
          username,
          city: provider.city ?? '',
        },
        app_metadata: { auth_method: 'username_phone' },
      });
      if (authError || !created.user) {
        return errorResponse(
          request,
          409,
          'AUTH_CREATE_FAILED',
          'Could not create the login account. Check that the phone number is valid and not already used by another Auth user.'
        );
      }
      const newUserId = created.user.id;

      const cleanup = async () => {
        await admin.auth.admin.deleteUser(newUserId).catch(() => undefined);
      };

      const { error: profileError } = await admin
        .from('profiles')
        .update({
          full_name: fullName,
          display_name: displayName,
          email: emailRaw,
          username,
          auth_method: 'username_phone',
          auth_provider: 'phone',
          must_change_password: requirePasswordChange,
          linked_provider_id: linkedProviderId,
          status: accountStatus,
          deactivation_requested_at: null,
        })
        .eq('id', newUserId);
      if (profileError) {
        await cleanup();
        return errorResponse(request, 500, 'DB_ERROR', 'Could not update the provider profile account.');
      }

      const { error: identityError } = await admin.from('provider_login_identities').insert({
        user_id: newUserId,
        username,
        phone_e164: phoneE164,
        phone_verified: false,
        created_by: caller.user.id,
      });
      if (identityError) {
        await cleanup();
        return errorResponse(request, 409, 'IDENTITY_FAILED', 'Could not save the username login identity.');
      }

      const { error: roleDeleteError } = await admin
        .from('user_roles')
        .delete()
        .eq('user_id', newUserId)
        .neq('role', 'provider');
      const { error: roleInsertError } = await admin.from('user_roles').insert({
        user_id: newUserId,
        role: 'provider',
        granted_by: caller.user.id,
      });
      if (roleDeleteError || roleInsertError) {
        await cleanup();
        return errorResponse(request, 500, 'DB_ERROR', 'Could not assign the provider role.');
      }

      const { error: providerError } = await admin
        .from('provider_profiles')
        .update({
          owner_user_id: newUserId,
          managed_by_admin: false,
          ownership_type: 'provider_account',
          claim_status: 'claimed',
        })
        .eq('id', linkedProviderId)
        .is('owner_user_id', null);
      if (providerError) {
        await cleanup();
        return errorResponse(request, 500, 'DB_ERROR', 'Could not link the provider profile.');
      }

      if (accountStatus === 'suspended') {
        await setBan(newUserId, true);
      }

      await writeAuditLog(admin, {
        actorUserId: caller.user.id,
        action: 'provider_login.create',
        entityType: 'profile',
        entityId: newUserId,
        after: {
          username,
          linked_provider_id: linkedProviderId,
          auth_method: 'username_phone',
          phone_verified: false,
          must_change_password: requirePasswordChange,
          account_status: accountStatus,
        },
        ip,
        userAgent,
      });

      return json(request, {
        ok: true,
        data: {
          userId: newUserId,
          username,
          linkedProviderId,
          status: accountStatus,
          phoneVerified: false,
          mustChangePassword: requirePasswordChange,
          message: 'Login account created. Confirm the provider phone through the verification step before login is enabled.',
        },
      });
    }

    case 'verify_provider_phone': {
      const userId = String(payload.userId ?? '');
      const method = String(payload.method ?? '');
      const note = String(payload.note ?? '').trim();
      if (!isUuid(userId)) return errorResponse(request, 400, 'INVALID_BODY', 'A valid user id is required.');
      if (!['in_person', 'verified_call', 'official_document'].includes(method)) {
        return errorResponse(request, 400, 'INVALID_METHOD', 'Select the verification method used.');
      }
      if (note.length < 5 || note.length > 500) {
        return errorResponse(request, 400, 'NOTE_REQUIRED', 'Record a short verification note (5–500 characters).');
      }
      const { data: identity } = await admin
        .from('provider_login_identities')
        .select('user_id, phone_e164, phone_verified')
        .eq('user_id', userId)
        .maybeSingle();
      if (!identity) return errorResponse(request, 404, 'IDENTITY_NOT_FOUND', 'This account has no username/phone identity.');
      if (identity.phone_verified) {
        return errorResponse(request, 409, 'ALREADY_VERIFIED', 'This phone identity is already verified.');
      }

      const { error: authError } = await admin.auth.admin.updateUserById(userId, { phone_confirm: true });
      if (authError) {
        return errorResponse(request, 500, 'AUTH_UPDATE_FAILED', 'Could not confirm the phone identity in Supabase Auth.');
      }
      const { error: identityError } = await admin
        .from('provider_login_identities')
        .update({
          phone_verified: true,
          phone_verified_at: new Date().toISOString(),
          phone_verified_by: caller.user.id,
          phone_verification_method: method,
          phone_verification_note: note,
        })
        .eq('user_id', userId);
      if (identityError) {
        return errorResponse(request, 500, 'DB_ERROR', 'Phone was confirmed in Auth but verification could not be recorded.');
      }

      await writeAuditLog(admin, {
        actorUserId: caller.user.id,
        action: 'provider_login.phone_verified',
        entityType: 'profile',
        entityId: userId,
        after: {
          method,
          note,
          phone_last4: String(identity.phone_e164).slice(-4),
        },
        ip,
        userAgent,
      });
      return json(request, { ok: true, data: { userId, phoneVerified: true, method } });
    }

    case 'reset_provider_password': {
      const userId = String(payload.userId ?? '');
      const newPassword = typeof payload.newPassword === 'string' ? payload.newPassword : '';
      if (!isUuid(userId)) return errorResponse(request, 400, 'INVALID_BODY', 'A valid user id is required.');
      if (userId === caller.user.id) {
        return errorResponse(request, 403, 'SELF_ACTION_BLOCKED', 'Use your own account settings to change your password.');
      }
      const policyError = passwordPolicyError(newPassword);
      if (policyError) return errorResponse(request, 400, 'WEAK_PASSWORD', policyError);

      const { data: roles } = await admin.from('user_roles').select('role').eq('user_id', userId);
      const isProviderAccount = (roles ?? []).some((r) => r.role === 'provider');
      if (!isProviderAccount) {
        return errorResponse(request, 400, 'NOT_PROVIDER', 'Temporary password reset here is only for provider accounts.');
      }

      const { error: updateError } = await admin.auth.admin.updateUserById(userId, {
        password: newPassword,
      });
      if (updateError) {
        return errorResponse(request, 500, 'AUTH_UPDATE_FAILED', 'Could not reset the password in Supabase Auth.');
      }
      const { error: profileError } = await admin
        .from('profiles')
        .update({ must_change_password: true })
        .eq('id', userId);
      if (profileError) {
        return errorResponse(request, 500, 'DB_ERROR', 'Password was reset but account state could not be updated.');
      }
      const revoked = await revokeSessions(userId);

      await writeAuditLog(admin, {
        actorUserId: caller.user.id,
        action: 'provider_login.password_reset',
        entityType: 'profile',
        entityId: userId,
        after: { must_change_password: true, sessions_revoked: revoked !== null ? revoked : 'failed' },
        ip,
        userAgent,
      });
      return json(request, {
        ok: true,
        data: { userId, mustChangePassword: true, sessionsRevoked: revoked ?? 0 },
      });
    }

    case 'disable_provider_login':
    case 'reactivate_provider_login':
    case 'revoke_sessions': {
      const userId = String(payload.userId ?? '');
      if (!isUuid(userId)) return errorResponse(request, 400, 'INVALID_BODY', 'A valid user id is required.');
      if (userId === caller.user.id) {
        return errorResponse(request, 403, 'SELF_ACTION_BLOCKED', 'You cannot change your own account status or sessions here.');
      }
      const { data: targetProfile } = await admin
        .from('profiles')
        .select('id, status')
        .eq('id', userId)
        .maybeSingle();
      if (!targetProfile) return errorResponse(request, 404, 'USER_NOT_FOUND', 'User not found.');

      if (body.action === 'revoke_sessions') {
        const count = await revokeSessions(userId);
        if (count === null) return errorResponse(request, 500, 'DB_ERROR', 'Could not revoke sessions.');
        await writeAuditLog(admin, {
          actorUserId: caller.user.id,
          action: 'user.sessions_revoked',
          entityType: 'profile',
          entityId: userId,
          after: { sessions_revoked: count },
          ip,
          userAgent,
        });
        return json(request, { ok: true, data: { userId, sessionsRevoked: count } });
      }

      if (body.action === 'disable_provider_login') {
        const banned = await setBan(userId, true);
        if (!banned) return errorResponse(request, 500, 'AUTH_UPDATE_FAILED', 'Could not disable the Auth account.');
        const revoked = await revokeSessions(userId);
        const { error } = await admin.from('profiles').update({ status: 'suspended' }).eq('id', userId);
        if (error) return errorResponse(request, 500, 'DB_ERROR', 'Could not update the account status.');
        await writeAuditLog(admin, {
          actorUserId: caller.user.id,
          action: 'user.disabled',
          entityType: 'profile',
          entityId: userId,
          after: { status: 'suspended', sessions_revoked: revoked !== null ? revoked : 'failed' },
          ip,
          userAgent,
        });
        return json(request, { ok: true, data: { userId, status: 'suspended' } });
      }

      // reactivate_provider_login
      const unbanned = await setBan(userId, false);
      if (!unbanned) return errorResponse(request, 500, 'AUTH_UPDATE_FAILED', 'Could not reactivate the Auth account.');
      const { error } = await admin
        .from('profiles')
        .update({ status: 'active', deactivation_requested_at: null })
        .eq('id', userId);
      if (error) return errorResponse(request, 500, 'DB_ERROR', 'Could not update the account status.');
      await writeAuditLog(admin, {
        actorUserId: caller.user.id,
        action: 'user.reactivated',
        entityType: 'profile',
        entityId: userId,
        after: { status: 'active' },
        ip,
        userAgent,
      });
      return json(request, { ok: true, data: { userId, status: 'active' } });
    }

    case 'set_user_role': {
      const userId = String(payload.userId ?? '');
      const role = String(payload.role ?? '');
      if (!isUuid(userId)) return errorResponse(request, 400, 'INVALID_BODY', 'A valid user id is required.');
      if (!['customer', 'provider', 'admin'].includes(role)) {
        return errorResponse(request, 400, 'INVALID_ROLE', 'Role must be customer, provider or admin.');
      }
      if (userId === caller.user.id) {
        return errorResponse(request, 403, 'SELF_ROLE_BLOCKED', 'Administrators cannot change their own role.');
      }
      const { data: beforeRoles } = await admin.from('user_roles').select('role').eq('user_id', userId);
      const wasAdmin = (beforeRoles ?? []).some((r) => r.role === 'admin');
      if (wasAdmin && role !== 'admin') {
        const { count: adminCount } = await admin
          .from('user_roles')
          .select('user_id', { count: 'exact', head: true })
          .eq('role', 'admin');
        if ((adminCount ?? 0) <= 1) {
          return errorResponse(request, 409, 'LAST_ADMIN', 'At least one administrator must remain.');
        }
      }

      const { error: insertError } = await admin.from('user_roles').upsert({
        user_id: userId,
        role,
        granted_by: caller.user.id,
        granted_at: new Date().toISOString(),
      }, { onConflict: 'user_id,role' });
      if (insertError) return errorResponse(request, 500, 'DB_ERROR', 'Could not assign the new role.');
      const { error: deleteError } = await admin
        .from('user_roles')
        .delete()
        .eq('user_id', userId)
        .neq('role', role);
      if (deleteError) {
        return errorResponse(request, 500, 'DB_ERROR', 'New role saved, but old roles could not be removed.');
      }

      await writeAuditLog(admin, {
        actorUserId: caller.user.id,
        action: 'user_role.assign',
        entityType: 'profile',
        entityId: userId,
        before: { roles: (beforeRoles ?? []).map((r) => r.role) },
        after: { role },
        ip,
        userAgent,
      });
      return json(request, { ok: true, data: { userId, role } });
    }

    case 'update_settings': {
      const { data, error } = await admin
        .from('platform_settings')
        .update({ ...payload, updated_by: caller.user.id })
        .eq('id', true)
        .select('*')
        .single();
      if (error || !data) return errorResponse(request, 500, 'DB_ERROR', 'Could not update settings.');
      await writeAuditLog(admin, {
        actorUserId: caller.user.id,
        action: 'platform_settings.update',
        entityType: 'platform_settings',
        entityId: 'singleton',
        after: payload,
        ip,
        userAgent,
      });
      return json(request, { ok: true, data });
    }

    case 'review_application': {
      const applicationId = String(payload.applicationId ?? '');
      const status = String(payload.status ?? '');
      if (!isUuid(applicationId) || !APPLICATION_STATUSES.includes(status)) {
        return errorResponse(request, 400, 'INVALID_BODY', 'applicationId and a valid status are required.');
      }
      const { data: before } = await admin
        .from('provider_applications')
        .select('id, reference, status')
        .eq('id', applicationId)
        .maybeSingle();
      if (!before) return errorResponse(request, 404, 'NOT_FOUND', 'Application not found.');
      const update: Record<string, unknown> = {
        status,
        reviewed_at: new Date().toISOString(),
        reviewed_by: caller.user.id,
      };
      if (payload.adminNotes !== undefined) {
        update.admin_notes = payload.adminNotes ? cleanText(payload.adminNotes, 5000) : null;
      }
      if (payload.internalNotes !== undefined) {
        update.internal_notes = payload.internalNotes ? cleanText(payload.internalNotes, 5000) : null;
      }
      if (status === 'archived') update.archived_at = new Date().toISOString();
      const { data, error } = await admin
        .from('provider_applications')
        .update(update)
        .eq('id', applicationId)
        .select('*')
        .single();
      if (error || !data) return errorResponse(request, 500, 'DB_ERROR', 'Could not review the application.');
      await writeAuditLog(admin, {
        actorUserId: caller.user.id,
        action: 'provider_application.review',
        entityType: 'provider_application',
        entityId: applicationId,
        before: { status: before.status },
        after: { status, reference: before.reference, admin_notes: update.admin_notes ?? null },
        reason: payload.adminNotes ? cleanText(payload.adminNotes, 2000) : null,
        ip,
        userAgent,
      });
      return json(request, { ok: true, data });
    }

    case 'set_user_status': {
      const userId = String(payload.userId ?? '');
      const status = payload.status === 'suspended' ? 'suspended' : 'active';
      if (!isUuid(userId)) return errorResponse(request, 400, 'INVALID_BODY', 'userId is required.');
      if (userId === caller.user.id) {
        return errorResponse(request, 403, 'SELF_ACTION_BLOCKED', 'You cannot change your own account status.');
      }
      const banned = await setBan(userId, status === 'suspended');
      if (!banned) return errorResponse(request, 500, 'AUTH_UPDATE_FAILED', 'Could not update the Auth account.');
      const revoked = status === 'suspended' ? await revokeSessions(userId) : null;
      const { data, error } = await admin
        .from('profiles')
        .update({ status, ...(status === 'active' ? { deactivation_requested_at: null } : {}) })
        .eq('id', userId)
        .select('id, status')
        .single();
      if (error || !data) return errorResponse(request, 500, 'DB_ERROR', 'Could not update the user.');
      await writeAuditLog(admin, {
        actorUserId: caller.user.id,
        action: 'profile.set_status',
        entityType: 'profile',
        entityId: userId,
        after: { status, sessions_revoked: revoked !== null ? revoked : undefined },
        ip,
        userAgent,
      });
      return json(request, { ok: true, data });
    }

    case 'resolve_report': {
      const reportId = String(payload.reportId ?? '');
      if (!reportId) return errorResponse(request, 400, 'INVALID_BODY', 'reportId is required.');
      const { data, error } = await admin
        .from('safety_reports')
        .update({ status: 'reviewed', reviewed_by: caller.user.id, reviewed_at: new Date().toISOString() })
        .eq('id', reportId)
        .select('*')
        .single();
      if (error || !data) return errorResponse(request, 500, 'DB_ERROR', 'Could not resolve the report.');
      await writeAuditLog(admin, {
        actorUserId: caller.user.id,
        action: 'safety_report.resolve',
        entityType: 'safety_report',
        entityId: reportId,
        ip,
        userAgent,
      });
      return json(request, { ok: true, data });
    }

    case 'record_usage_snapshot': {
      // Manual or backend-job usage snapshot against the initial 10 GB allowance.
      const quotaGb = Number(payload.quotaGb ?? Deno.env.get('R2_QUOTA_GB') ?? 10) || 10;
      const totalBytes = Number(payload.totalBytes ?? 0);
      const usagePercent = Math.min(100, (totalBytes / (quotaGb * 1024 ** 3)) * 100);
      const thresholds = (Deno.env.get('R2_WARNING_THRESHOLDS_PERCENT') ?? '70,85,95')
        .split(',').map((v) => Number(v.trim())).filter((v) => Number.isFinite(v));
      const warningLevel = thresholds.filter((t) => usagePercent >= t).sort((a, b) => b - a)[0] ?? 0;
      const { data, error } = await admin
        .from('storage_usage_snapshots')
        .insert({
          total_bytes: totalBytes,
          public_bytes: Number(payload.publicBytes ?? 0),
          private_bytes: Number(payload.privateBytes ?? 0),
          image_count: Number(payload.imageCount ?? 0),
          video_count: Number(payload.videoCount ?? 0),
          upload_operations: Number(payload.uploadOperations ?? 0),
          read_operations: Number(payload.readOperations ?? 0),
          failed_uploads: Number(payload.failedUploads ?? 0),
          quota_gb: quotaGb,
          usage_percent: Number(usagePercent.toFixed(2)),
          warning_level: warningLevel,
          source: payload.source === 'r2_metrics' ? 'r2_metrics' : 'manual',
        })
        .select('*')
        .single();
      if (error || !data) return errorResponse(request, 500, 'DB_ERROR', 'Could not store the usage snapshot.');
      return json(request, { ok: true, data });
    }


    case 'list_categories': {
      const { data, error } = await admin.from('categories').select('*').order('display_order', { ascending: true });
      if (error) return errorResponse(request, 500, 'DB_ERROR', 'Could not load categories.');
      return json(request, { ok: true, data: { categories: data ?? [] } });
    }

    case 'create_category': {
      const name = cleanText(payload.name, 80);
      if (name.length < 2) return errorResponse(request, 400, 'INVALID_NAME', 'Enter a category name.');
      const slug = String(payload.slug || name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
      const description = cleanText(payload.description, 500);
      const iconKey = cleanText(payload.iconKey, 40) || 'sparkles';
      const imageUrl = payload.imageUrl ? cleanText(payload.imageUrl, 2000) : null;
      const isActive = payload.isActive !== false;
      const displayOrder = Number.isFinite(Number(payload.displayOrder)) ? Number(payload.displayOrder) : 0;
      const { data, error } = await admin.from('categories').insert({
        name, slug, description, icon_key: iconKey, image_url: imageUrl, is_active: isActive, display_order: displayOrder || 999,
      }).select('*').single();
      if (error || !data) return errorResponse(request, 500, 'DB_ERROR', 'Could not create category.');
      await writeAuditLog(admin, { actorUserId: caller.user.id, action: 'category.create', entityType: 'category', entityId: data.id, after: { name: data.name }, ip, userAgent });
      return json(request, { ok: true, data });
    }

    case 'update_category': {
      const categoryId = String(payload.categoryId || '');
      if (!isUuid(categoryId)) return errorResponse(request, 400, 'INVALID_ID', 'Invalid category id.');
      const patch: Record<string, unknown> = {};
      if (payload.name !== undefined) {
        const n = cleanText(payload.name, 80);
        if (n.length < 2) return errorResponse(request, 400, 'INVALID_NAME', 'Enter a category name.');
        patch.name = n;
        patch.slug = String(payload.slug || n).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
      }
      if (payload.description !== undefined) patch.description = cleanText(payload.description, 500);
      if (payload.iconKey !== undefined) patch.icon_key = cleanText(payload.iconKey, 40) || 'sparkles';
      if (payload.imageUrl !== undefined) patch.image_url = payload.imageUrl ? cleanText(payload.imageUrl, 2000) : null;
      if (payload.isActive !== undefined) patch.is_active = payload.isActive === true;
      if (payload.displayOrder !== undefined && Number.isFinite(Number(payload.displayOrder))) patch.display_order = Number(payload.displayOrder);
      const { data, error } = await admin.from('categories').update(patch).eq('id', categoryId).select('*').single();
      if (error || !data) return errorResponse(request, 500, 'DB_ERROR', 'Could not update category.');
      await writeAuditLog(admin, { actorUserId: caller.user.id, action: 'category.update', entityType: 'category', entityId: data.id, after: patch, ip, userAgent });
      return json(request, { ok: true, data });
    }

    case 'delete_category': {
      const categoryId = String(payload.categoryId || '');
      if (!isUuid(categoryId)) return errorResponse(request, 400, 'INVALID_ID', 'Invalid category id.');
      // unlink from providers first
      await admin.from('provider_profile_categories').delete().eq('category_id', categoryId);
      const { error } = await admin.from('categories').delete().eq('id', categoryId);
      if (error) return errorResponse(request, 500, 'DB_ERROR', 'Could not delete category.');
      await writeAuditLog(admin, { actorUserId: caller.user.id, action: 'category.delete', entityType: 'category', entityId: categoryId, ip, userAgent });
      return json(request, { ok: true, data: { deleted: true } });
    }

    case 'reorder_categories': {
      const ids = Array.isArray(payload.orderedIds) ? payload.orderedIds.map((v) => String(v)).filter(isUuid) : [];
      for (let i = 0; i < ids.length; i++) {
        await admin.from('categories').update({ display_order: i + 1 }).eq('id', ids[i]);
      }
      return json(request, { ok: true, data: { reordered: true } });
    }


    case 'create_location': {
      const id = cleanText(payload.id, 120);
      const county = cleanText(payload.county, 120);
      const level = ['county','town','neighbourhood'].includes(String(payload.level)) ? String(payload.level) : 'county';
      if (!county) return errorResponse(request, 400, 'INVALID_LOCATION', 'County is required.');
      const row: Record<string, unknown> = {
        id: id || undefined,
        parent_id: payload.parentId ? String(payload.parentId) : null,
        county_id: payload.countyId ? String(payload.countyId) : (level === 'county' ? (id || `loc-county-${county.toLowerCase().replace(/[^a-z0-9]+/g,'-')}`) : null),
        name: cleanText(payload.name, 120) || county,
        country: cleanText(payload.country, 60) || 'Kenya',
        county,
        town: cleanText(payload.town, 120),
        neighbourhood: cleanText(payload.neighbourhood, 120),
        level,
        location_type: payload.locationType ? cleanText(payload.locationType, 60) : null,
        alternate_names: Array.isArray(payload.alternateNames) ? payload.alternateNames.map((v:any)=>cleanText(v,80)).filter(Boolean) : [],
        latitude: typeof payload.latitude === 'number' ? payload.latitude : null,
        longitude: typeof payload.longitude === 'number' ? payload.longitude : null,
        coordinate_source: payload.coordinateSource ? String(payload.coordinateSource) : 'unset',
        source_classification: payload.sourceClassification ? String(payload.sourceClassification) : null,
        review_status: payload.reviewStatus ? String(payload.reviewStatus) : 'approved',
        boundary_review: payload.boundaryReview ?? null,
        approximate_location: payload.approximateLocation !== false,
        description: payload.description ? cleanText(payload.description, 500) : null,
        map_visible: payload.mapVisible !== false,
        public_display: payload.publicDisplay !== false,
        is_active: payload.isActive !== false,
      };
      if (!row.id) delete row.id;
      const { data, error } = await admin.from('locations').insert(row).select('*').single();
      if (error || !data) return errorResponse(request, 500, 'DB_ERROR', 'Could not create location.');
      await writeAuditLog(admin, { actorUserId: caller.user.id, action: 'location.create', entityType: 'location', entityId: data.id, after: { name: data.name, level: data.level }, ip, userAgent });
      return json(request, { ok: true, data });
    }

    case 'update_location': {
      const locationId = String(payload.locationId || '');
      if (!locationId) return errorResponse(request, 400, 'INVALID_ID', 'Invalid location id.');
      const patch: Record<string, unknown> = {};
      if (payload.name !== undefined) patch.name = cleanText(payload.name, 120);
      if (payload.county !== undefined) patch.county = cleanText(payload.county, 120);
      if (payload.town !== undefined) patch.town = cleanText(payload.town, 120);
      if (payload.neighbourhood !== undefined) patch.neighbourhood = cleanText(payload.neighbourhood, 120);
      if (payload.level !== undefined) patch.level = payload.level;
      if (payload.parentId !== undefined) patch.parent_id = payload.parentId;
      if (payload.countyId !== undefined) patch.county_id = payload.countyId;
      if (payload.locationType !== undefined) patch.location_type = payload.locationType;
      if (payload.alternateNames !== undefined) patch.alternate_names = Array.isArray(payload.alternateNames) ? payload.alternateNames.map((v:any)=>cleanText(v,80)).filter(Boolean) : [];
      if (payload.latitude !== undefined) patch.latitude = payload.latitude;
      if (payload.longitude !== undefined) patch.longitude = payload.longitude;
      if (payload.coordinateSource !== undefined) patch.coordinate_source = payload.coordinateSource;
      if (payload.sourceClassification !== undefined) patch.source_classification = payload.sourceClassification;
      if (payload.reviewStatus !== undefined) patch.review_status = payload.reviewStatus;
      if (payload.boundaryReview !== undefined) patch.boundary_review = payload.boundaryReview;
      if (payload.approximateLocation !== undefined) patch.approximate_location = payload.approximateLocation !== false;
      if (payload.description !== undefined) patch.description = payload.description ? cleanText(payload.description, 500) : null;
      if (payload.mapVisible !== undefined) patch.map_visible = payload.mapVisible !== false;
      if (payload.publicDisplay !== undefined) patch.public_display = payload.publicDisplay !== false;
      if (payload.isActive !== undefined) patch.is_active = payload.isActive !== false;
      const { data, error } = await admin.from('locations').update(patch).eq('id', locationId).select('*').single();
      if (error || !data) return errorResponse(request, 500, 'DB_ERROR', 'Could not update location.');
      await writeAuditLog(admin, { actorUserId: caller.user.id, action: 'location.update', entityType: 'location', entityId: data.id, after: patch, ip, userAgent });
      return json(request, { ok: true, data });
    }

    case 'delete_location': {
      const locationId = String(payload.locationId || '');
      if (!locationId) return errorResponse(request, 400, 'INVALID_ID', 'Invalid location id.');
      const { error } = await admin.from('locations').delete().eq('id', locationId);
      if (error) return errorResponse(request, 500, 'DB_ERROR', 'Could not delete location.');
      await writeAuditLog(admin, { actorUserId: caller.user.id, action: 'location.delete', entityType: 'location', entityId: locationId, ip, userAgent });
      return json(request, { ok: true, data: { deleted: true } });
    }

    case 'merge_locations': {
      const sourceId = String(payload.sourceId || '');
      const targetId = String(payload.targetId || '');
      if (!sourceId || !targetId || sourceId === targetId) return errorResponse(request, 400, 'INVALID_ID', 'sourceId and targetId are required.');
      const { data: source } = await admin.from('locations').select('*').eq('id', sourceId).maybeSingle();
      const { data: target } = await admin.from('locations').select('*').eq('id', targetId).maybeSingle();
      if (!source || !target) return errorResponse(request, 404, 'NOT_FOUND', 'Source or target location not found.');
      if (source.level !== target.level) return errorResponse(request, 400, 'LEVEL_MISMATCH', 'Locations must have the same level to merge.');
      const now = new Date().toISOString();
      const combinedAlts = Array.from(new Set([
        ...(Array.isArray(target.alternate_names) ? target.alternate_names : []),
        ...(Array.isArray(source.alternate_names) ? source.alternate_names : []),
        source.name,
      ].map((s: string) => String(s).trim()).filter(Boolean).filter((s: string) => s.toLowerCase() !== String(target.name).toLowerCase())));
      // move child locations
      await admin.from('locations').update({ parent_id: targetId, county_id: target.county_id, county: target.county, updated_at: now }).eq('parent_id', sourceId);
      if (target.level === 'county') {
        await admin.from('locations').update({ county_id: targetId, county: target.county, updated_at: now }).eq('county_id', sourceId);
      }
      // move providers
      const { data: providers } = await admin.from('provider_profiles').select('id,county_id,town_id,neighbourhood_id').or(`county_id.eq.${sourceId},town_id.eq.${sourceId},neighbourhood_id.eq.${sourceId}`);
      for (const p of providers ?? []) {
        const patch: Record<string, unknown> = { updated_at: now };
        if (p.county_id === sourceId) patch.county_id = targetId;
        if (p.town_id === sourceId) { patch.town_id = targetId; patch.county_id = target.county_id; }
        if (p.neighbourhood_id === sourceId) { patch.neighbourhood_id = targetId; patch.town_id = target.parent_id; patch.county_id = target.county_id; }
        await admin.from('provider_profiles').update(patch).eq('id', p.id);
      }
      // update target alternate names (+ coords if missing)
      const targetPatch: Record<string, unknown> = { alternate_names: combinedAlts, updated_at: now };
      if (target.latitude === null && source.latitude !== null && source.longitude !== null) {
        targetPatch.latitude = source.latitude;
        targetPatch.longitude = source.longitude;
        targetPatch.coordinate_source = source.coordinate_source;
        targetPatch.map_visible = source.map_visible;
      }
      await admin.from('locations').update(targetPatch).eq('id', targetId);
      await admin.from('locations').delete().eq('id', sourceId);
      await writeAuditLog(admin, { actorUserId: caller.user.id, action: 'location.merge', entityType: 'location', entityId: targetId, after: { sourceId, targetId }, ip, userAgent });
      return json(request, { ok: true, data: { merged: true, sourceId, targetId } });
    }

    case 'move_location_parent': {
      const locId = String(payload.locId || payload.locationId || '');
      const newParentId = String(payload.newParentId || payload.parentId || '');
      if (!locId || !newParentId) return errorResponse(request, 400, 'INVALID_ID', 'locId and newParentId are required.');
      const { data: target } = await admin.from('locations').select('*').eq('id', locId).maybeSingle();
      const { data: parent } = await admin.from('locations').select('*').eq('id', newParentId).maybeSingle();
      if (!target || !parent) return errorResponse(request, 404, 'NOT_FOUND', 'Location or parent not found.');
      if (target.level === 'town' && parent.level !== 'county') return errorResponse(request, 400, 'INVALID_PARENT', 'Towns must move under a county.');
      if (target.level === 'neighbourhood' && parent.level !== 'town') return errorResponse(request, 400, 'INVALID_PARENT', 'Neighbourhoods must move under a town.');
      const now = new Date().toISOString();
      const patch: Record<string, unknown> = {
        parent_id: parent.id,
        county_id: parent.county_id,
        county: parent.county,
        updated_at: now,
      };
      if (target.level === 'neighbourhood') patch.town = parent.town || parent.name;
      await admin.from('locations').update(patch).eq('id', locId);
      if (target.level === 'town') {
        await admin.from('locations').update({ county_id: parent.county_id, county: parent.county, updated_at: now }).eq('parent_id', locId);
      }
      // providers
      if (target.level === 'neighbourhood') {
        await admin.from('provider_profiles').update({ town_id: parent.id, county_id: parent.county_id, city: parent.town || parent.county, updated_at: now }).eq('neighbourhood_id', locId);
      }
      if (target.level === 'town') {
        await admin.from('provider_profiles').update({ county_id: parent.county_id, updated_at: now }).eq('town_id', locId);
      }
      await writeAuditLog(admin, { actorUserId: caller.user.id, action: 'location.move_parent', entityType: 'location', entityId: locId, after: { newParentId }, ip, userAgent });
      return json(request, { ok: true, data: { moved: true } });
    }

    case 'resolve_boundary_review': {
      const locId = String(payload.locId || payload.locationId || '');
      const confirmedCountyId = String(payload.confirmedCountyId || '');
      const evidenceNote = payload.evidenceNote ? String(payload.evidenceNote) : undefined;
      if (!locId || !confirmedCountyId) return errorResponse(request, 400, 'INVALID_ID', 'locId and confirmedCountyId are required.');
      const { data: target } = await admin.from('locations').select('*').eq('id', locId).maybeSingle();
      const { data: countyNode } = await admin.from('locations').select('*').eq('id', confirmedCountyId).eq('level', 'county').maybeSingle();
      if (!target || !countyNode) return errorResponse(request, 404, 'NOT_FOUND', 'Location or county not found.');
      const now = new Date().toISOString();
      const patch: Record<string, unknown> = {
        county_id: countyNode.id,
        county: countyNode.county,
        review_status: 'approved',
        source_classification: 'COUNTY_DOCUMENT',
        public_display: true,
        boundary_review: {
          candidateCounties: (target.boundary_review?.candidateCounties ?? [countyNode.county]),
          reason: (target.boundary_review?.reason ?? 'Cross-county administrative review.'),
          referenceSource: target.boundary_review?.referenceSource,
          isReferenceNoteOnly: false,
          resolvedAt: now,
          evidenceNote: evidenceNote?.trim() || undefined,
        },
        updated_at: now,
      };
      if (target.level === 'town') patch.parent_id = countyNode.id;
      await admin.from('locations').update(patch).eq('id', locId);
      if (target.level === 'town') {
        await admin.from('locations').update({ county_id: countyNode.id, county: countyNode.county, updated_at: now }).eq('parent_id', locId);
      }
      await admin.from('provider_profiles').update({ county_id: countyNode.id, updated_at: now }).eq('town_id', locId);
      await writeAuditLog(admin, { actorUserId: caller.user.id, action: 'location.resolve_boundary', entityType: 'location', entityId: locId, after: { confirmedCountyId }, ip, userAgent });
      return json(request, { ok: true, data: { resolved: true } });
    }

    case 'import_locations': {
      const nodes = Array.isArray(payload.locations) ? payload.locations : [];
      const dryRun = payload.dryRun === true;
      let created = 0, updated = 0, skipped = 0;
      const errors: string[] = [];
      for (const raw of nodes) {
        const r = raw as Record<string, unknown>;
        const id = String(r.id || '').trim();
        const county = String(r.county || '').trim();
        if (!county) { skipped++; continue; }
        const row: Record<string, unknown> = {
          id: id || undefined,
          parent_id: r.parentId ? String(r.parentId) : null,
          county_id: r.countyId ? String(r.countyId) : (String(r.level) === 'county' ? (id || null) : null),
          name: String(r.name || county).trim(),
          country: String(r.country || 'Kenya').trim(),
          county,
          town: String(r.town || '').trim(),
          neighbourhood: String(r.neighbourhood || '').trim(),
          level: ['county','town','neighbourhood'].includes(String(r.level)) ? String(r.level) : 'county',
          location_type: r.locationType ? String(r.locationType) : null,
          alternate_names: Array.isArray(r.alternateNames) ? r.alternateNames.map((v:any)=>String(v).trim()).filter(Boolean) : [],
          latitude: typeof r.latitude === 'number' ? r.latitude : null,
          longitude: typeof r.longitude === 'number' ? r.longitude : null,
          coordinate_source: r.coordinateSource ? String(r.coordinateSource) : 'unset',
          source_classification: r.sourceClassification ? String(r.sourceClassification) : null,
          review_status: r.reviewStatus ? String(r.reviewStatus) : 'approved',
          boundary_review: r.boundaryReview ?? null,
          approximate_location: r.approximateLocation !== false,
          description: r.description ? String(r.description) : null,
          map_visible: r.mapVisible !== false,
          public_display: r.publicDisplay !== false,
          is_active: r.isActive !== false,
        };
        if (!row.id) delete row.id;
        if (dryRun) {
          if (id) {
            const { data: existing } = await admin.from('locations').select('id').eq('id', id).maybeSingle();
            if (existing) updated++; else created++;
          } else {
            created++;
          }
          continue;
        }
        try {
          if (id) {
            const { data: existing } = await admin.from('locations').select('id').eq('id', id).maybeSingle();
            if (existing) {
              const { error } = await admin.from('locations').update(row).eq('id', id);
              if (error) throw error;
              updated++;
            } else {
              const { error } = await admin.from('locations').insert(row);
              if (error) throw error;
              created++;
            }
          } else {
            const { error } = await admin.from('locations').insert(row);
            if (error) throw error;
            created++;
          }
        } catch (e) {
          errors.push(`${id || county}: ${String(e)}`);
          skipped++;
        }
      }
      if (!dryRun) {
        await writeAuditLog(admin, { actorUserId: caller.user.id, action: 'location.import', entityType: 'location', entityId: 'bulk', after: { created, updated, skipped, total: nodes.length }, ip, userAgent });
      }
      return json(request, { ok: true, data: { dryRun, created, updated, skipped, errors, total: nodes.length } });
    }

    case 'toggle_location_active': {
      const locationId = String(payload.locationId || '');
      if (!locationId) return errorResponse(request, 400, 'INVALID_ID', 'Invalid location id.');
      const { data: existing } = await admin.from('locations').select('is_active').eq('id', locationId).maybeSingle();
      const next = !(existing?.is_active === true);
      const { data, error } = await admin.from('locations').update({ is_active: next }).eq('id', locationId).select('*').single();
      if (error || !data) return errorResponse(request, 500, 'DB_ERROR', 'Could not toggle location.');
      return json(request, { ok: true, data });
    }

    case 'list_payment_transactions': {
      const filters = parsePaymentFilters(payload);
      const { data, error } = await admin.rpc('admin_list_payment_transactions', {
        p_search: filters.search,
        p_status: filters.status,
        p_from: filters.dateFrom,
        p_to: filters.dateTo,
        p_limit: filters.limit,
        p_offset: filters.offset,
      });
      if (error) return errorResponse(request, 500, 'DB_ERROR', 'Could not list payment transactions.');
      const result = (data ?? { total: 0, items: [] }) as { total?: number; items?: unknown[] };
      return json(request, {
        ok: true,
        data: {
          total: Number(result.total ?? 0),
          page: filters.page,
          pageSize: filters.pageSize,
          items: stripForbiddenAdminKeys(result.items ?? []),
        },
      });
    }

    case 'list_webhook_events': {
      const filters = parseWebhookFilters(payload);
      const { data, error } = await admin.rpc('admin_list_webhook_events', {
        p_search: filters.search,
        p_status: filters.status,
        p_verified: filters.verified,
        p_limit: filters.limit,
        p_offset: filters.offset,
      });
      if (error) return errorResponse(request, 500, 'DB_ERROR', 'Could not list webhook events.');
      const result = (data ?? { total: 0, items: [] }) as { total?: number; items?: unknown[] };
      return json(request, {
        ok: true,
        data: {
          total: Number(result.total ?? 0),
          page: filters.page,
          pageSize: filters.pageSize,
          items: stripForbiddenAdminKeys(result.items ?? []),
        },
      });
    }

    case 'list_contact_unlocks': {
      const filters = parseUnlockFilters(payload);
      const { data, error } = await admin.rpc('admin_list_contact_unlocks', {
        p_search: filters.search,
        p_limit: filters.limit,
        p_offset: filters.offset,
      });
      if (error) return errorResponse(request, 500, 'DB_ERROR', 'Could not list contact unlocks.');
      const result = (data ?? { total: 0, items: [] }) as { total?: number; items?: unknown[] };
      return json(request, {
        ok: true,
        data: {
          total: Number(result.total ?? 0),
          page: filters.page,
          pageSize: filters.pageSize,
          items: stripForbiddenAdminKeys(result.items ?? []),
        },
      });
    }

    case 'list_payment_audit_logs': {
      const filters = parseAuditFilters(payload);
      const { data, error } = await admin.rpc('admin_list_payment_audit_logs', {
        p_search: filters.search,
        p_action: filters.action,
        p_limit: filters.limit,
        p_offset: filters.offset,
      });
      if (error) return errorResponse(request, 500, 'DB_ERROR', 'Could not list payment audit logs.');
      const result = (data ?? { total: 0, items: [] }) as { total?: number; items?: unknown[] };
      return json(request, {
        ok: true,
        data: {
          total: Number(result.total ?? 0),
          page: filters.page,
          pageSize: filters.pageSize,
          items: stripForbiddenAdminKeys(result.items ?? []),
        },
      });
    }

    case 'get_payment_summary': {
      const { data, error } = await admin.rpc('admin_payment_summary');
      if (error) return errorResponse(request, 500, 'DB_ERROR', 'Could not load the payment summary.');
      return json(request, { ok: true, data: stripForbiddenAdminKeys(data ?? {}) });
    }

    case 'get_payment_settings': {
      const settings = await paymentSettingsPayload();
      if (!settings) return errorResponse(request, 500, 'DB_ERROR', 'Could not load payment settings.');
      return json(request, { ok: true, data: settings });
    }

    case 'set_payment_checkout_enabled': {
      if (typeof payload.enabled !== 'boolean') {
        return errorResponse(request, 400, 'INVALID_BODY', 'enabled must be true or false.');
      }
      const enabled = payload.enabled;
      const note = cleanText(payload.reason, 500);
      const { data: before, error: beforeError } = await admin
        .from('platform_settings')
        .select('live_checkout_enabled, live_checkout_note')
        .eq('id', true)
        .maybeSingle();
      if (beforeError || !before) {
        return errorResponse(request, 500, 'DB_ERROR', 'Could not load payment settings.');
      }
      const { error } = await admin
        .from('platform_settings')
        .update({
          live_checkout_enabled: enabled,
          live_checkout_note: note || null,
          updated_by: caller.user.id,
        })
        .eq('id', true);
      if (error) return errorResponse(request, 500, 'DB_ERROR', 'Could not update the payment switch.');
      await writeAuditLog(admin, {
        actorUserId: caller.user.id,
        action: 'payment_settings.checkout_changed',
        entityType: 'payment_settings',
        entityId: 'singleton',
        before: { live_checkout_enabled: before.live_checkout_enabled },
        after: { live_checkout_enabled: enabled, note: note || null },
        reason: note || (enabled ? 'Live checkout enabled by administrator.' : 'Live checkout disabled by administrator.'),
        ip,
        userAgent,
      });
      const settings = await paymentSettingsPayload();
      if (!settings) return errorResponse(request, 500, 'DB_ERROR', 'Could not load payment settings.');
      return json(request, { ok: true, data: settings });
    }

    case 'reconcile_payment': {
      const paymentId = cleanText(payload.paymentId, 64);
      const referenceInput = cleanText(payload.reference, 120);
      if (!paymentId && !referenceInput) {
        return errorResponse(request, 400, 'INVALID_BODY', 'paymentId or reference is required.');
      }
      if (paymentId && !isUuid(paymentId)) {
        return errorResponse(request, 400, 'INVALID_BODY', 'paymentId must be a valid payment id.');
      }
      const { data: payment, error: paymentError } = paymentId
        ? await admin
            .from('payments')
            .select('id, reference, status, amount_minor, currency, expires_at, verified_at, paystack_reference, reversed_at')
            .eq('id', paymentId)
            .maybeSingle()
        : await admin
            .from('payments')
            .select('id, reference, status, amount_minor, currency, expires_at, verified_at, paystack_reference, reversed_at')
            .eq('reference', referenceInput)
            .maybeSingle();
      if (paymentError) return errorResponse(request, 500, 'DB_ERROR', 'Could not load the payment.');
      if (!payment) return errorResponse(request, 404, 'NOT_FOUND', 'Payment not found.');

      const auditReconcile = async (outcome: string, extra: Record<string, unknown> = {}) => {
        await writeAuditLog(admin, {
          actorUserId: caller.user.id,
          action: 'payment.reconcile',
          entityType: 'payment',
          entityId: payment.id as string,
          before: {
            status: payment.status,
            verified_at: payment.verified_at,
            paystack_reference: payment.paystack_reference,
          },
          after: { reference: payment.reference, outcome, ...extra },
          reason: 'Server-side Paystack verification from admin dashboard.',
          ip,
          userAgent,
        });
      };

      if (!hasEnv('PAYSTACK_SECRET_KEY')) {
        await auditReconcile('not_configured');
        return errorResponse(request, 503, 'PAYSTACK_NOT_CONFIGURED', 'Paystack is not configured.');
      }

      const verified = await verifyPaystackTransaction(String(payment.reference));
      if (!verified.status || !verified.data) {
        await auditReconcile('gateway_unavailable', { message: verified.message ?? null });
        return errorResponse(
          request,
          502,
          'PAYSTACK_UNAVAILABLE',
          verified.message || 'Could not verify the payment with Paystack.'
        );
      }

      const tx = verified.data;
      const plan = planPaymentReconciliation(payment, tx, Date.now());
      let finalizeResult = null;
      if (plan.action === 'finalize') {
        finalizeResult = await finalizePaymentFromGateway(admin, {
          reference: String(payment.reference),
          paystackReference: plan.paystackReference,
          amountMinor: plan.amountMinor,
          currency: plan.currency,
          gatewayStatus: plan.gatewayStatus,
          gatewayResponse: plan.gatewayResponse,
          paidAt: plan.paidAt,
          source: 'admin_reconcile',
        });
        if (finalizeResult.result === 'error') {
          await auditReconcile('finalize_error', {
            gateway_status: tx.status ?? null,
            message: finalizeResult.error ?? 'finalization error',
          });
          return errorResponse(request, 500, 'FINALIZE_ERROR', 'Could not finalize the payment.');
        }
      }

      const { data: fresh } = await admin
        .from('payments')
        .select('id, reference, status, verified_at, reversed_at, amount_minor, currency')
        .eq('id', payment.id)
        .maybeSingle();
      const afterStatus = String(fresh?.status ?? payment.status);
      const unlockCreated = finalizeResult?.unlock_created === true;
      await auditReconcile(plan.outcome, {
        gateway_status: tx.status ?? null,
        gateway_reference: tx.reference ?? null,
        finalize_result: finalizeResult?.result ?? null,
        status_after: afterStatus,
        unlock_created: unlockCreated,
        message: plan.reason,
      });

      return json(request, {
        ok: true,
        data: {
          paymentId: payment.id,
          reference: payment.reference,
          beforeStatus: payment.status,
          status: afterStatus,
          outcome: plan.outcome,
          message: plan.reason,
          gatewayStatus: tx.status ?? null,
          finalizeResult: finalizeResult?.result ?? null,
          unlockCreated,
          verified: afterStatus === 'successful',
        },
      });
    }

    default:
      return errorResponse(request, 400, 'UNKNOWN_ACTION', `Unsupported admin action: ${body.action}`);
  }
});
