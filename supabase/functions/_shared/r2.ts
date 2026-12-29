// Cloudflare R2 shared helpers (S3-compatible API).
// NOT CONNECTED. Configure the CLOUDFLARE_R2_* backend secrets first.
// R2 stores objects only: it does not transcode video or create HLS/DASH.

export const IMAGE_MIME_BY_EXT: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

export const VIDEO_MIME_BY_EXT: Record<string, string> = {
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  m4v: 'video/x-m4v',
};

export interface R2Config {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketPublic: string;
  bucketPrivate: string;
  endpoint: string;
  publicDomain: string;
  region: string;
}

export function getR2Config(): R2Config {
  const cfg: R2Config = {
    accountId: Deno.env.get('CLOUDFLARE_ACCOUNT_ID') ?? '',
    accessKeyId: Deno.env.get('CLOUDFLARE_R2_ACCESS_KEY_ID') ?? '',
    secretAccessKey: Deno.env.get('CLOUDFLARE_R2_SECRET_ACCESS_KEY') ?? '',
    bucketPublic: Deno.env.get('CLOUDFLARE_R2_BUCKET_PUBLIC') ?? '',
    bucketPrivate: Deno.env.get('CLOUDFLARE_R2_BUCKET_PRIVATE') ?? '',
    endpoint:
      Deno.env.get('CLOUDFLARE_R2_ENDPOINT') ??
      `https://${Deno.env.get('CLOUDFLARE_ACCOUNT_ID') ?? ''}.r2.cloudflarestorage.com`,
    publicDomain: (Deno.env.get('CLOUDFLARE_R2_PUBLIC_DOMAIN') ?? '').replace(/\/+$/, ''),
    region: Deno.env.get('CLOUDFLARE_R2_REGION') ?? 'auto',
  };
  const required: (keyof R2Config)[] = ['accountId', 'accessKeyId', 'secretAccessKey', 'bucketPublic', 'bucketPrivate', 'endpoint'];
  const missing = required.filter((key) => !cfg[key]);
  if (missing.length > 0) {
    throw new Error(`Cloudflare R2 is not configured. Missing: ${missing.join(', ')}`);
  }
  return cfg;
}

export function bucketName(cfg: R2Config, tier: 'public' | 'private'): string {
  return tier === 'public' ? cfg.bucketPublic : cfg.bucketPrivate;
}

/**
 * All newly uploaded objects go to the PRIVATE bucket first. Only approved
 * and published media is copied to the public bucket by media-moderate.
 * Paths never contain emails, phone numbers, passwords or personal names.
 */
export function buildObjectKey(params: {
  tier: 'public' | 'private';
  kind: 'image' | 'video';
  providerId?: string | null;
  applicationId?: string | null;
  assetId: string;
  extension: string;
  purpose?: 'profile' | 'gallery' | 'video' | 'thumbnail' | 'category' | 'original' | 'application';
}): string {
  const ext = params.extension.toLowerCase().replace(/[^a-z0-9]/g, '');
  const provider = params.providerId ?? 'unassigned';
  if (params.kind === 'video') {
    if (params.tier === 'public') return `public/providers/${provider}/videos/${params.assetId}.${ext}`;
    if (params.purpose === 'thumbnail') return `private/providers/${provider}/thumbnails/${params.assetId}.${ext}`;
    return `private/videos/${provider}/originals/${params.assetId}.${ext}`;
  }
  if (params.tier === 'public') {
    if (params.purpose === 'gallery') return `public/providers/${provider}/gallery/${params.assetId}.${ext}`;
    if (params.purpose === 'category') return `public/categories/${params.assetId}.${ext}`;
    return `public/providers/${provider}/profile/${params.assetId}.${ext}`;
  }
  if (params.applicationId) return `private/applications/${params.applicationId}/${params.assetId}`;
  return `private/providers/${provider}/pending/${params.assetId}.${ext}`;
}

export interface MediaPolicy {
  maxImageBytes: number;
  maxVideoBytes: number;
  presignTtlSeconds: number;
  multipartPartSizeBytes: number;
  acceptedImageExt: string[];
  acceptedVideoExt: string[];
}

export function mediaPolicy(): MediaPolicy {
  const mb = 1024 * 1024;
  const partMb = Number(Deno.env.get('MEDIA_MULTIPART_PART_SIZE_MB') ?? '8') || 8;
  return {
    maxImageBytes: (Number(Deno.env.get('MEDIA_MAX_IMAGE_SIZE_MB') ?? '10') || 10) * mb,
    maxVideoBytes: (Number(Deno.env.get('MEDIA_MAX_VIDEO_SIZE_MB') ?? '250') || 250) * mb,
    presignTtlSeconds: Number(Deno.env.get('MEDIA_PRESIGN_TTL_SECONDS') ?? '300') || 300,
    multipartPartSizeBytes: partMb * mb,
    acceptedImageExt: Object.keys(IMAGE_MIME_BY_EXT),
    acceptedVideoExt: Object.keys(VIDEO_MIME_BY_EXT),
  };
}

/** Validates extension and MIME type together; returns a safe extension. */
export function validateMediaUpload(params: {
  kind: 'image' | 'video';
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  policy?: MediaPolicy;
}): { ok: true; extension: string } | { ok: false; error: string } {
  const policy = params.policy ?? mediaPolicy();
  const extension = (params.fileName.split('.').pop() ?? '').toLowerCase();
  const mime = params.mimeType.toLowerCase().split(';')[0].trim();

  if (params.kind === 'image') {
    const allowed = policy.acceptedImageExt;
    if (!allowed.includes(extension) || IMAGE_MIME_BY_EXT[extension] !== mime) {
      return { ok: false, error: 'Unsupported image type. Use JPG, PNG or WEBP with a matching MIME type.' };
    }
    if (params.sizeBytes <= 0 || params.sizeBytes > policy.maxImageBytes) {
      return { ok: false, error: 'Image exceeds the configured size limit.' };
    }
  } else {
    const allowed = policy.acceptedVideoExt;
    if (!allowed.includes(extension) || VIDEO_MIME_BY_EXT[extension] !== mime) {
      return { ok: false, error: 'Unsupported video type. Use MP4, MOV, WEBM or M4V with a matching MIME type.' };
    }
    if (params.sizeBytes <= 0 || params.sizeBytes > policy.maxVideoBytes) {
      return { ok: false, error: 'Video exceeds the configured size limit.' };
    }
  }
  return { ok: true, extension };
}

/**
 * TODO(connect R2): sign requests with AWS Signature Version 4
 * (for example with `npm:aws4fetch`) using getR2Config().
 * - Single upload: presigned PUT URL, expires in MEDIA_PRESIGN_TTL_SECONDS.
 * - Large video: CreateMultipartUpload + presigned UploadPart URLs.
 * - Public delivery uses CLOUDFLARE_R2_PUBLIC_DOMAIN only, never r2.dev.
 */
export const R2_SIGNER_NOT_CONNECTED = false;

export * from './r2-sign.ts';
