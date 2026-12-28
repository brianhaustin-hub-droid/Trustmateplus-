import React, { useState } from 'react';
import { Upload, Trash2, CheckCircle2, Smartphone, Monitor } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { BrandMark, DEFAULT_BRAND_LOGO_URL } from '../ui/BrandMark';

export const AdminBrandingSettings: React.FC = () => {
  const { db, updateBrandingSettings, pushToast } = useApp();
  const branding = db.brandingSettings;

  const [altText, setAltText] = useState(branding.logoAltText || 'TrustMatePlus');

  const handleFileUpload = (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'logo' | 'favicon'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1024 * 1024 * 1.5) {
      pushToast('error', 'File too large', 'Please upload an image under 1.5 MB for localStorage demo persistence.');
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        if (target === 'logo') {
          updateBrandingSettings({ logoDataUrl: reader.result });
        } else {
          updateBrandingSettings({ faviconDataUrl: reader.result });
        }
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h2 className="font-display text-xl font-bold text-[#262626]">
          Logo &amp; Brand Assets
        </h2>
        <p className="text-sm text-[#737373] mt-0.5">
          Upload your official TrustMatePlus logo and favicon without changing the navigation layout.
          Until uploaded, a clean text-logo placeholder is displayed.
        </p>
      </div>

      {/* Logo Upload Card */}
      <div className="bg-white rounded-xl border border-[#DBDBDB] p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#DBDBDB] pb-4">
          <div>
            <h3 className="text-base font-bold text-[#262626]">TrustMatePlus Logo</h3>
            <p className="text-xs text-[#737373]">
              Recommended: PNG, SVG, or WebP with transparent background (max 1.5 MB in prototype).
            </p>
          </div>
          <span className="text-xs font-medium text-[#737373]">
            {branding.logoDataUrl ? 'Custom uploaded logo active' : 'Official default logo active'}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-xl border border-[#DBDBDB] bg-[#FAFAFA] p-5 space-y-2">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#737373]">
              <Monitor className="w-3.5 h-3.5" />
              <span>Desktop header preview</span>
            </div>
            <div className="h-14 rounded-lg bg-white border border-[#DBDBDB] px-4 flex items-center justify-between">
              <BrandMark />
              <span className="text-xs text-[#737373]">Marketplace · Map</span>
            </div>
          </div>

          <div className="rounded-xl border border-[#DBDBDB] bg-[#FAFAFA] p-5 space-y-2">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#737373]">
              <Smartphone className="w-3.5 h-3.5" />
              <span>Mobile &amp; dark footer preview</span>
            </div>
            <div className="h-14 rounded-lg bg-[#262626] px-4 flex items-center justify-between">
              <BrandMark inverted compact />
              <span className="text-[11px] text-white/70">Menu</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="cursor-pointer inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold ig-gradient text-white hover:brightness-95">
            <Upload className="w-4 h-4" />
            <span>{branding.logoDataUrl ? 'Replace logo' : 'Upload logo'}</span>
            <input
              type="file"
              accept="image/png,image/svg+xml,image/webp,image/jpeg"
              className="hidden"
              onChange={(e) => handleFileUpload(e, 'logo')}
            />
          </label>
          {branding.logoDataUrl && (
            <button
              type="button"
              onClick={() => updateBrandingSettings({ logoDataUrl: null })}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg text-sm font-semibold border border-[#DBDBDB] text-[#E1306C] hover:bg-[#FAFAFA]"
            >
              <Trash2 className="w-4 h-4" />
              <span>Restore default logo</span>
            </button>
          )}
        </div>

        <div className="flex flex-col sm:flex-row gap-3 pt-2">
          <input
            value={altText}
            onChange={(e) => setAltText(e.target.value)}
            placeholder="Logo accessible alt text"
            className="flex-1 px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
          />
          <button
            type="button"
            onClick={() => updateBrandingSettings({ logoAltText: altText.trim() || 'TrustMatePlus' })}
            className="px-4 py-2 rounded-lg text-sm font-semibold border border-[#DBDBDB] bg-white text-[#262626] hover:bg-[#FAFAFA]"
          >
            Save alt text
          </button>
        </div>
      </div>

      {/* Favicon Upload Card */}
      <div className="bg-white rounded-xl border border-[#DBDBDB] p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-[#DBDBDB] pb-4">
          <div>
            <h3 className="text-base font-bold text-[#262626]">Browser Favicon</h3>
            <p className="text-xs text-[#737373]">
              Square PNG, SVG, or ICO icon displayed in browser tabs and bookmarks.
            </p>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-medium text-[#5B51D8]">
            <CheckCircle2 className="w-3.5 h-3.5" />
            {branding.faviconDataUrl ? 'Custom active' : 'Default active'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div className="w-14 h-14 rounded-xl border border-[#DBDBDB] bg-[#FAFAFA] flex items-center justify-center overflow-hidden">
            <img
              src={branding.faviconDataUrl || DEFAULT_BRAND_LOGO_URL}
              alt="Favicon preview"
              className="w-8 h-8 object-contain"
            />
          </div>
          <label className="cursor-pointer inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold border border-[#DBDBDB] bg-white text-[#262626] hover:bg-[#FAFAFA]">
            <Upload className="w-4 h-4" />
            <span>{branding.faviconDataUrl ? 'Replace favicon' : 'Upload favicon'}</span>
            <input
              type="file"
              accept="image/png,image/svg+xml,image/x-icon,image/webp"
              className="hidden"
              onChange={(e) => handleFileUpload(e, 'favicon')}
            />
          </label>
          {branding.faviconDataUrl && (
            <button
              type="button"
              onClick={() => updateBrandingSettings({ faviconDataUrl: null })}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-[#E1306C] hover:underline"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Remove</span>
            </button>
          )}
        </div>
      </div>

      {/* Reserved colour palette reference */}
      <div className="bg-white rounded-xl border border-[#DBDBDB] p-6 space-y-3">
        <h3 className="text-sm font-bold text-[#262626]">Active Brand &amp; Payment Colour System</h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          {[
            { name: 'Orange', hex: '#FCAF45' },
            { name: 'Warm Orange', hex: '#F77737' },
            { name: 'Pink', hex: '#E1306C' },
            { name: 'Rose', hex: '#C13584' },
            { name: 'Purple', hex: '#833AB4' },
            { name: 'Deep Purple', hex: '#5B51D8' },
            { name: 'Surface', hex: '#FAFAFA' },
            { name: 'Payment Green', hex: '#16864A' },
          ].map((c) => (
            <div key={c.name} className="flex items-center gap-2.5 p-2 rounded-lg border border-[#DBDBDB]">
              <span
                className="w-6 h-6 rounded-md border border-[#DBDBDB] shrink-0"
                style={{ backgroundColor: c.hex }}
              />
              <div className="min-w-0">
                <p className="font-semibold text-[#262626] truncate">{c.name}</p>
                <p className="font-mono-num text-[10px] text-[#737373]">{c.hex}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
