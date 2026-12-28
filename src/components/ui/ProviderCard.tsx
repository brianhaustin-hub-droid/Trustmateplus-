import React from 'react';
import {
  BadgeCheck,
  Bookmark,
  Phone,
  ArrowUpRight,
  Lock,
  Unlock,
  MapPin,
  ExternalLink,
} from 'lucide-react';
import { ProviderProfile } from '../../types';
import { useApp } from '../../context/AppContext';
import { formatKes } from '../../utils/format';
import {
  formatDistanceApprox,
  getGoogleMapsExternalUrl,
} from '../../services/locationService';
import { SafeImage } from './SafeImage';
import { WhatsAppIcon } from './Icons';

interface ProviderCardProps {
  provider: ProviderProfile;
  distanceKm?: number | null;
  highlighted?: boolean;
  onCardClick?: () => void;
  compact?: boolean;
}

export const ProviderCard: React.FC<ProviderCardProps> = ({
  provider,
  distanceKm,
  highlighted = false,
  onCardClick,
  compact = false,
}) => {
  const {
    db,
    navigate,
    getCategoryById,
    openContactUnlock,
    isProviderUnlocked,
    isProviderSaved,
    toggleSaveProvider,
  } = useApp();

  const unlocked = isProviderUnlocked(provider.id);
  const saved = isProviderSaved(provider.id);
  const categoryNames = provider.categoryIds
    .map((id) => getCategoryById(id)?.name)
    .filter(Boolean)
    .slice(0, 2);

  const areaText = provider.neighborhood
    ? `${provider.neighborhood}, ${provider.city}`
    : provider.city;
  const gmapsUrl = getGoogleMapsExternalUrl(provider.neighborhood || provider.city, provider.city);

  return (
    <article
      onClick={onCardClick}
      className={`group flex flex-col bg-white rounded-xl border overflow-hidden transition-all shadow-[0_1px_2px_rgba(38,38,38,0.04)] ${
        onCardClick ? 'cursor-pointer' : ''
      } ${
        highlighted
          ? 'border-[#E1306C] ring-2 ring-[#E1306C]/25 shadow-md'
          : 'border-[#DBDBDB] hover:border-[#262626]/35 hover:shadow-sm'
      }`}
    >
      {/* Horizontal compact layout for map-side listing panel OR vertical grid card */}
      <div className={compact ? 'p-3.5 sm:p-4 space-y-3' : 'flex flex-col flex-1'}>
        {compact ? (
          <div className="flex gap-3">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                navigate(`/providers/${provider.id}`);
              }}
              className="w-20 h-24 rounded-lg overflow-hidden bg-[#FAFAFA] border border-[#DBDBDB] shrink-0"
              aria-label={`View profile for ${provider.displayName}`}
            >
              <SafeImage
                src={provider.avatarUrl}
                alt={`${provider.displayName} in ${provider.city}`}
                fallbackTitle={provider.displayName}
                className="w-full h-full object-cover object-top"
              />
            </button>
            <div className="min-w-0 flex-1 flex flex-col">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      navigate(`/providers/${provider.id}`);
                    }}
                    className="text-left group/title"
                  >
                    <h3 className="font-display text-base font-bold text-[#262626] leading-snug truncate group-hover/title:underline decoration-[#E1306C]">
                      {provider.displayName}
                    </h3>
                  </button>
                  <p className="text-xs font-medium text-[#C13584] truncate">
                    {categoryNames.length > 0 ? categoryNames.join(' · ') : 'Social Companion'}
                  </p>
                </div>
                {provider.verificationStatus === 'verified' ? (
                  <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-[#262626] whitespace-nowrap shrink-0">
                    <BadgeCheck className="w-3.5 h-3.5 text-[#E1306C]" />
                    Verified
                  </span>
                ) : (
                  <span className="text-[11px] text-[#737373] whitespace-nowrap shrink-0">
                    {provider.verificationStatus === 'pending_review' ? 'In review' : 'Unverified'}
                  </span>
                )}
              </div>

              <p className="text-xs text-[#737373] flex items-center gap-1 mt-1 truncate">
                <MapPin className="w-3 h-3 text-[#E1306C] shrink-0" />
                <span className="truncate">{areaText}</span>
              </p>

              {typeof distanceKm === 'number' && (
                <p className="text-[11px] font-semibold text-[#5B51D8] mt-0.5">
                  {formatDistanceApprox(distanceKm)}
                </p>
              )}

              <p className="text-xs text-[#262626]/80 leading-relaxed mt-1.5 line-clamp-2">
                {provider.tagline}
              </p>
            </div>
          </div>
        ) : (
          <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#FAFAFA]">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                navigate(`/providers/${provider.id}`);
              }}
              className="block w-full h-full text-left focus-visible:outline-offset-[-2px]"
              aria-label={`View profile for ${provider.displayName}`}
            >
              <SafeImage
                src={provider.avatarUrl}
                alt={`${provider.displayName} in ${provider.city} — demo companion profile`}
                fallbackTitle={provider.displayName}
                className="w-full h-full object-cover object-top transition-transform duration-300 ease-out group-hover:scale-[1.03]"
              />
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                toggleSaveProvider(provider.id);
              }}
              aria-label={saved ? `Remove ${provider.displayName} from saved` : `Save ${provider.displayName}`}
              className={`absolute top-3 right-3 w-9 h-9 rounded-lg flex items-center justify-center transition-colors shadow-sm ${
                saved
                  ? 'bg-[#262626] text-[#FCAF45]'
                  : 'bg-white/95 text-[#262626] hover:bg-white'
              }`}
            >
              <Bookmark className="w-4 h-4" fill={saved ? 'currentColor' : 'none'} />
            </button>
          </div>
        )}

        <div className={compact ? 'space-y-2.5' : 'flex flex-col flex-1 p-4 sm:p-5'}>
          {!compact && (
            <>
              <div className="flex items-center justify-between gap-2 text-xs text-[#737373] mb-1.5">
                <span className="truncate inline-flex items-center gap-1">
                  <MapPin className="w-3 h-3 text-[#E1306C] shrink-0" />
                  <span className="truncate">{areaText}</span>
                </span>
                {provider.verificationStatus === 'verified' ? (
                  <span className="inline-flex items-center gap-1 text-[#262626] font-medium whitespace-nowrap shrink-0">
                    <BadgeCheck className="w-3.5 h-3.5 text-[#E1306C]" />
                    Verified
                  </span>
                ) : (
                  <span className="text-[#737373] whitespace-nowrap shrink-0">
                    {provider.verificationStatus === 'pending_review' ? 'In review' : 'Unverified'}
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  navigate(`/providers/${provider.id}`);
                }}
                className="text-left group/title"
              >
                <h3 className="font-display text-lg font-bold text-[#262626] leading-snug group-hover/title:underline underline-offset-4 decoration-[#E1306C]">
                  {provider.displayName}
                </h3>
              </button>

              <p className="text-xs font-medium text-[#C13584] mt-0.5 truncate">
                {categoryNames.length > 0 ? categoryNames.join(' · ') : 'Social Companion'}
              </p>

              {typeof distanceKm === 'number' && (
                <p className="text-[11px] font-semibold text-[#5B51D8] mt-1">
                  {formatDistanceApprox(distanceKm)}
                </p>
              )}

              <p className="text-sm text-[#262626]/80 leading-relaxed mt-2 line-clamp-2">
                {provider.tagline}
              </p>
            </>
          )}

          {/* Rate & Availability */}
          <div
            className={`flex items-baseline justify-between gap-3 pt-2.5 border-t border-[#DBDBDB]/80 ${
              compact ? '' : 'mt-auto pt-3.5'
            }`}
          >
            <p className="font-mono-num text-sm font-semibold text-[#262626]">
              {formatKes(provider.hourlyRateKes)}
              <span className="font-sans text-xs font-normal text-[#737373]"> / hr</span>
            </p>
            <span
              className={`text-xs font-medium whitespace-nowrap ${
                provider.isAvailableNow ? 'text-[#262626]' : 'text-[#737373]'
              }`}
            >
              {provider.availabilityLabel}
            </span>
          </div>

          {/* Contact Actions (WhatsApp + Call) */}
          <div className="grid grid-cols-2 gap-2 mt-2.5">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                openContactUnlock(provider.id, 'whatsapp');
              }}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-[#262626] text-white hover:bg-[#171717] transition-colors whitespace-nowrap"
            >
              <WhatsAppIcon className="w-3.5 h-3.5 text-[#FCAF45] shrink-0" />
              <span>WhatsApp</span>
              {unlocked ? (
                <Unlock className="w-3 h-3 text-[#16864A] shrink-0" />
              ) : (
                <Lock className="w-3 h-3 opacity-75 shrink-0" />
              )}
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                openContactUnlock(provider.id, 'call');
              }}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-[#DBDBDB] bg-[#FAFAFA] text-[#262626] hover:bg-[#EFEFEF] transition-colors whitespace-nowrap"
            >
              <Phone className="w-3.5 h-3.5 shrink-0" />
              <span>Call</span>
              {unlocked ? (
                <Unlock className="w-3 h-3 text-[#16864A] shrink-0" />
              ) : (
                <Lock className="w-3 h-3 opacity-60 shrink-0" />
              )}
            </button>
          </div>

          {/* View profile + KES 100 unlock amount (green) */}
          <div className="flex items-center justify-between gap-2 pt-2 text-xs">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                navigate(`/providers/${provider.id}`);
              }}
              className="inline-flex items-center gap-1 font-semibold text-[#262626] hover:text-[#E1306C] transition-colors whitespace-nowrap"
            >
              <span>View profile</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
            <span className="font-mono-num text-[11px] font-bold text-[#16864A] whitespace-nowrap">
              {unlocked ? 'Unlocked' : `Unlock · ${formatKes(db.settings.contactUnlockFeeKes)}`}
            </span>
          </div>

          {/* Official external Open in Google Maps link (approximate public area only) */}
          <a
            href={gmapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="mt-1.5 w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DBDBDB] bg-white text-[11px] font-semibold text-[#5B51D8] hover:bg-[#5B51D8]/5 transition-colors whitespace-nowrap"
          >
            <MapPin className="w-3 h-3 shrink-0" />
            <span>Open in Google Maps</span>
            <ExternalLink className="w-3 h-3 shrink-0" />
          </a>
        </div>
      </div>
    </article>
  );
};
