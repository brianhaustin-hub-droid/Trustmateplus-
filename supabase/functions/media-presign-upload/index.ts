// POST /functions/v1/media-presign-upload   (authenticated: provider or admin)
// Creates a media_assets row (private, draft) and returns a short-lived
// presigned R2 upload URL (single) or multipart part URLs (large videos).
import { preflight } from '../_shared/cors.ts';
import { errorResponse, hasEnv, json, notConfigured } from '../_shared/http.ts';
import { adminClient, requireUser } from '../_shared/supabase.ts';
import {
  bucketName,
  buildObjectKey,
  getR2Config,
  mediaPolicy,
  validateMediaUpload,
  presignPutUrl,
  presignPartUrl,
  createMultipartUpload,
} from '../_shared/r2.ts';

const R2_ENV = [
  'CLOUDFLARE_ACCOUNT_ID',
  'CLOUDFLARE_R2_ACCESS_KEY_ID',
  'CLOUDFLARE_R2_SECRET_ACCESS_KEY',
  'CLOUDFLARE_R2_BUCKET_PUBLIC',
  'CLOUDFLARE_R2_BUCKET_PRIVATE',
];

Deno.serve(async (request) => {
  const pre = preflight(request);
  if (pre) return pre;
  if (request.method !== 'POST') return errorResponse(request, 405, 'METHOD_NOT_ALLOWED', 'Use POST.');
  if (!hasEnv('SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY')) return notConfigured(request, 'Supabase');
  if (!hasEnv(...R2_ENV)) return notConfigured(request, 'Cloudflare R2');

  const admin = adminClient();
  const caller = await requireUser(request, admin);
  if (!caller) return errorResponse(request, 401, 'UNAUTHENTICATED', 'Sign in first.');

  const body = await request.json().catch(() => null) as {
    providerId?: string;
    applicationId?: string;
    kind?: 'image' | 'video';
    fileName?: string;
    mimeType?: string;
    sizeBytes?: number;
    multipart?: boolean;
    purpose?: string;
  } | null;
  if (!body || !body.kind || !body.fileName || !body.mimeType || !body.sizeBytes) {
    return errorResponse(request, 400, 'INVALID_BODY', 'kind, fileName, mimeType and sizeBytes are required.');
  }

  // Provider ownership check: providers may only upload for their own profile.
  const isAdmin = caller.roles.includes('admin');
  if (!isAdmin) {
    const { data: owned } = await admin
      .from('provider_profiles')
      .select('id')
      .eq('id', body.providerId ?? '')
      .eq('owner_user_id', caller.user.id)
      .maybeSingle();
    if (!owned) return errorResponse(request, 403, 'FORBIDDEN', 'You can only upload media for your own provider profile.');
  }

  const policy = mediaPolicy();
  const validation = validateMediaUpload({
    kind: body.kind,
    fileName: body.fileName,
    mimeType: body.mimeType,
    sizeBytes: body.sizeBytes,
    policy,
  });
  if (!validation.ok) return errorResponse(request, 400, 'INVALID_MEDIA', validation.error);

  const assetId = crypto.randomUUID();
  // Uploads always land in the PRIVATE bucket first. Publication copies to public later.
  const objectKey = buildObjectKey({
    tier: 'private',
    kind: body.kind,
    providerId: body.providerId ?? null,
    applicationId: body.applicationId ?? null,
    assetId,
    extension: validation.extension,
  });

  const uploadMode = body.kind === 'video' && body.multipart ? 'multipart' : 'single';
  const expiresAt = new Date(Date.now() + policy.presignTtlSeconds * 1000).toISOString();
  const cfg = getR2Config();
  const bucket = bucketName(cfg, 'private');

  const { error: insertError } = await admin.from('media_assets').insert({
    id: assetId,
    provider_id: body.providerId ?? null,
    application_id: body.applicationId ?? null,
    owner_user_id: caller.user.id,
    kind: body.kind,
    tier: 'private',
    bucket: 'private',
    object_key: objectKey,
    mime_type: body.mimeType,
    file_extension: validation.extension,
    size_bytes: body.sizeBytes,
    lifecycle_status: 'uploading',
    publication_status: 'unpublished',
    submitted_by_role: isAdmin ? 'admin' : 'provider',
    uploaded_by: caller.user.id,
  });
  if (insertError) return errorResponse(request, 500, 'DB_ERROR', 'Could not create the media record.');

  const { data: session, error: sessionError } = await admin
    .from('media_upload_sessions')
    .insert({
      media_asset_id: assetId,
      bucket: 'private',
      object_key: objectKey,
      upload_mode: uploadMode,
      part_size_bytes: uploadMode === 'multipart' ? policy.multipartPartSizeBytes : null,
      status: 'initialized',
      expires_at: expiresAt,
      created_by: caller.user.id,
    })
    .select('id')
    .single();
  if (sessionError || !session) return errorResponse(request, 500, 'DB_ERROR', 'Could not create the upload session.');

  let r2UploadId: string | null = null;
  let partUrls: Array<{ partNumber: number; url: string }> = [];
  let uploadUrl: string | null = null;

  if (uploadMode === 'single') {
    uploadUrl = await presignPutUrl(cfg, bucket, objectKey, policy.presignTtlSeconds, body.mimeType);
  } else {
    r2UploadId = await createMultipartUpload(cfg, bucket, objectKey, body.mimeType);
    const totalParts = Math.max(1, Math.ceil(body.sizeBytes / policy.multipartPartSizeBytes));
    for (let i = 1; i <= totalParts; i++) {
      const url = await presignPartUrl(cfg, bucket, objectKey, r2UploadId, i, policy.presignTtlSeconds);
      partUrls.push({ partNumber: i, url });
    }
  }

  await admin
    .from('media_upload_sessions')
    .update({ r2_upload_id: r2UploadId, status: 'uploading' })
    .eq('id', session.id);

  return json(request, {
    ok: true,
    data: {
      assetId,
      uploadSessionId: session.id,
      objectKey,
      bucket: 'private',
      uploadMode,
      expiresAt,
      uploadUrl,
      partSizeBytes: uploadMode === 'multipart' ? policy.multipartPartSizeBytes : null,
      partUrls,
      r2UploadId,
    },
  });
});
