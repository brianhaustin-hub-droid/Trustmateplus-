import {
  ImageHostingProvider,
  MediaUploadStatus,
  VideoHostingProvider,
} from '../types';

/**
 * TrustMatePlus Media Storage Service Layer (Frontend Prototype)
 * -----------------------------------------------------------------------------
 * Reusable adapter architecture so production storage/video providers can be
 * connected later without rewriting marketplace or dashboard components.
 *
 * ACTIVE MODE IN THIS PROTOTYPE:
 * - `local_demo` (metadata saved in localStorage; temporary local video file
 *   previews kept strictly in browser memory / IndexedDB — NEVER raw binaries
 *   in localStorage).
 *
 * PLANNED PRODUCTION HOSTING PROVIDERS (NOT CONNECTED YET):
 * - Primary Video Host: FileMoon (https://filemoon.sx/)
 * - Secondary Video Host: Bunny Stream (https://bunny.net/stream/)
 * - Image & File Storage: Bunny Storage (https://bunny.net/storage/)
 *
 * SECURITY & COMPLIANCE:
 * - Never place API keys, FTP passwords, or storage secrets in frontend code.
 * - Perform signed uploads, webhook processing, deletions, and access control
 *   exclusively on a trusted backend using environment variables.
 * - No fabricated endpoints or fake remote uploads are used here.
 */

export const ACCEPTED_VIDEO_EXTENSIONS = ['mp4', 'mov', 'webm', 'm4v'];
export const ACCEPTED_VIDEO_MIME_LIST =
  'video/mp4,video/quicktime,video/webm,video/x-m4v,.mp4,.mov,.webm,.m4v';

export interface UploadVideoRequest {
  file: File;
  providerId: string;
  hostingProvider: VideoHostingProvider;
  onProgress?: (progress: number, status: MediaUploadStatus) => void;
}

export interface UploadVideoResponse {
  ok: boolean;
  hostingProvider: VideoHostingProvider;
  remoteAssetId: string;
  playbackUrl: string;
  embedUrl: string;
  duration: string;
  fileSize: number;
  fileName: string;
  mimeType: string;
  uploadStatus: MediaUploadStatus;
  hasLocalPreview: boolean;
  notice: string;
}

export interface UploadImageRequest {
  file: File;
  providerId: string;
  hostingProvider: ImageHostingProvider;
}

export interface UploadImageResponse {
  ok: boolean;
  hostingProvider: ImageHostingProvider;
  remoteAssetId: string;
  imageUrl: string;
  fileName: string;
  fileSize: number;
  notice: string;
}

export interface MediaStorageAdapter {
  providerKey: VideoHostingProvider | ImageHostingProvider;
  uploadVideo(request: UploadVideoRequest): Promise<UploadVideoResponse>;
  uploadImage(request: UploadImageRequest): Promise<UploadImageResponse>;
  deleteMedia(remoteAssetId: string, kind: 'video' | 'image'): Promise<{ ok: boolean; notice: string }>;
  getPlaybackUrl(remoteAssetId: string, fallbackUrl?: string): Promise<string>;
  getThumbnailUrl(remoteAssetId: string, fallbackUrl?: string): Promise<string>;
  getUploadStatus(remoteAssetId: string): Promise<{ status: MediaUploadStatus; progress: number }>;
}

/* ============================================================================
 * TEMPORARY BROWSER PREVIEW STORE (IndexedDB for local demo video blobs only)
 * Note: Temporary and non-persistent for production. Cleared if user clears
 * browser site data. Never used for localStorage or remote hosting claims.
 * ============================================================================ */

const IDB_NAME = 'trustmateplus_demo_media_previews';
const IDB_STORE = 'video_blobs';
const sessionObjectUrls = new Map<string, string>();

function openPreviewDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveTempVideoBlob(assetId: string, blob: Blob): Promise<string> {
  const existing = sessionObjectUrls.get(assetId);
  if (existing) {
    URL.revokeObjectURL(existing);
  }
  const objectUrl = URL.createObjectURL(blob);
  sessionObjectUrls.set(assetId, objectUrl);

  const db = await openPreviewDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(blob, assetId);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
  return objectUrl;
}

export async function getTempVideoBlobUrl(assetId: string): Promise<string | null> {
  const cached = sessionObjectUrls.get(assetId);
  if (cached) return cached;

  const db = await openPreviewDb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(assetId);
      req.onsuccess = () => {
        const result = req.result;
        if (result instanceof Blob) {
          const url = URL.createObjectURL(result);
          sessionObjectUrls.set(assetId, url);
          resolve(url);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function deleteTempVideoBlob(assetId: string): Promise<void> {
  const cached = sessionObjectUrls.get(assetId);
  if (cached) {
    URL.revokeObjectURL(cached);
    sessionObjectUrls.delete(assetId);
  }
  const db = await openPreviewDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(assetId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function validateVideoFile(file: File, maxSizeMb = 250): { ok: boolean; error?: string } {
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  const validExt = ACCEPTED_VIDEO_EXTENSIONS.includes(ext);
  const validMime = file.type.startsWith('video/');
  if (!validExt && !validMime) {
    return {
      ok: false,
      error: `Unsupported video format. Accepted formats: ${ACCEPTED_VIDEO_EXTENSIONS.map((x) => x.toUpperCase()).join(', ')}.`,
    };
  }
  if (file.size > maxSizeMb * 1024 * 1024) {
    return {
      ok: false,
      error: `File exceeds the configured ${maxSizeMb} MB prototype limit.`,
    };
  }
  return { ok: true };
}

export function readVideoDurationAndPoster(file: File): Promise<{ duration: string; posterDataUrl: string }> {
  return new Promise((resolve) => {
    const fallback = { duration: '0:00', posterDataUrl: '' };
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    video.src = url;

    const cleanup = () => {
      video.src = '';
      URL.revokeObjectURL(url);
    };

    const timer = window.setTimeout(() => {
      cleanup();
      resolve(fallback);
    }, 3500);

    video.onloadedmetadata = () => {
      const secs = Number.isFinite(video.duration) ? Math.max(0, Math.round(video.duration)) : 0;
      const mins = Math.floor(secs / 60);
      const rem = secs % 60;
      const formatted = `${mins}:${rem.toString().padStart(2, '0')}`;
      try {
        video.currentTime = Math.min(0.8, Math.max(0, (video.duration || 0) * 0.15));
      } catch {
        window.clearTimeout(timer);
        cleanup();
        resolve({ duration: formatted, posterDataUrl: '' });
      }
      video.onseeked = () => {
        window.clearTimeout(timer);
        let posterDataUrl = '';
        try {
          const canvas = document.createElement('canvas');
          canvas.width = 480;
          canvas.height = 270;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            posterDataUrl = canvas.toDataURL('image/jpeg', 0.78);
          }
        } catch {
          posterDataUrl = '';
        }
        cleanup();
        resolve({ duration: formatted, posterDataUrl });
      };
    };

    video.onerror = () => {
      window.clearTimeout(timer);
      cleanup();
      resolve(fallback);
    };
  });
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Could not read file.'));
    };
    reader.onerror = () => reject(new Error('File read error.'));
    reader.readAsDataURL(file);
  });
}

async function simulateProgress(
  onProgress?: (progress: number, status: MediaUploadStatus) => void
): Promise<void> {
  const steps: Array<{ p: number; s: MediaUploadStatus; delay: number }> = [
    { p: 18, s: 'uploading', delay: 140 },
    { p: 46, s: 'uploading', delay: 180 },
    { p: 79, s: 'uploading', delay: 180 },
    { p: 94, s: 'processing', delay: 220 },
    { p: 100, s: 'ready', delay: 120 },
  ];
  for (const step of steps) {
    await new Promise((r) => setTimeout(r, step.delay));
    onProgress?.(step.p, step.s);
  }
}

/* ============================================================================
 * ADAPTER 1: LOCAL DEMO MODE (Active in frontend prototype)
 * ============================================================================ */

export const LocalDemoMediaAdapter: MediaStorageAdapter = {
  providerKey: 'local_demo',

  async uploadVideo({ file, onProgress }) {
    const localKey = `demo-vid-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    onProgress?.(5, 'uploading');
    const [meta] = await Promise.all([
      readVideoDurationAndPoster(file),
      simulateProgress(onProgress),
    ]);
    const playbackUrl = await saveTempVideoBlob(localKey, file);
    return {
      ok: true,
      hostingProvider: 'local_demo',
      remoteAssetId: localKey,
      playbackUrl,
      embedUrl: '',
      duration: meta.duration,
      fileSize: file.size,
      fileName: file.name,
      mimeType: file.type || 'video/mp4',
      uploadStatus: 'ready',
      hasLocalPreview: true,
      notice:
        'Simulated local upload complete. Metadata is saved in localStorage; video preview is stored temporarily in your browser only.',
    };
  },

  async uploadImage({ file }) {
    const dataUrl = await fileToDataUrl(file);
    return {
      ok: true,
      hostingProvider: 'local_demo',
      remoteAssetId: `demo-img-${Date.now().toString(36)}`,
      imageUrl: dataUrl,
      fileName: file.name,
      fileSize: file.size,
      notice: 'Simulated local image upload complete (stored in browser preview state).',
    };
  },

  async deleteMedia(remoteAssetId, kind) {
    if (kind === 'video' && remoteAssetId) {
      await deleteTempVideoBlob(remoteAssetId);
    }
    return {
      ok: true,
      notice: 'Demo media entry removed from local browser state.',
    };
  },

  async getPlaybackUrl(remoteAssetId, fallbackUrl = '') {
    if (!remoteAssetId) return fallbackUrl;
    const blobUrl = await getTempVideoBlobUrl(remoteAssetId);
    return blobUrl || fallbackUrl;
  },

  async getThumbnailUrl(_remoteAssetId, fallbackUrl = '') {
    return fallbackUrl;
  },

  async getUploadStatus() {
    return { status: 'ready', progress: 100 };
  },
};

/* ============================================================================
 * ADAPTER 2: FILEMOON (Primary Planned Video Host — https://filemoon.sx/)
 * Placeholder adapter only. Do NOT invent endpoints or send real requests
 * until official documentation, upload method, and backend credentials exist.
 * ============================================================================ */

export const FileMoonAdapter: MediaStorageAdapter = {
  providerKey: 'filemoon',

  async uploadVideo({ file, onProgress }) {
    // Prototype fallback: explicitly mark as simulated demo upload rather than claiming a remote FileMoon upload
    const demo = await LocalDemoMediaAdapter.uploadVideo({
      file,
      providerId: 'planned',
      hostingProvider: 'local_demo',
      onProgress,
    });
    return {
      ...demo,
      hostingProvider: 'filemoon',
      remoteAssetId: `fm-pending-${demo.remoteAssetId}`,
      notice:
        'FileMoon is not connected yet. Saved locally as a simulated upload awaiting backend API integration.',
    };
  },

  async uploadImage() {
    throw new Error('FileMoon is planned for video hosting only. Use Bunny Storage for images.');
  },

  async deleteMedia(remoteAssetId, kind) {
    await deleteTempVideoBlob(remoteAssetId.replace(/^fm-pending-/, ''));
    return {
      ok: true,
      notice: `Removed local record for planned FileMoon ${kind}. Remote deletion requires backend API setup.`,
    };
  },

  async getPlaybackUrl(remoteAssetId, fallbackUrl = '') {
    const cleanId = remoteAssetId.replace(/^fm-pending-/, '');
    const localBlob = await getTempVideoBlobUrl(cleanId);
    return localBlob || fallbackUrl;
  },

  async getThumbnailUrl(_remoteAssetId, fallbackUrl = '') {
    return fallbackUrl;
  },

  async getUploadStatus() {
    return { status: 'ready', progress: 100 };
  },
};

/* ============================================================================
 * ADAPTER 3: BUNNY STREAM (Secondary Planned Video Host — https://bunny.net/stream/)
 * Placeholder adapter only — real calls must go through server-side routes.
 * ============================================================================ */

export const BunnyStreamAdapter: MediaStorageAdapter = {
  providerKey: 'bunny_stream',

  async uploadVideo({ file, onProgress }) {
    const demo = await LocalDemoMediaAdapter.uploadVideo({
      file,
      providerId: 'planned',
      hostingProvider: 'local_demo',
      onProgress,
    });
    return {
      ...demo,
      hostingProvider: 'bunny_stream',
      remoteAssetId: `bs-pending-${demo.remoteAssetId}`,
      notice:
        'Bunny Stream is not connected yet. Saved locally as a simulated upload awaiting backend API integration.',
    };
  },

  async uploadImage() {
    throw new Error('Bunny Stream is planned for video streaming. Use Bunny Storage for images.');
  },

  async deleteMedia(remoteAssetId, kind) {
    await deleteTempVideoBlob(remoteAssetId.replace(/^bs-pending-/, ''));
    return {
      ok: true,
      notice: `Removed local record for planned Bunny Stream ${kind}. Remote deletion requires backend API setup.`,
    };
  },

  async getPlaybackUrl(remoteAssetId, fallbackUrl = '') {
    const cleanId = remoteAssetId.replace(/^bs-pending-/, '');
    const localBlob = await getTempVideoBlobUrl(cleanId);
    return localBlob || fallbackUrl;
  },

  async getThumbnailUrl(_remoteAssetId, fallbackUrl = '') {
    return fallbackUrl;
  },

  async getUploadStatus() {
    return { status: 'ready', progress: 100 };
  },
};

/* ============================================================================
 * ADAPTER 4: BUNNY STORAGE (Planned Image & File Host — https://bunny.net/storage/)
 * Placeholder adapter only — never store Bunny Storage passwords in frontend code.
 * ============================================================================ */

export const BunnyStorageAdapter: MediaStorageAdapter = {
  providerKey: 'bunny_storage',

  async uploadVideo() {
    throw new Error('Use FileMoon or Bunny Stream adapters for video uploads.');
  },

  async uploadImage({ file, providerId }) {
    const demo = await LocalDemoMediaAdapter.uploadImage({
      file,
      providerId,
      hostingProvider: 'local_demo',
    });
    return {
      ...demo,
      hostingProvider: 'bunny_storage',
      remoteAssetId: `bst-pending-${demo.remoteAssetId}`,
      notice:
        'Bunny Storage is not connected yet. Saved locally as a simulated preview awaiting backend integration.',
    };
  },

  async deleteMedia() {
    return {
      ok: true,
      notice: 'Removed local image record. Remote Bunny Storage deletion requires backend integration.',
    };
  },

  async getPlaybackUrl(_remoteAssetId, fallbackUrl = '') {
    return fallbackUrl;
  },

  async getThumbnailUrl(_remoteAssetId, fallbackUrl = '') {
    return fallbackUrl;
  },

  async getUploadStatus() {
    return { status: 'ready', progress: 100 };
  },
};

export function getVideoAdapter(provider: VideoHostingProvider): MediaStorageAdapter {
  if (provider === 'filemoon') return FileMoonAdapter;
  if (provider === 'bunny_stream') return BunnyStreamAdapter;
  return LocalDemoMediaAdapter;
}

export function getImageAdapter(provider: ImageHostingProvider): MediaStorageAdapter {
  if (provider === 'bunny_storage') return BunnyStorageAdapter;
  return LocalDemoMediaAdapter;
}

/* Top-level convenience wrappers */
export async function uploadVideo(request: UploadVideoRequest): Promise<UploadVideoResponse> {
  return getVideoAdapter(request.hostingProvider).uploadVideo(request);
}

export async function uploadImage(request: UploadImageRequest): Promise<UploadImageResponse> {
  return getImageAdapter(request.hostingProvider).uploadImage(request);
}

export async function deleteMedia(
  provider: VideoHostingProvider | ImageHostingProvider,
  remoteAssetId: string,
  kind: 'video' | 'image'
): Promise<{ ok: boolean; notice: string }> {
  const adapter =
    kind === 'video'
      ? getVideoAdapter(provider as VideoHostingProvider)
      : getImageAdapter(provider as ImageHostingProvider);
  return adapter.deleteMedia(remoteAssetId, kind);
}

export async function getPlaybackUrl(
  provider: VideoHostingProvider,
  remoteAssetId: string,
  fallbackUrl?: string
): Promise<string> {
  return getVideoAdapter(provider).getPlaybackUrl(remoteAssetId, fallbackUrl);
}

export async function getThumbnailUrl(
  provider: VideoHostingProvider | ImageHostingProvider,
  remoteAssetId: string,
  fallbackUrl?: string
): Promise<string> {
  const adapter =
    provider === 'bunny_storage'
      ? BunnyStorageAdapter
      : getVideoAdapter(provider as VideoHostingProvider);
  return adapter.getThumbnailUrl(remoteAssetId, fallbackUrl);
}

export async function getUploadStatus(
  provider: VideoHostingProvider,
  remoteAssetId: string
): Promise<{ status: MediaUploadStatus; progress: number }> {
  return getVideoAdapter(provider).getUploadStatus(remoteAssetId);
}
