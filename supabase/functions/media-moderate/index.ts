// POST /functions/v1/media-moderate   (authenticated: ADMIN ONLY)
// Actions: approve | publish | reject | archive
// Only 'publish' copies media to the public Cloudflare R2 bucket and makes it
// visible through CLOUDFLARE_R2_PUBLIC_DOMAIN. Every action writes an audit log.
import { preflight } from '../_shared/cors.ts';
import { errorResponse, hasEnv, json, notConfigured } from '../_shared/http.ts';
import { adminClient, requireAdmin, writeAuditLog } from '../_shared/supabase.ts';
import { getR2Config, bucketName, buildObjectKey, copyObject, deleteObject } from '../_shared/r2.ts';

Deno.serve(async (request) => {
  const pre = preflight(request);
  if (pre) return pre;
  if (request.method !== 'POST') return errorResponse(request, 405, 'METHOD_NOT_ALLOWED', 'Use POST.');
  if (!hasEnv('SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY')) return notConfigured(request, 'Supabase');
  if (!hasEnv('CLOUDFLARE_R2_PUBLIC_DOMAIN')) return notConfigured(request, 'Cloudflare R2');

  const admin = adminClient();
  const caller = await requireAdmin(request, admin);
  if (!caller) return errorResponse(request, 403, 'FORBIDDEN', 'Administrator access required.');

  const body = await request.json().catch(() => null) as {
    assetId?: string;
    action?: 'approve' | 'publish' | 'reject' | 'archive';
    reason?: string;
  } | null;
  if (!body?.assetId || !body.action) {
    return errorResponse(request, 400, 'INVALID_BODY', 'assetId and action are required.');
  }

  const { data: asset } = await admin
    .from('media_assets')
    .select('id, provider_id, kind, bucket, object_key, file_extension, lifecycle_status, rights_confirmed, consent_confirmed')
    .eq('id', body.assetId)
    .maybeSingle();
  if (!asset) return errorResponse(request, 404, 'NOT_FOUND', 'Media asset not found.');

  const now = new Date().toISOString();

  if (body.action === 'approve') {
    await admin
      .from('media_assets')
      .update({ lifecycle_status: 'approved', reviewed_by: caller.user.id, reviewed_at: now })
      .eq('id', asset.id);
  } else if (body.action === 'reject') {
    if (asset.bucket === 'public') {
      try {
        const cfg = getR2Config();
        await deleteObject(cfg, bucketName(cfg, 'public'), asset.object_key);
      } catch {
        // Keep metadata update even if object deletion fails; log via audit below.
      }
    }
    await admin
      .from('media_assets')
      .update({
        lifecycle_status: 'rejected',
        publication_status: 'unpublished',
        bucket: 'private',
        object_key: asset.original_object_key || asset.object_key,
        rejection_reason: body.reason ?? 'Rejected by administrator.',
        reviewed_by: caller.user.id,
        reviewed_at: now,
      })
      .eq('id', asset.id);
  } else if (body.action === 'archive') {
    if (asset.bucket === 'public') {
      try {
        const cfg = getR2Config();
        await deleteObject(cfg, bucketName(cfg, 'public'), asset.object_key);
      } catch {
        // Keep metadata update even if object deletion fails.
      }
    }
    await admin
      .from('media_assets')
      .update({
        lifecycle_status: 'archived',
        publication_status: 'unpublished',
        bucket: 'private',
        object_key: asset.original_object_key || asset.object_key,
        archived_at: now,
      })
      .eq('id', asset.id);
  } else {
    if (asset.lifecycle_status !== 'approved' && asset.lifecycle_status !== 'published') {
      return errorResponse(request, 409, 'NOT_APPROVED', 'Approve media before publishing.');
    }
    if (asset.kind === 'video' && (!asset.rights_confirmed || !asset.consent_confirmed)) {
      return errorResponse(request, 409, 'CONSENT_REQUIRED', 'Rights and provider consent are required before publishing video.');
    }
    if (asset.bucket !== 'public') {
      const cfg = getR2Config();
      const privateBucket = bucketName(cfg, 'private');
      const publicBucket = bucketName(cfg, 'public');
      const publicObjectKey = buildObjectKey({
        tier: 'public',
        kind: asset.kind as 'image' | 'video',
        providerId: asset.provider_id,
        assetId: asset.id,
        extension: asset.file_extension,
        purpose: asset.kind === 'video' ? 'video' : 'gallery',
      });
      const copyRes = await copyObject(cfg, privateBucket, asset.object_key, publicBucket, publicObjectKey);
      if (!copyRes.ok) {
        const text = await copyRes.text();
        return errorResponse(request, 502, 'R2_COPY_FAILED', text || 'Could not copy media to the public bucket.');
      }
      await admin
        .from('media_assets')
        .update({
          bucket: 'public',
          object_key: publicObjectKey,
          original_object_key: asset.object_key,
        })
        .eq('id', asset.id);
      asset.bucket = 'public';
      asset.object_key = publicObjectKey;
    }
    await admin
      .from('media_assets')
      .update({
        lifecycle_status: 'published',
        publication_status: 'published',
        published_at: now,
        reviewed_by: caller.user.id,
        reviewed_at: asset.lifecycle_status === 'approved' ? now : undefined,
      })
      .eq('id', asset.id);
  }

  await writeAuditLog(admin, {
    actorUserId: caller.user.id,
    action: `media.${body.action}`,
    entityType: 'media_asset',
    entityId: asset.id,
    before: { lifecycleStatus: asset.lifecycle_status, bucket: asset.bucket },
    after: { lifecycleStatus: body.action === 'publish' ? 'published' : body.action === 'reject' ? 'rejected' : body.action === 'archive' ? 'archived' : 'approved' },
    reason: body.reason ?? null,
  });

  const publicDomain = (Deno.env.get('CLOUDFLARE_R2_PUBLIC_DOMAIN') ?? '').replace(/\/+$/, '');
  return json(request, {
    ok: true,
    data: {
      lifecycleStatus: body.action === 'publish' ? 'published' : body.action === 'reject' ? 'rejected' : body.action === 'archive' ? 'archived' : 'approved',
      publicUrl: body.action === 'publish' ? `${publicDomain}/${asset.object_key}` : null,
    },
  });
});
