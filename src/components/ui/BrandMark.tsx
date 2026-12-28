import React from 'react';
import { useApp } from '../../context/AppContext';

export const DEFAULT_BRAND_LOGO_URL =
  '/assets/aistudio/file_00000000b4ec92468c39a5f22f10b91c_7dfa9870.png';

interface BrandMarkProps {
  inverted?: boolean;
  compact?: boolean;
  className?: string;
  overrideLogoUrl?: string | null;
}

/**
 * Shared TrustMatePlus brand mark used in the desktop header, mobile drawer,
 * footer, dashboard sidebars, and all auth screens.
 * Uses the official supplied TrustMatePlus logo by default and automatically
 * displays any replacement logo uploaded in #/admin/settings/branding.
 */
export const BrandMark: React.FC<BrandMarkProps> = ({
  inverted = false,
  compact = false,
  className = '',
  overrideLogoUrl,
}) => {
  const { db } = useApp();
  const customLogoUrl =
    overrideLogoUrl !== undefined ? overrideLogoUrl : db.brandingSettings?.logoDataUrl || null;
  const altText = db.brandingSettings?.logoAltText || 'TrustMatePlus';

  // If the admin uploaded a full custom lockup logo, display it cleanly
  if (customLogoUrl) {
    return (
      <span className={`inline-flex items-center whitespace-nowrap shrink-0 ${className}`}>
        <img
          src={customLogoUrl}
          alt={altText}
          className={`${compact ? 'h-7' : 'h-8 sm:h-9'} w-auto max-w-[175px] object-contain ${
            inverted ? 'bg-white rounded-md px-1.5 py-0.5' : ''
          }`}
        />
      </span>
    );
  }

  // Default: Official supplied TrustMatePlus pin emblem + wordmark
  return (
    <span className={`inline-flex items-center gap-2 whitespace-nowrap shrink-0 ${className}`}>
      <span
        className={`inline-flex items-center justify-center shrink-0 overflow-hidden ${
          inverted ? 'bg-white rounded-lg p-0.5 shadow-sm' : ''
        }`}
      >
        <img
          src={DEFAULT_BRAND_LOGO_URL}
          alt={altText}
          className={`${compact ? 'h-7 w-7' : 'h-8 w-8 sm:h-9 sm:w-9'} object-contain shrink-0`}
        />
      </span>
      <span
        className={`font-display font-bold tracking-tight leading-none ${
          compact ? 'text-[18px]' : 'text-[21px]'
        } ${inverted ? 'text-white' : 'text-[#262626]'}`}
      >
        TrustMate
        <span className={inverted ? 'text-[#FCAF45]' : 'ig-text-gradient'}>Plus</span>
      </span>
    </span>
  );
};
