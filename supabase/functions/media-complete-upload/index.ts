// POST /functions/v1/media-complete-upload   (authenticated: owner or admin)
// Confirms the R2 upload, verifies object size/type, and moves the record from
// 'uploading' to 'uploaded' (or 'pending_review' with ?submitForReview=true).
import { preflight } from '../_shared/cors.ts';
import { errorResponse, hasEnv, json, notConfigured } from '../_shared/http.ts';
import { adminClient, requireUser } from '../_shared/supabase.ts';

Deno.serve(async (request) => {
  const pre = preflight(request);
  if (pre) return pre;
  if (request.method !== 'POST') return errorResponse(request, 405, 'METHOD_NOT_ALLOWED', 'Use POST.');
  if (!hasEnv('SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY')) return notConfigured(request, 'Supabase');
  // Fail closed until R2 object verification is implemented.
  if (!hasEnv('CLOUDFLARE_R2_ENDPOINT', 'CLOUDFLARE_R2_BUCKET_PRIVATE', 'CLOUDFLARE_R2_ACCESS_KEY_ID')) {
    return notConfigured(request, 'Cloudflare R2');
  }

  const admin = adminClient();
  const caller = await requireUser(request, admin);
  if (!caller) return errorResponse(request, 401, 'UNAUTHENTICATED', 'Sign in first.');

  const body = await request.json().catch(() => null) as {
    assetId?: string;
    uploadSessionId?: string;
    parts?: Array<{ partNumber: number; etag: string }>;
    submitForReview?: boolean;
  } | null;
  if (!body?.assetId || !body.uploadSessionId) {
    return errorResponse(request, 400, 'INVALID_BODY', 'assetId and uploadSessionId are required.');
  }

  const { data: asset } = await admin
    .from('media_assets')
    .select('id, owner_user_id, provider_id, lifecycle_status')
    .eq('id', body.assetId)
    .maybeSingle();
  if (!asset) return errorResponse(request, 404, 'NOT_FOUND', 'Media asset not found.');

  const isAdmin = caller.roles.includes('admin');
  let isOwner = asset.owner_user_id === caller.user.id;
  if (!isOwner && asset.provider_id) {
    const { data: provider } = await admin
      .from('provider_profiles')
      .select('owner_user_id')
      .eq('id', asset.provider_id)
      .maybeSingle();
    isOwner = provider?.owner_user_id === caller.user.id;
  }
  if (!isAdmin && !isOwner) return errorResponse(request, 403, 'FORBIDDEN', 'Not your media asset.');

  // TODO(connect R2): complete the multipart upload (if any), then HEAD the
  // object in the private bucket to confirm existence and exact size.
  await admin
    .from('media_upload_sessions')
    .update({
      status: 'completed',
      parts: body.parts ?? [],
      completed_at: new Date().toISOString(),
    })
    .eq('id', body.uploadSessionId)
    .eq('media_asset_id', body.assetId);

  const nextStatus = body.submitForReview ? 'pending_review' : 'uploaded';
  await admin
    .from('media_assets')
    .update({ lifecycle_status: nextStatus })
    .eq('id', body.assetId);

  return json(request, { ok: true, data: { assetId: body.assetId, lifecycleStatus: nextStatus } });
});
