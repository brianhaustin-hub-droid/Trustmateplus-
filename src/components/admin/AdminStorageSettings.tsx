import React from 'react';
import { HardDrive, ShieldCheck, ExternalLink, AlertCircle, AlertTriangle } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  ImageHostingProvider,
  StorageConnectionStatus,
  VideoHostingProvider,
} from '../../types';
import { formatFileSize } from '../../services/mediaStorageService';

const STATUS_LABEL: Record<StorageConnectionStatus, string> = {
  not_connected: 'Not connected',
  configuration_pending: 'Configuration pending',
  connected: 'Connected',
  error: 'Error',
};

const STATUS_COLOR: Record<StorageConnectionStatus, string> = {
  not_connected: 'text-[#737373]',
  configuration_pending: 'text-[#262626]',
  connected: 'text-[#16864A]',
  error: 'text-[#E1306C]',
};

export const AdminStorageSettings: React.FC = () => {
  const { db, updateStorageSettings } = useApp();
  const ss = db.storageSettings;
  const quotaBytes = Math.max(1, ss.quotaGb) * 1024 * 1024 * 1024;
  const usagePercent = Math.min(100, (ss.usage.totalBytes / quotaBytes) * 100);
  const activeWarning = [...ss.warningThresholdsPercent]
    .sort((a, b) => b - a)
    .find((threshold) => usagePercent >= threshold);

  const updateServiceStatus = (
    serviceId: 'r2_public' | 'r2_private',
    status: StorageConnectionStatus
  ) => {
    updateStorageSettings({
      services: ss.services.map((s) => (s.id === serviceId ? { ...s, status } : s)),
    });
  };

  const updateUsage = (updates: Partial<typeof ss.usage>) => {
    updateStorageSettings({
      usage: { ...ss.usage, ...updates, updatedAt: new Date().toISOString() },
    });
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="bg-white rounded-xl border border-[#DBDBDB] p-6 space-y-4">
        <div className="flex items-start gap-3">
          <span className="w-10 h-10 rounded-lg bg-[#262626] text-white flex items-center justify-center shrink-0">
            <HardDrive className="w-5 h-5" />
          </span>
          <div>
            <h2 className="font-display text-xl font-semibold text-[#262626]">
              Cloudflare R2 media storage
            </h2>
            <p className="text-sm text-[#737373] mt-0.5 leading-relaxed">
              Cloudflare R2 is the planned file-storage provider for all TrustMatePlus photos and
              videos. Supabase stores database records only and is not used for file storage. Uploads
              run through backend-generated short-lived presigned URLs; R2 keys stay in backend
              secrets and are never exposed to the browser.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-3 border-t border-[#DBDBDB]">
          <div>
            <label className="block text-xs font-semibold text-[#262626] mb-1">
              Planned video storage
            </label>
            <select
              value={ss.primaryVideoHost}
              onChange={(e) =>
                updateStorageSettings({ primaryVideoHost: e.target.value as VideoHostingProvider })
              }
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
            >
              <option value="r2_public">Cloudflare R2 public bucket (planned)</option>
              <option value="local_demo">Local demo mode</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#262626] mb-1">
              Planned image storage
            </label>
            <select
              value={ss.imageStorageHost}
              onChange={(e) =>
                updateStorageSettings({ imageStorageHost: e.target.value as ImageHostingProvider })
              }
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
            >
              <option value="r2_public">Cloudflare R2 public bucket (planned)</option>
              <option value="local_demo">Local demo mode</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#262626] mb-1">
              Storage provider
            </label>
            <input
              value="Cloudflare R2 Standard (fixed)"
              readOnly
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#EFEFEF] text-[#737373]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
          <div>
            <label className="block text-xs font-semibold text-[#262626] mb-1">
              Max video size (MB)
            </label>
            <input
              type="number"
              min={10}
              max={2000}
              value={ss.maxVideoSizeMb}
              onChange={(e) => updateStorageSettings({ maxVideoSizeMb: Number(e.target.value) || 250 })}
              className="w-full px-3 py-2 font-mono-num text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
            />
          </div>
          <div className="flex items-end pb-2">
            <label className="flex items-center gap-2.5 text-sm text-[#262626] cursor-pointer">
              <input
                type="checkbox"
                checked={ss.requireConsentForPublish}
                onChange={(e) =>
                  updateStorageSettings({ requireConsentForPublish: e.target.checked })
                }
                className="accent-[#262626]"
              />
              <span>Require rights &amp; consent check before publishing videos</span>
            </label>
          </div>
        </div>
      </div>

      {/* Usage and cost controls */}
      <div className="bg-white rounded-xl border border-[#DBDBDB] p-6 space-y-4">
        <div>
          <h3 className="font-display text-lg font-semibold text-[#262626]">
            Storage usage and cost controls
          </h3>
          <p className="text-xs text-[#737373] mt-1 leading-relaxed">
            Cloudflare R2 Standard starts with a {ss.quotaGb} GB free allowance. TrustMatePlus never
            buys extra storage automatically. The backend will fill these counters from R2 usage
            reports; the values below are manual placeholders until then.
          </p>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-[#262626]">
            <span>
              {formatFileSize(ss.usage.totalBytes)} of {ss.quotaGb} GB used
            </span>
            <span className="font-mono-num">{usagePercent.toFixed(1)}%</span>
          </div>
          <div className="w-full h-2.5 rounded-full bg-[#DBDBDB] overflow-hidden">
            <div
              className={`h-full transition-all duration-200 ${
                activeWarning && activeWarning >= 95
                  ? 'bg-[#E1306C]'
                  : activeWarning && activeWarning >= 85
                  ? 'bg-[#D97706]'
                  : 'bg-[#262626]'
              }`}
              style={{ width: `${usagePercent}%` }}
            />
          </div>
          <p className="text-[11px] text-[#737373]">
            Warning thresholds: {ss.warningThresholdsPercent.join('% / ')}% of the initial free
            allowance.
          </p>
          {activeWarning && (
            <div className="flex items-start gap-2 rounded-lg bg-[#FFF4E5] border border-[#FFE2B2] px-3 py-2 text-xs text-[#873800]">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Storage has reached the {activeWarning}% warning threshold. Review large or unused
                media before uploading more. No extra storage is purchased automatically.
              </span>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
          {[
            { label: 'Public bucket', bytes: ss.usage.publicBytes },
            { label: 'Private bucket', bytes: ss.usage.privateBytes },
            { label: 'Images', count: ss.usage.imageCount },
            { label: 'Videos', count: ss.usage.videoCount },
          ].map((item) => (
            <div key={item.label} className="rounded-lg border border-[#DBDBDB] bg-[#FAFAFA] p-3">
              <p className="text-[11px] text-[#737373]">{item.label}</p>
              <p className="font-mono-num text-sm font-semibold text-[#262626] mt-0.5">
                {typeof item.bytes === 'number' ? formatFileSize(item.bytes) : item.count}
              </p>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-[#737373] mb-1">
              Upload operations
            </label>
            <input
              type="number"
              min={0}
              value={ss.usage.uploadOperations}
              onChange={(e) => updateUsage({ uploadOperations: Math.max(0, Number(e.target.value) || 0) })}
              className="w-full px-3 py-2 font-mono-num text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[#737373] mb-1">
              Download/read operations
            </label>
            <input
              type="number"
              min={0}
              value={ss.usage.readOperations}
              onChange={(e) => updateUsage({ readOperations: Math.max(0, Number(e.target.value) || 0) })}
              className="w-full px-3 py-2 font-mono-num text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[#737373] mb-1">
              Failed uploads
            </label>
            <input
              type="number"
              min={0}
              value={ss.usage.failedUploads}
              onChange={(e) => updateUsage({ failedUploads: Math.max(0, Number(e.target.value) || 0) })}
              className="w-full px-3 py-2 font-mono-num text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
            />
          </div>
        </div>
      </div>

      {/* Security reminder */}
      <div className="flex items-start gap-2.5 rounded-xl bg-[#FAFAFA] border border-[#DBDBDB] p-4 text-xs text-[#737373]">
        <ShieldCheck className="w-4 h-4 text-[#E1306C] shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong className="text-[#262626]">Security notice:</strong> No R2 access keys, secret
          keys, Cloudflare account secrets, or bucket credentials are collected or stored in this
          browser application. All Cloudflare R2 uploads must run through secure backend routes
          using server environment variables. Uploads are validated for extension, MIME type, size,
          ownership and publication status before a short-lived presigned URL is issued.
        </p>
      </div>

      {/* Bucket Cards */}
      <div className="space-y-4">
        {ss.services.map((service) => (
          <div
            key={service.id}
            className="bg-white rounded-xl border border-[#DBDBDB] p-6 space-y-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-4 pb-3 border-b border-[#DBDBDB]">
              <div>
                <div className="flex items-center gap-2.5">
                  <h3 className="font-display text-lg font-semibold text-[#262626]">
                    {service.name}
                  </h3>
                  <a
                    href={service.website}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-[#E1306C] hover:underline"
                  >
                    <span>Docs</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                <p className="text-xs text-[#737373] mt-0.5">{service.role}</p>
              </div>

              <div className="flex items-center gap-2">
                <span className={`text-xs font-semibold ${STATUS_COLOR[service.status]}`}>
                  {STATUS_LABEL[service.status]}
                </span>
                <select
                  value={service.status}
                  onChange={(e) =>
                    updateServiceStatus(service.id, e.target.value as StorageConnectionStatus)
                  }
                  aria-label={`Set planned status note for ${service.name}`}
                  className="px-2.5 py-1 text-xs rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
                >
                  <option value="not_connected">Not connected</option>
                  <option value="configuration_pending">Configuration pending</option>
                  <option value="connected">Connected (backend note)</option>
                  <option value="error">Error</option>
                </select>
              </div>
            </div>

            <p className="text-sm text-[#737373] leading-relaxed">{service.notes}</p>

            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-[#262626]">Backend configuration checklist</p>
              <ul className="space-y-1.5 text-xs text-[#737373] list-disc list-inside">
                {service.backendRequirements.map((req, idx) => (
                  <li key={idx}>{req}</li>
                ))}
              </ul>
            </div>
          </div>
        ))}
      </div>

      <div className="flex items-start gap-2 text-xs text-[#737373]">
        <AlertCircle className="w-4 h-4 text-[#737373] shrink-0 mt-0.5" />
        <p>
          Accepted video formats configured: <span className="font-mono-num">{ss.acceptedVideoFormats.join(', ')}</span>.
          R2 stores objects only. It does not transcode video or create adaptive HLS/DASH streams;
          published videos play as MP4 over HTTP range requests.
        </p>
      </div>
    </div>
  );
};
