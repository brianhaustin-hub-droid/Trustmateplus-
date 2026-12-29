import { preflight } from '../_shared/cors.ts';
import { errorResponse, hasEnv, json, notConfigured } from '../_shared/http.ts';
import { adminClient, requireUser } from '../_shared/supabase.ts';
import { getR2Config, bucketName, abortMultipartUpload } from '../_shared/r2.ts';

Deno.serve(async (request) => {
  const pre = preflight(request);
  if (pre) return pre;
  if (request.method !== 'POST') return errorResponse(request, 405, 'METHOD_NOT_ALLOWED', 'Use POST.');
  if (!hasEnv('SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY')) return notConfigured(request, 'Supabase');
  if (!hasEnv('CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_R2_ACCESS_KEY_ID', 'CLOUDFLARE_R2_SECRET_ACCESS_KEY', 'CLOUDFLARE_R2_BUCKET_PRIVATE')) {
    return notConfigured(request, 'Cloudflare R2');
  }

  const admin = adminClient();
  const caller = await requireUser(request, admin);
  if (!caller) return errorResponse(request, 401, 'UNAUTHENTICATED', 'Sign in first.');

  const body = await request.json().catch(() => null) as { assetId?: string; uploadSessionId?: string } | null;
  if (!body?.assetId || !body.uploadSessionId) {
    return errorResponse(request, 400, 'INVALID_BODY', 'assetId and uploadSessionId are required.');
  }

  const { data: asset } = await admin
    .from('media_assets')
    .select('id, owner_user_id, provider_id, bucket, object_key')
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

  const { data: session } = await admin
    .from('media_upload_sessions')
    .select('id, r2_upload_id, upload_mode')
    .eq('id', body.uploadSessionId)
    .eq('media_asset_id', body.assetId)
    .maybeSingle();
  if (!session) return errorResponse(request, 404, 'NOT_FOUND', 'Upload session not found.');

  if (session.upload_mode === 'multipart' && session.r2_upload_id) {
    const cfg = getR2Config();
    const bucket = bucketName(cfg, asset.bucket as 'public' | 'private');
    await abortMultipartUpload(cfg, bucket, asset.object_key, session.r2_upload_id);
  }

  await admin.from('media_upload_sessions').update({ status: 'aborted' }).eq('id', body.uploadSessionId);
  await admin.from('media_assets').update({ lifecycle_status: 'archived', publication_status: 'unpublished' }).eq('id', body.assetId);

  return json(request, { ok: true, data: { aborted: true } });
});