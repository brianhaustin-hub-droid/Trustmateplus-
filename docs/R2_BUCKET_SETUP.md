# Cloudflare R2 Bucket Setup Instructions

Cloudflare R2 is the only file-storage provider for TrustMatePlus. Do not use
Supabase Storage, FileMoon, Byse, Bunny Storage or Bunny Stream. Do not connect
a real R2 account in this phase.

## 1. Buckets

Create two buckets in the Cloudflare Dashboard → R2 Object Storage:

| Variable | Suggested name | Access |
| --- | --- | --- |
| `CLOUDFLARE_R2_BUCKET_PUBLIC` | `trustmateplus-media-public` | Public only through a custom domain |
| `CLOUDFLARE_R2_BUCKET_PRIVATE` | `trustmateplus-media-private` | Private, no public access |

Do not enable the `r2.dev` public URL for either bucket. Do not attach a custom
domain to the private bucket. Location: Automatic.

## 2. S3 API credentials

1. R2 → Manage R2 API Tokens → Create API Token.
2. Permission: Object Read & Write, scoped to the two buckets only.
3. Copy Account ID, Access Key ID and Secret Access Key directly into Supabase
   Edge Function secrets. Never place them in frontend variables or source files.
4. Set `CLOUDFLARE_R2_ENDPOINT` to
   `https://<CLOUDFLARE_ACCOUNT_ID>.r2.cloudflarestorage.com` and
   `CLOUDFLARE_R2_REGION=auto`.

## 3. Public delivery custom domain

1. Public bucket → Settings → Custom Domains → Connect Domain.
2. Add `media.trustmateplus.ke` (or your chosen subdomain). Cloudflare manages
   DNS and TLS.
3. Set `CLOUDFLARE_R2_PUBLIC_DOMAIN=https://media.trustmateplus.ke`.
4. Delivery URLs are `${CLOUDFLARE_R2_PUBLIC_DOMAIN}/${objectKey}`. Never use
   `r2.dev` in production.

### Cache rules (Cloudflare zone → Caching → Cache Rules)

- Public media paths: `Cache-Control: public, max-age=31536000, immutable`
  because every object has a unique ID in its path.
- Range requests: keep R2 and Cloudflare cache behavior default so video
  seeking works through HTTP range requests.
- Optional: Browser Cache TTL 1 year for public media paths.
- Never cache private bucket responses at the edge.

## 4. CORS configuration

Apply this CORS policy to BOTH buckets (R2 → Bucket → Settings → CORS Policy).
Replace origins with the real TrustMatePlus origins. Remove the localhost entry
for production.

```json
[
  {
    "AllowedOrigins": [
      "https://www.trustmateplus.ke",
      "https://trustmateplus.ke"
    ],
    "AllowedMethods": ["PUT", "GET", "HEAD"],
    "AllowedHeaders": ["Content-Type", "Content-MD5", "Range"],
    "ExposeHeaders": ["ETag", "Content-Length", "Content-Range", "Accept-Ranges"],
    "MaxAgeSeconds": 3600
  }
]
```

Presigned URLs limit what each browser upload can do (method, bucket, key,
expiry). CORS limits which websites can use them.

## 5. Upload rules enforced by the backend

- Extension and MIME type must match: JPG/JPEG/PNG/WEBP images; MP4/MOV/WEBM/M4V
  videos.
- Default size limits: images 10 MB, videos 250 MB (configurable via secrets).
- Presigned URL lifetime: 300 seconds (configurable).
- Large videos use multipart uploads (8 MB parts, configurable) with resumable
  part URLs and an abort action.
- The caller must own the provider profile or be an administrator.
- Publication status is checked before publishing; uploads never go public
  directly.

## 6. Object path convention

Generated identifiers only. No emails, phone numbers, passwords or personal
names in object keys.

```
public/providers/{providerId}/profile/{assetId}.webp
public/providers/{providerId}/gallery/{assetId}.webp
public/providers/{providerId}/videos/{assetId}.mp4
public/categories/{assetId}.webp
private/applications/{applicationId}/{assetId}
private/providers/{providerId}/pending/{assetId}.webp
private/videos/{providerId}/originals/{assetId}.mp4
private/providers/{providerId}/thumbnails/{assetId}.webp
```

Helper: `buildObjectKey()` in `supabase/functions/_shared/r2.ts`.

## 7. Media lifecycle

1. Upload to the private bucket.
2. `media-complete-upload` sets `uploaded` or `pending_review`.
3. Admin approves (`approved`) or rejects (`rejected`).
4. `media-moderate` with `publish` copies the object to the public bucket at the
   matching public path and sets `published`.
5. Archive/reject moves the public copy back out of public delivery and keeps
   the original recoverable in the private bucket.

## 8. Usage and cost controls

- Tier: Cloudflare R2 Standard.
- Initial allowance: 10 GB (`R2_QUOTA_GB=10`). No automatic purchase.
- Warning thresholds: 70%, 85%, 95% (`R2_WARNING_THRESHOLDS_PERCENT`).
- Admin dashboard shows total/public/private bytes, image and video counts,
  upload/read operations and failed uploads.
- Backend job (to be scheduled with `STORAGE_USAGE_SYNC_SCHEDULE`) records
  snapshots in `storage_usage_snapshots` and alerts admins at each threshold.

## 9. Video playback limitations

R2 stores objects; it does not transcode video or generate HLS/DASH renditions.
Published MP4 files play directly through the custom domain with range requests.
If a dedicated streaming service is needed later, replace only the media
adapter behind `MediaStorageService` and keep R2 as the object store.
