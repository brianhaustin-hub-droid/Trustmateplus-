// AWS Signature Version 4 helpers for Cloudflare R2 (S3-compatible).
// Used only inside Edge Functions; never expose credentials to browsers.

import type { R2Config } from './r2.ts';

function encoder() {
  return new TextEncoder();
}

async function sha256Hex(data: string | Uint8Array): Promise<string> {
  const bytes = typeof data === 'string' ? encoder().encode(data) : data;
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function hmacSha256(key: Uint8Array | string, data: string): Promise<Uint8Array> {
  const rawKey = typeof key === 'string' ? encoder().encode(key) : key;
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    rawKey,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', cryptoKey, encoder().encode(data));
  return new Uint8Array(signature);
}

function toHex(bytes: Uint8Array): string {
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function r2Host(cfg: R2Config): string {
  return new URL(cfg.endpoint).host;
}

function encodePathSegment(segment: string): string {
  return encodeURIComponent(segment).replace(/%2F/g, '/');
}

function canonicalUri(bucket: string, key: string): string {
  const encodedKey = key.split('/').map(encodePathSegment).join('/');
  return `/${bucket}/${encodedKey}`;
}

function iso8601Basic(date: Date): string {
  return date.toISOString().replace(/[:-]|\.\d{3}/g, '');
}

function shortDate(date: Date): string {
  return iso8601Basic(date).slice(0, 8);
}

async function signingKey(cfg: R2Config, date: Date): Promise<Uint8Array> {
  const kDate = await hmacSha256(encoder().encode('AWS4' + cfg.secretAccessKey), shortDate(date));
  const kRegion = await hmacSha256(kDate, cfg.region);
  const kService = await hmacSha256(kRegion, 's3');
  return hmacSha256(kService, 'aws4_request');
}

export async function presignPutUrl(
  cfg: R2Config,
  bucket: string,
  key: string,
  expiresSeconds: number,
  contentType?: string,
): Promise<string> {
  const now = new Date();
  const amzDate = iso8601Basic(now);
  const scope = `${shortDate(now)}/${cfg.region}/s3/aws4_request`;
  const credential = `${cfg.accessKeyId}/${scope}`;
  const host = r2Host(cfg);
  const uri = canonicalUri(bucket, key);

  const signedHeaders = contentType ? 'content-type;host' : 'host';
  const query: Record<string, string> = {
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': credential,
    'X-Amz-Date': amzDate,
    'X-Amz-Expires': String(expiresSeconds),
    'X-Amz-SignedHeaders': signedHeaders,
  };
  if (contentType) query['X-Amz-Content-Type'] = contentType;

  const canonicalQuery = Object.keys(query)
    .sort()
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(query[k])}`)
    .join('&');

  const canonicalHeaders = contentType
    ? `content-type:${contentType}\nhost:${host}\n`
    : `host:${host}\n`;
  const canonicalRequest = [
    'PUT',
    uri,
    canonicalQuery,
    canonicalHeaders,
    signedHeaders,
    'UNSIGNED-PAYLOAD',
  ].join('\n');

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    scope,
    await sha256Hex(canonicalRequest),
  ].join('\n');

  const keyBytes = await signingKey(cfg, now);
  const signature = toHex(await hmacSha256(keyBytes, stringToSign));

  return `https://${host}${uri}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}

export async function presignPartUrl(
  cfg: R2Config,
  bucket: string,
  key: string,
  uploadId: string,
  partNumber: number,
  expiresSeconds: number,
): Promise<string> {
  const now = new Date();
  const amzDate = iso8601Basic(now);
  const scope = `${shortDate(now)}/${cfg.region}/s3/aws4_request`;
  const credential = `${cfg.accessKeyId}/${scope}`;
  const host = r2Host(cfg);
  const uri = canonicalUri(bucket, key);

  const query: Record<string, string> = {
    'partNumber': String(partNumber),
    'uploadId': uploadId,
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': credential,
    'X-Amz-Date': amzDate,
    'X-Amz-Expires': String(expiresSeconds),
    'X-Amz-SignedHeaders': 'host',
  };

  const canonicalQuery = Object.keys(query)
    .sort()
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(query[k])}`)
    .join('&');

  const canonicalRequest = [
    'PUT',
    uri,
    canonicalQuery,
    `host:${host}\n`,
    'host',
    'UNSIGNED-PAYLOAD',
  ].join('\n');

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    scope,
    await sha256Hex(canonicalRequest),
  ].join('\n');

  const keyBytes = await signingKey(cfg, now);
  const signature = toHex(await hmacSha256(keyBytes, stringToSign));

  return `https://${host}${uri}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}

export async function r2SignedFetch(
  cfg: R2Config,
  method: string,
  bucket: string,
  key: string,
  init: RequestInit = {},
  query: Record<string, string> = {},
): Promise<Response> {
  const now = new Date();
  const amzDate = iso8601Basic(now);
  const scope = `${shortDate(now)}/${cfg.region}/s3/aws4_request`;
  const host = r2Host(cfg);
  const uri = canonicalUri(bucket, key);
  const payloadHash = await sha256Hex((init.body as string) ?? '');
  const headers = new Headers(init.headers ?? {});
  headers.set('host', host);
  headers.set('x-amz-date', amzDate);
  headers.set('x-amz-content-sha256', payloadHash);

  const signedHeaderNames = ['host', 'x-amz-content-sha256', 'x-amz-date'];
  const canonicalHeaders = signedHeaderNames
    .sort()
    .map((h) => `${h}:${headers.get(h)?.trim() ?? ''}\n`)
    .join('');
  const signedHeaders = signedHeaderNames.sort().join(';');

  const canonicalQuery = Object.keys(query)
    .sort()
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(query[k])}`)
    .join('&');

  const canonicalRequest = [
    method.toUpperCase(),
    uri,
    canonicalQuery,
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    scope,
    await sha256Hex(canonicalRequest),
  ].join('\n');

  const keyBytes = await signingKey(cfg, now);
  const signature = toHex(await hmacSha256(keyBytes, stringToSign));

  headers.set(
    'Authorization',
    `AWS4-HMAC-SHA256 Credential=${cfg.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
  );

  const url = `${cfg.endpoint}${uri}${canonicalQuery ? '?' + canonicalQuery : ''}`;
  return fetch(url, { ...init, headers });
}

// Convenience wrappers
export async function headObject(cfg: R2Config, bucket: string, key: string): Promise<Response> {
  return r2SignedFetch(cfg, 'HEAD', bucket, key);
}

export async function deleteObject(cfg: R2Config, bucket: string, key: string): Promise<Response> {
  return r2SignedFetch(cfg, 'DELETE', bucket, key);
}

export async function copyObject(
  cfg: R2Config,
  sourceBucket: string,
  sourceKey: string,
  destBucket: string,
  destKey: string,
): Promise<Response> {
  const source = `/${sourceBucket}/${sourceKey.split('/').map(encodePathSegment).join('/')}`;
  return r2SignedFetch(cfg, 'PUT', destBucket, destKey, {
    headers: { 'x-amz-copy-source': source },
  });
}

export async function createMultipartUpload(cfg: R2Config, bucket: string, key: string, contentType: string): Promise<string> {
  const res = await r2SignedFetch(cfg, 'POST', bucket, key, {
    headers: { 'Content-Type': contentType },
  }, { uploads: '' });
  const text = await res.text();
  const match = text.match(/<UploadId>([^<]+)<\/UploadId>/);
  if (!match) throw new Error('Could not create multipart upload.');
  return match[1];
}

export async function completeMultipartUpload(
  cfg: R2Config,
  bucket: string,
  key: string,
  uploadId: string,
  parts: Array<{ partNumber: number; etag: string }>,
): Promise<Response> {
  const body = `<CompleteMultipartUpload>${parts
    .map((p) => `<Part><PartNumber>${p.partNumber}</PartNumber><ETag>${p.etag}</ETag></Part>`)
    .join('')}</CompleteMultipartUpload>`;
  return r2SignedFetch(cfg, 'POST', bucket, key, {
    headers: { 'Content-Type': 'application/xml' },
    body,
  }, { uploadId });
}

export async function abortMultipartUpload(
  cfg: R2Config,
  bucket: string,
  key: string,
  uploadId: string,
): Promise<Response> {
  return r2SignedFetch(cfg, 'DELETE', bucket, key, {}, { uploadId });
}