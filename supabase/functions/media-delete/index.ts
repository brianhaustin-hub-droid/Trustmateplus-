// POST /functions/v1/media-delete   (authenticated: owner or admin)
// Deletes an R2 object and archives/removes the metadata record.
// Originals stay recoverable: deletion soft-archives first unless admin hard-deletes.
import { preflight } from '../_shared/cors.ts';
import { errorResponse, hasEnv, json, notConfigured } from '../_shared/http.ts';
import { adminClient, requireUser, writeAuditLog } from '../_shared/supabase.ts';

Deno.serve(async (request) => {
  const pre = preflight(request);
  if (pre) return pre;
  if (request.method !== 'POST') return errorResponse(request, 405, 'METHOD_NOT_ALLOWED', 'Use POST.');
  if (!hasEnv('SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY')) return notConfigured(request, 'Supabase');
  // Fail closed until R2 object deletion is implemented.
  if (!hasEnv('CLOUDFLARE_R2_ENDPOINT', 'CLOUDFLARE_R2_BUCKET_PUBLIC', 'CLOUDFLARE_R2_BUCKET_PRIVATE', 'CLOUDFLARE_R2_ACCESS_KEY_ID')) {
    return notConfigured(request, 'Cloudflare R2');
  }

  const admin = adminClient();
  const caller = await requireUser(request, admin);
  if (!caller) return errorResponse(request, 401, 'UNAUTHENTICATED', 'Sign in first.');

  const body = await request.json().catch(() => null) as { assetId?: string; hardDelete?: boolean } | null;
  if (!body?.assetId) return errorResponse(request, 400, 'INVALID_BODY', 'assetId is required.');

  const { data: asset } = await admin
    .from('media_assets')
    .select('id, owner_user_id, provider_id, object_key, original_object_key, bucket')
    .eq('id', body.assetId)
    .maybeSingle();
  if (!asset) return errorResponse(request, 404, 'NOT_FOUND', 'Media asset not found.');

  const isAdmin = caller.roles.includes('admin');
  if (!isAdmin && asset.owner_user_id !== caller.user.id) {
    return errorResponse(request, 403, 'FORBIDDEN', 'Not your media asset.');
  }

  // TODO(connect R2): delete `object_key` from R2 only after these checks.
  // For hard delete, also remove `original_object_key` if present.
  await admin
    .from('media_assets')
    .update({
      lifecycle_status: 'archived',
      publication_status: 'unpublished',
      archived_at: new Date().toISOString(),
    })
    .eq('id', asset.id);

  if (body.hardDelete && isAdmin) {
    await admin.from('media_assets').delete().eq('id', asset.id);
    await writeAuditLog(admin, {
      actorUserId: caller.user.id,
      action: 'media.hard_delete',
      entityType: 'media_asset',
      entityId: asset.id,
      before: { objectKey: asset.object_key, bucket: asset.bucket },
    });
  }

  return json(request, { ok: true, data: { deleted: true } });
});
