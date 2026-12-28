import React from 'react';
import { HardDrive, ShieldCheck, ExternalLink, AlertCircle } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  ImageHostingProvider,
  StorageConnectionStatus,
  VideoHostingProvider,
} from '../../types';

const STATUS_LABEL: Record<StorageConnectionStatus, string> = {
  not_connected: 'Not connected',
  configuration_pending: 'Configuration pending',
  connected: 'Connected',
  error: 'Error',
};

const STATUS_COLOR: Record<StorageConnectionStatus, string> = {
  not_connected: 'text-[#737373]',
  configuration_pending: 'text-[#262626]',
  connected: 'text-[#E1306C]',
  error: 'text-[#E1306C]',
};

export const AdminStorageSettings: React.FC = () => {
  const { db, updateStorageSettings } = useApp();
  const ss = db.storageSettings;

  const updateServiceStatus = (
    serviceId: 'filemoon' | 'bunny_stream' | 'bunny_storage',
    status: StorageConnectionStatus
  ) => {
    updateStorageSettings({
      services: ss.services.map((s) => (s.id === serviceId ? { ...s, status } : s)),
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
              Intended hosting &amp; storage arrangement
            </h2>
            <p className="text-sm text-[#737373] mt-0.5 leading-relaxed">
              This prototype currently runs strictly in local demo mode. Configure your planned
              provider selection below so your backend team can plug into the existing adapter layer
              in <span className="font-mono text-xs text-[#262626]">src/services/mediaStorageService.ts</span>.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-3 border-t border-[#DBDBDB]">
          <div>
            <label className="block text-xs font-semibold text-[#262626] mb-1">
              Primary video host
            </label>
            <select
              value={ss.primaryVideoHost}
              onChange={(e) =>
                updateStorageSettings({ primaryVideoHost: e.target.value as VideoHostingProvider })
              }
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
            >
              <option value="filemoon">FileMoon (preferred planned)</option>
              <option value="bunny_stream">Bunny Stream</option>
              <option value="local_demo">Local demo mode</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#262626] mb-1">
              Secondary video host
            </label>
            <select
              value={ss.secondaryVideoHost}
              onChange={(e) =>
                updateStorageSettings({ secondaryVideoHost: e.target.value as VideoHostingProvider })
              }
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
            >
              <option value="bunny_stream">Bunny Stream (planned backup)</option>
              <option value="filemoon">FileMoon</option>
              <option value="local_demo">Local demo mode</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#262626] mb-1">
              Image &amp; file storage
            </label>
            <select
              value={ss.imageStorageHost}
              onChange={(e) =>
                updateStorageSettings({ imageStorageHost: e.target.value as ImageHostingProvider })
              }
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
            >
              <option value="bunny_storage">Bunny Storage (planned)</option>
              <option value="local_demo">Local demo mode</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
          <div>
            <label className="block text-xs font-semibold text-[#262626] mb-1">
              Max demo video size (MB)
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

      {/* Security reminder */}
      <div className="flex items-start gap-2.5 rounded-xl bg-[#FAFAFA] border border-[#DBDBDB] p-4 text-xs text-[#737373]">
        <ShieldCheck className="w-4 h-4 text-[#E1306C] shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong className="text-[#262626]">Security notice:</strong> No API keys, storage
          passwords, or secret credentials are collected or stored in this browser application. All
          FileMoon, Bunny Stream, and Bunny Storage calls must run through secure backend routes
          using server environment variables, respecting each provider&apos;s file limits, terms, and
          permitted content rules.
        </p>
      </div>

      {/* Provider Cards */}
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
                    <span>Website</span>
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
          Actual limits depend on the hosting provider account once connected.
        </p>
      </div>
    </div>
  );
};
