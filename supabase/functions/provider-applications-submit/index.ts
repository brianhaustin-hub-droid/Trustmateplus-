// POST /functions/v1/provider-applications-submit   (PUBLIC — no login required)
// Accepts an administrator-reviewed provider application without creating any
// Supabase Auth user. The applicant's private details are stored server-side
// only and are never readable by anonymous visitors (RLS + no public grants).
//
// Security controls:
// - Strict server-side validation (names, phone, optional email, rates, location)
// - Honeypot field and maximum request size
// - Server-side rate limiting (hashed IP + hashed phone, stored hashes only)
// - Duplicate-application detection
// - CORS restricted to configured TrustMatePlus origins (shared helper)
import { preflight } from '../_shared/cors.ts';
import { clientIp, errorResponse, hasEnv, json, notConfigured } from '../_shared/http.ts';
import { adminClient } from '../_shared/supabase.ts';
import {
  isValidEmail,
  normalizePhoneE164,
  sha256Hex,
} from '../_shared/auth.ts';

const MAX_BODY_BYTES = 32 * 1024;
const WEEKDAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const MAX_IP_PER_HOUR = 8;
const MAX_PHONE_PER_DAY = 3;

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
    if (text && !out.some((existing) => existing.toLowerCase() === text.toLowerCase())) {
      out.push(text);
    }
    if (out.length >= maxItems) break;
  }
  return out;
}

function isUuid(value: unknown): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    String(value ?? '')
  );
}

function numberInRange(value: unknown, min: number, max: number): number | null {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max) return null;
  return Math.round(n * 100) / 100;
}

Deno.serve(async (request) => {
  const pre = preflight(request);
  if (pre) return pre;
  if (request.method !== 'POST') return errorResponse(request, 405, 'METHOD_NOT_ALLOWED', 'Use POST.');
  if (!hasEnv('SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY')) return notConfigured(request, 'Supabase');

  // Maximum request size (header check and real body check).
  const declaredLength = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    return errorResponse(request, 413, 'PAYLOAD_TOO_LARGE', 'The application is too large.');
  }
  const rawBody = await request.text().catch(() => '');
  if (rawBody.length > MAX_BODY_BYTES) {
    return errorResponse(request, 413, 'PAYLOAD_TOO_LARGE', 'The application is too large.');
  }
  let body: Record<string, unknown> | null = null;
  try {
    body = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    body = null;
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return errorResponse(request, 400, 'INVALID_BODY', 'Send a JSON application object.');
  }

  // Honeypot: hidden fields that a human visitor never fills in.
  if (cleanText(body.website, 200) || cleanText(body.companyWebsite, 200)) {
    return errorResponse(request, 400, 'INVALID_BODY', 'The application could not be accepted.');
  }

  const admin = adminClient();

  const { data: settings } = await admin
    .from('platform_settings')
    .select('enable_new_applications')
    .eq('id', true)
    .maybeSingle();
  if (settings && settings.enable_new_applications === false) {
    return errorResponse(request, 403, 'APPLICATIONS_CLOSED', 'New provider applications are currently closed.');
  }

  // --- Validate core fields -------------------------------------------------
  const fullName = cleanText(body.fullName, 120);
  const displayName = cleanText(body.displayName, 80);
  if (fullName.length < 2 || !/\s/.test(fullName)) {
    return errorResponse(request, 400, 'INVALID_NAME', 'Enter your full legal name.');
  }
  if (displayName.length < 2) {
    return errorResponse(request, 400, 'INVALID_DISPLAY_NAME', 'Enter a public display name.');
  }

  const phone = normalizePhoneE164(body.phonePrivate ?? body.phone);
  if (!phone) {
    return errorResponse(request, 400, 'INVALID_PHONE', 'Enter a valid Kenyan phone number, for example 0712345678.');
  }
  const whatsappRaw = cleanText(body.whatsappPrivate ?? body.whatsapp, 40);
  const whatsapp = whatsappRaw ? normalizePhoneE164(whatsappRaw) : phone;
  if (!whatsapp) {
    return errorResponse(request, 400, 'INVALID_WHATSAPP', 'Enter a valid WhatsApp number or leave it blank.');
  }

  const emailRaw = cleanText(body.email, 254).toLowerCase();
  if (emailRaw && !isValidEmail(emailRaw)) {
    return errorResponse(request, 400, 'INVALID_EMAIL', 'Enter a valid email address or leave it blank.');
  }

  const consents = [
    body.adultConfirmed === true,
    body.consentConfirmed === true,
    body.publicationConsent === true,
    body.platformRulesConfirmed === true,
    body.mediaRightsConfirmed === true,
  ];
  if (consents.some((ok) => !ok)) {
    return errorResponse(request, 400, 'CONSENT_REQUIRED', 'All required confirmations must be accepted.');
  }

  const countyId = cleanText(body.countyId, 120);
  const townId = cleanText(body.townId, 120);
  const neighbourhoodId = cleanText(body.neighbourhoodId, 120);
  if (!countyId || !townId) {
    return errorResponse(request, 400, 'LOCATION_REQUIRED', 'Select a county and a town or city.');
  }

  const [{ data: county }, { data: town }, { data: neighbourhood }] = await Promise.all([
    admin.from('locations').select('id, name, county, level, parent_id, county_id, is_active, public_display, review_status, boundary_review').eq('id', countyId).maybeSingle(),
    admin.from('locations').select('id, name, county, level, parent_id, county_id, town, is_active, public_display, review_status, boundary_review').eq('id', townId).maybeSingle(),
    neighbourhoodId
      ? admin.from('locations').select('id, name, level, parent_id, is_active, public_display, review_status, boundary_review').eq('id', neighbourhoodId).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const locationVisible = (row: Record<string, unknown> | null): row is Record<string, unknown> =>
    row !== null && row.is_active === true && row.public_display === true &&
    row.review_status === 'approved' && !row.boundary_review;
  if (!locationVisible(county) || county?.level !== 'county') {
    return errorResponse(request, 400, 'INVALID_LOCATION', 'Select a valid county.');
  }
  if (!locationVisible(town) || town?.level !== 'town' || (town?.parent_id !== countyId && town?.county_id !== countyId)) {
    return errorResponse(request, 400, 'INVALID_LOCATION', 'Select a town or city inside the chosen county.');
  }
  if (neighbourhoodId) {
    if (!locationVisible(neighbourhood) || neighbourhood?.level !== 'neighbourhood' || neighbourhood?.parent_id !== townId) {
      return errorResponse(request, 400, 'INVALID_LOCATION', 'Select a neighbourhood inside the chosen town.');
    }
  }

  // Categories may be sent as categoryIds (UUID) or categorySlugs.
  const categoryIdsInput = Array.isArray(body.categoryIds)
    ? body.categoryIds.map((v) => String(v)).filter(isUuid)
    : [];
  const categorySlugsInput = cleanStringArray(body.categorySlugs, 8, 80).map((s) => s.toLowerCase());
  if (categoryIdsInput.length === 0 && categorySlugsInput.length === 0) {
    return errorResponse(request, 400, 'CATEGORY_REQUIRED', 'Select at least one service category.');
  }
  const { data: activeCategories, error: catError } = await admin
    .from('categories')
    .select('id, slug, name')
    .eq('is_active', true);
  if (catError || !activeCategories) {
    return errorResponse(request, 500, 'DB_ERROR', 'Could not validate service categories.');
  }
  const resolvedCategoryIds = new Set<string>();
  for (const cat of activeCategories) {
    if (
      categoryIdsInput.includes(String(cat.id)) ||
      categorySlugsInput.includes(String(cat.slug).toLowerCase())
    ) {
      resolvedCategoryIds.add(String(cat.id));
    }
  }
  if (resolvedCategoryIds.size === 0) {
    return errorResponse(request, 400, 'INVALID_CATEGORY', 'Select at least one valid service category.');
  }
  if (resolvedCategoryIds.size > 6) {
    return errorResponse(request, 400, 'INVALID_CATEGORY', 'Select no more than six service categories.');
  }

  const shortBio = cleanText(body.shortBio ?? body.bio, 600);
  const description = cleanText(body.description, 3000);
  if (shortBio.length < 10) {
    return errorResponse(request, 400, 'INVALID_BIO', 'Add a short professional biography (at least 10 characters).');
  }
  if (description.length < 25) {
    return errorResponse(request, 400, 'INVALID_DESCRIPTION', 'Add a detailed description (at least 25 characters).');
  }
  const interests = cleanStringArray(body.interests, 15, 60);
  const languages = cleanStringArray(body.languages, 10, 40);
  if (languages.length === 0) {
    return errorResponse(request, 400, 'LANGUAGES_REQUIRED', 'List at least one language you speak.');
  }

  const hourlyRate = numberInRange(body.hourlyRateKes, 100, 500000);
  if (hourlyRate === null) {
    return errorResponse(request, 400, 'INVALID_RATE', 'Enter an hourly rate in KES.');
  }
  const eventRate = numberInRange(body.eventRateKes, 0, 2000000) ?? 0;
  const dailyRate = numberInRange(body.dailyRateKes, 0, 2000000) ?? 0;
  const minimumBookingDuration = cleanText(body.minimumBookingDuration, 80);
  if (minimumBookingDuration.length < 2) {
    return errorResponse(request, 400, 'INVALID_DURATION', 'Enter the minimum booking duration.');
  }
  const additionalRates: Array<{ label: string; amountKes: number }> = [];
  if (Array.isArray(body.additionalRates)) {
    for (const item of body.additionalRates.slice(0, 10)) {
      if (!item || typeof item !== 'object') continue;
      const row = item as Record<string, unknown>;
      const label = cleanText(row.label, 80);
      const amount = numberInRange(row.amountKes, 0, 2000000);
      if (label && amount !== null) additionalRates.push({ label, amountKes: amount });
    }
  }

  const availableDays = cleanStringArray(body.availableDays, 7, 12)
    .map((d) => d.toLowerCase())
    .filter((d) => WEEKDAYS.includes(d));
  if (availableDays.length === 0) {
    return errorResponse(request, 400, 'AVAILABILITY_REQUIRED', 'Select at least one available day.');
  }
  const availableHours = cleanText(body.availableHours, 200);
  if (availableHours.length < 2) {
    return errorResponse(request, 400, 'AVAILABILITY_REQUIRED', 'Enter your available hours.');
  }
  const preferredBookingArrangements = cleanText(body.preferredBookingArrangements, 500);

  // --- Rate limiting (hashed identifiers only) ------------------------------
  const ip = clientIp(request);
  const ipHash = ip ? await sha256Hex(`ip:${ip}`) : null;
  const phoneHash = await sha256Hex(`phone:${phone}`);
  const now = Date.now();
  const hourAgo = new Date(now - 60 * 60 * 1000).toISOString();
  const dayAgo = new Date(now - 24 * 60 * 60 * 1000).toISOString();

  const [ipCountResult, phoneCountResult] = await Promise.all([
    ipHash
      ? admin
          .from('provider_application_rate_limits')
          .select('id', { count: 'exact', head: true })
          .eq('ip_hash', ipHash)
          .eq('kind', 'submission')
          .gte('created_at', hourAgo)
      : Promise.resolve({ count: 0 }),
    admin
      .from('provider_application_rate_limits')
      .select('id', { count: 'exact', head: true })
      .eq('phone_hash', phoneHash)
      .eq('kind', 'submission')
      .gte('created_at', dayAgo),
  ]);
  if ((ipCountResult.count ?? 0) >= MAX_IP_PER_HOUR || (phoneCountResult.count ?? 0) >= MAX_PHONE_PER_DAY) {
    return errorResponse(request, 429, 'RATE_LIMITED', 'Too many applications. Please try again later.');
  }

  // --- Duplicate application detection --------------------------------------
  const { data: duplicate } = await admin
    .from('provider_applications')
    .select('id')
    .eq('phone_hash', phoneHash)
    .in('status', ['pending_review', 'more_info_required', 'approved'])
    .gte('submitted_at', new Date(now - 30 * 24 * 60 * 60 * 1000).toISOString())
    .limit(1)
    .maybeSingle();
  if (duplicate) {
    await admin.from('provider_application_rate_limits').insert({
      kind: 'validation_failure',
      ip_hash: ipHash,
      phone_hash: phoneHash,
    });
    return errorResponse(
      request,
      409,
      'DUPLICATE_APPLICATION',
      'An application for this phone number is already under review. Contact TrustMatePlus if you need to change it.'
    );
  }

  // --- Save private application ---------------------------------------------
  const { data: application, error } = await admin
    .from('provider_applications')
    .insert({
      user_id: null,
      reference: undefined,
      full_name: fullName,
      display_name: displayName,
      email: emailRaw,
      phone_private: phone,
      whatsapp_private: whatsapp,
      phone_hash: phoneHash,
      ip_hash: ipHash,
      city: cleanText(town?.name ?? town?.town ?? '', 120),
      neighborhood: neighbourhood ? cleanText(neighbourhood.name, 120) : null,
      county_id: countyId,
      town_id: townId,
      neighbourhood_id: neighbourhoodId || null,
      short_bio: shortBio,
      description,
      interests,
      languages,
      hourly_rate_kes: hourlyRate,
      event_rate_kes: eventRate,
      daily_rate_kes: dailyRate,
      minimum_booking_duration: minimumBookingDuration,
      additional_rates: additionalRates,
      available_days: availableDays,
      available_hours: availableHours,
      preferred_booking_arrangements: preferredBookingArrangements,
      availability_notes: `${availableDays.join(', ')} · ${availableHours}`,
      consent_confirmed: true,
      adult_confirmed: true,
      publication_consent: true,
      platform_rules_confirmed: true,
      media_rights_confirmed: true,
      contact_verification_status: 'unverified',
      creator_login_interest: body.creatorLoginInterest === true,
      status: 'pending_review',
      source: 'public_form',
    })
    .select('id, reference, status, submitted_at')
    .single();
  if (error || !application) {
    return errorResponse(request, 500, 'DB_ERROR', 'Could not save the application.');
  }

  if (resolvedCategoryIds.size > 0) {
    const { error: categoryError } = await admin
      .from('provider_application_categories')
      .insert(
        Array.from(resolvedCategoryIds).map((categoryId) => ({
          application_id: application.id,
          category_id: categoryId,
        }))
      );
    if (categoryError) {
      await admin.from('provider_applications').delete().eq('id', application.id);
      return errorResponse(request, 500, 'DB_ERROR', 'Could not save the application categories.');
    }
  }

  await admin.from('provider_application_rate_limits').insert({
    kind: 'submission',
    ip_hash: ipHash,
    phone_hash: phoneHash,
    reference: application.reference,
  });

  // Public response: reference and status only. Never return the legal name,
  // phone number, email or database row id.
  return json(request, {
    ok: true,
    data: {
      reference: application.reference,
      status: application.status,
      submittedAt: application.submitted_at,
    },
  });
});
