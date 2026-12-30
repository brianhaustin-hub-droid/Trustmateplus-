import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  Bookmark,
  Calendar,
  Flag,
  Lock,
  Phone,
  ShieldCheck,
  Unlock,
  Clock,
  Ban,
  Play,
  Film,
  MapPin,
  ExternalLink,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SafeImage } from '../components/ui/SafeImage';
import { WhatsAppIcon } from '../components/ui/Icons';
import { VideoPlayerModal } from '../components/modals/VideoPlayerModal';
import { VideoAsset } from '../types';
import { formatKes, formatShortDate } from '../utils/format';
import {
  getGoogleMapsDirectionsUrl,
  getGoogleMapsExternalUrl,
} from '../services/locationService';
import { applySeo } from '../utils/seo';

interface ProviderProfilePageProps {
  providerId: string;
}

export const ProviderProfilePage: React.FC<ProviderProfilePageProps> = ({ providerId }) => {
  const {
    db,
    getProviderById,
    getCategoryById,
    navigate,
    openContactUnlock,
    openBookingModal,
    openReportModal,
    isProviderUnlocked,
    isProviderSaved,
    toggleSaveProvider,
    toggleBlockProvider,
    incrementProviderView,
    currentUser,
    getPublishedVideosForProvider,
    getPublishedImagesForProvider,
    getVideoCategoryById,
  } = useApp();

  const provider = getProviderById(providerId);
  const [selectedPhotoIdx, setSelectedPhotoIdx] = useState(0);
  const [activeVideo, setActiveVideo] = useState<VideoAsset | null>(null);

  useEffect(() => {
    if (provider) {
      incrementProviderView(provider.id);
      if (provider.listingStatus === 'published') {
        const area = provider.neighborhood ? `${provider.neighborhood}, ${provider.city}` : provider.city;
        applySeo({
          title: `${provider.displayName} — Companion in ${area} | TrustMatePlus`,
          description: `${provider.tagline} Approximate area: ${area}, Kenya. Public non-sexual companionship profile.`,
          path: `/providers/${provider.id}`,
          jsonLd: {
            '@context': 'https://schema.org',
            '@type': 'Person',
            name: provider.displayName,
            description: provider.tagline,
            homeLocation: {
              '@type': 'Place',
              name: `${area}, Kenya`,
            },
          },
        });
      }
    }
    setSelectedPhotoIdx(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [providerId]);

  if (!provider || (provider.listingStatus !== 'published' && currentUser?.role !== 'admin' && currentUser?.linkedProviderId !== provider.id)) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-20 text-center">
        <h1 className="font-display text-2xl font-semibold text-[#262626]">
          Profile not available
        </h1>
        <p className="text-sm text-[#737373] mt-2">
          This listing may have been unpublished, removed, or does not exist.
        </p>
        <button
          type="button"
          onClick={() => navigate('/marketplace')}
          className="mt-6 px-5 py-2.5 rounded-lg text-sm font-semibold bg-[#262626] text-white"
        >
          Back to marketplace
        </button>
      </div>
    );
  }

  const unlocked = isProviderUnlocked(provider.id);
  const saved = isProviderSaved(provider.id);
  const managedPublishedImages = getPublishedImagesForProvider(provider.id);
  const gallery =
    managedPublishedImages.length > 0
      ? managedPublishedImages.map((i) => i.imageUrl)
      : provider.galleryUrls.length > 0
      ? provider.galleryUrls
      : [provider.avatarUrl];
  const publishedVideos = getPublishedVideosForProvider(provider.id);
  const categories = provider.categoryIds.map((id) => getCategoryById(id)).filter(Boolean);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
      <button
        type="button"
        onClick={() => navigate('/marketplace')}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-[#737373] hover:text-[#262626] mb-6"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to marketplace</span>
      </button>

      {/* Demo disclosure bar */}
      <div className="bg-white border border-[#DBDBDB] rounded-xl px-4 py-3 mb-6 flex flex-wrap items-center justify-between gap-2 text-xs text-[#737373]">
        <span>
          <strong className="text-[#262626]">Fictional demonstration profile</strong> — not a real
          verified provider. Private phone numbers are never publicly exposed.
        </span>
        {provider.managedByAdmin && (
          <span className="font-medium text-[#262626]">
            Administrator-managed listing · Consent: {provider.consentStatus}
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10">
        {/* Left: Gallery & Editorial Details */}
        <div className="lg:col-span-7 space-y-8">
          <div className="space-y-3">
            <div className="aspect-[4/3] w-full rounded-xl overflow-hidden bg-[#DBDBDB] border border-[#DBDBDB]">
              <SafeImage
                src={gallery[selectedPhotoIdx] || provider.avatarUrl}
                alt={`${provider.displayName} gallery image ${selectedPhotoIdx + 1}`}
                fallbackTitle={provider.displayName}
                className="w-full h-full object-cover object-top"
              />
            </div>

            {gallery.length > 1 && (
              <div className="flex items-center gap-2.5 overflow-x-auto">
                {gallery.map((url, idx) => (
                  <button
                    key={`${url}-${idx}`}
                    type="button"
                    onClick={() => setSelectedPhotoIdx(idx)}
                    className={`w-20 h-16 rounded-lg overflow-hidden border-2 shrink-0 transition-colors ${
                      selectedPhotoIdx === idx ? 'border-[#262626]' : 'border-transparent opacity-70 hover:opacity-100'
                    }`}
                    aria-label={`View photo ${idx + 1}`}
                  >
                    <SafeImage src={url} alt="" className="w-full h-full object-cover object-top" />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* About */}
          <section className="space-y-4">
            <h2 className="font-display text-2xl font-semibold text-[#262626]">About</h2>
            <p className="text-sm sm:text-base text-[#262626]/85 leading-relaxed whitespace-pre-line">
              {provider.description}
            </p>
          </section>

          {/* Videos Section (strictly published videos only) */}
          {publishedVideos.length > 0 && (
            <section className="space-y-4 pt-6 border-t border-[#DBDBDB]">
              <div className="flex items-center justify-between gap-4">
                <h2 className="font-display text-2xl font-semibold text-[#262626]">Videos</h2>
                <span className="font-mono-num text-xs text-[#737373]">
                  {publishedVideos.length} {publishedVideos.length === 1 ? 'video' : 'videos'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {publishedVideos.map((vid) => {
                  const vcat = vid.categoryId ? getVideoCategoryById(vid.categoryId)?.name : '';
                  return (
                    <article
                      key={vid.id}
                      className="bg-white rounded-xl border border-[#DBDBDB] overflow-hidden flex flex-col hover:border-[#262626]/35 transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => setActiveVideo(vid)}
                        aria-label={`Play video: ${vid.title}`}
                        className="relative aspect-video w-full bg-[#262626] overflow-hidden group text-left"
                      >
                        {vid.thumbnailUrl ? (
                          <SafeImage
                            src={vid.thumbnailUrl}
                            alt={vid.title}
                            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-[#FCAF45]/75">
                            <Film className="w-9 h-9" />
                          </div>
                        )}
                        <div className="absolute inset-0 bg-[#262626]/25 group-hover:bg-[#262626]/40 transition-colors flex items-center justify-center">
                          <span className="w-12 h-12 rounded-full ig-gradient text-white flex items-center justify-center shadow-sm">
                            <Play className="w-5 h-5 fill-current ml-0.5" />
                          </span>
                        </div>
                        {vid.duration && vid.duration !== '0:00' && (
                          <span className="absolute bottom-2.5 right-2.5 font-mono-num text-[11px] font-medium bg-[#262626]/85 text-white px-2 py-0.5 rounded">
                            {vid.duration}
                          </span>
                        )}
                      </button>

                      <div className="p-4 space-y-1.5 flex-1">
                        {vcat && (
                          <p className="text-[11px] font-medium text-[#E1306C]">{vcat}</p>
                        )}
                        <button
                          type="button"
                          onClick={() => setActiveVideo(vid)}
                          className="text-left"
                        >
                          <h3 className="font-display text-base font-semibold text-[#262626] hover:underline underline-offset-4">
                            {vid.title}
                          </h3>
                        </button>
                        {vid.description && (
                          <p className="text-xs text-[#737373] leading-relaxed line-clamp-2">
                            {vid.description}
                          </p>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          {/* Experience & Interests */}
          <section className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-6 border-t border-[#DBDBDB]">
            <div>
              <h3 className="text-sm font-semibold text-[#262626] mb-2">Experience</h3>
              <p className="text-sm text-[#737373] leading-relaxed">{provider.experience}</p>
            </div>
            <div>
              <h3 className="text-sm font-semibold text-[#262626] mb-2">Languages</h3>
              <p className="text-sm text-[#737373]">{provider.languages.join(' · ')}</p>
              <h3 className="text-sm font-semibold text-[#262626] mt-4 mb-2">Interests</h3>
              <p className="text-sm text-[#737373]">{provider.interests.join(' · ')}</p>
            </div>
          </section>

          {/* Availability Calendar */}
          <section className="pt-6 border-t border-[#DBDBDB] space-y-4">
            <div className="flex items-center justify-between gap-4">
              <h2 className="font-display text-2xl font-semibold text-[#262626]">
                Upcoming availability
              </h2>
              <span className="text-xs text-[#737373]">{provider.availabilityLabel}</span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2">
              {provider.availabilityCalendar.slice(0, 14).map((slot) => {
                const avail = slot.status === 'available';
                const d = new Date(`${slot.date}T12:00:00`);
                const weekday = d.toLocaleDateString('en-KE', { weekday: 'short' });
                const dayNum = d.getDate();
                const month = d.toLocaleDateString('en-KE', { month: 'short' });

                return (
                  <div
                    key={slot.date}
                    className={`rounded-lg border px-2.5 py-2.5 text-center ${
                      avail
                        ? 'bg-white border-[#E1306C]/40 text-[#262626]'
                        : 'bg-[#DBDBDB]/55 border-[#DBDBDB] text-[#737373]'
                    }`}
                  >
                    <p className="text-[11px] opacity-75">{weekday}</p>
                    <p className="font-mono-num text-sm font-semibold mt-0.5">{dayNum}</p>
                    <p className="text-[11px] opacity-75">{month}</p>
                    <p className={`text-[11px] font-medium mt-1 ${avail ? 'text-[#E1306C]' : 'text-[#737373]'}`}>
                      {avail ? 'Open' : 'Off'}
                    </p>
                  </div>
                );
              })}
            </div>

            <div className="text-xs text-[#737373] flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5" />
              <span>
                Select &ldquo;Request booking&rdquo; to propose a specific public venue and time slot.
                Updated {formatShortDate(provider.updatedAt)}.
              </span>
            </div>
          </section>

          {/* Safety Guidance */}
          <section className="bg-white rounded-xl border border-[#DBDBDB] p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#262626]">
              <ShieldCheck className="w-4 h-4 text-[#E1306C]" />
              <span>Safety & privacy information</span>
            </div>
            <p className="text-sm text-[#737373] leading-relaxed">
              Adults 18+ only. All TrustMatePlus outings are strictly non-sexual social companionship
              arranged in reputable public venues. Never share financial credentials or private home
              addresses before establishing trust.
            </p>
            <div className="flex flex-wrap items-center gap-4 pt-1 text-xs">
              <button
                type="button"
                onClick={() => openReportModal('provider', provider.id, provider.displayName)}
                className="inline-flex items-center gap-1.5 text-[#E1306C] font-semibold hover:underline"
              >
                <Flag className="w-3.5 h-3.5" />
                <span>Report listing</span>
              </button>
              <button
                type="button"
                onClick={() => toggleBlockProvider(provider.id)}
                className="inline-flex items-center gap-1.5 text-[#737373] font-medium hover:text-[#262626]"
              >
                <Ban className="w-3.5 h-3.5" />
                <span>Hide listing</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  navigate(`/support?type=removal&provider=${encodeURIComponent(provider.displayName)}`)
                }
                className="text-[#737373] hover:text-[#262626] underline"
              >
                Request correction or removal
              </button>
            </div>
          </section>
        </div>

        {/* Right: Sticky Summary & Unlock Card */}
        <aside className="lg:col-span-5">
          <div className="lg:sticky lg:top-24 bg-white rounded-xl border border-[#DBDBDB] p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs text-[#737373]">
                  {provider.city}
                  {provider.neighborhood ? ` · ${provider.neighborhood}` : ''}
                </p>
                <h1 className="font-display text-3xl font-semibold text-[#262626] mt-1">
                  {provider.displayName}
                </h1>
              </div>

              <button
                type="button"
                onClick={() => toggleSaveProvider(provider.id)}
                aria-label={saved ? 'Remove from saved' : 'Save provider'}
                className={`p-2.5 rounded-lg border transition-colors shrink-0 ${
                  saved
                    ? 'bg-[#262626] border-[#262626] text-white'
                    : 'bg-[#FAFAFA] border-[#DBDBDB] text-[#262626] hover:border-[#262626]/40'
                }`}
              >
                <Bookmark className="w-4 h-4" fill={saved ? 'currentColor' : 'none'} />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
              {provider.verificationStatus === 'verified' ? (
                <span className="inline-flex items-center gap-1 font-semibold text-[#262626]">
                  <BadgeCheck className="w-4 h-4 text-[#E1306C]" />
                  Identity verified (demo)
                </span>
              ) : (
                <span className="text-[#737373]">
                  Verification: {provider.verificationStatus.replace(/_/g, ' ')}
                </span>
              )}
              <span aria-hidden="true" className="text-[#DBDBDB]">·</span>
              <span className="inline-flex items-center gap-1 text-[#737373]">
                <Clock className="w-3.5 h-3.5" />
                {provider.responseTimeLabel}
              </span>
            </div>

            <p className="text-sm text-[#262626]/85 leading-relaxed">{provider.tagline}</p>

            {/* Categories */}
            <div className="pt-3 border-t border-[#DBDBDB]">
              <p className="text-xs font-semibold text-[#737373] mb-1.5">Categories offered</p>
              <p className="text-sm font-medium text-[#262626]">
                {categories.map((c) => c!.name).join(' · ') || 'Social Companion'}
              </p>
            </div>

            {/* Approximate public area & map links */}
            <div className="pt-3 border-t border-[#DBDBDB] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[#737373] inline-flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#E1306C]" />
                  <span>Approximate public area</span>
                </p>
                <span className="text-xs font-semibold text-[#262626]">
                  {provider.neighborhood ? `${provider.neighborhood}, ${provider.city}` : provider.city}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => navigate('/map')}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-[#DBDBDB] bg-[#FAFAFA] text-[#262626] hover:bg-[#EFEFEF]"
                >
                  View on Kenya map
                </button>
                <a
                  href={getGoogleMapsExternalUrl(provider.neighborhood || provider.city, provider.city)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold border border-[#DBDBDB] bg-white text-[#5B51D8] hover:bg-[#5B51D8]/5"
                >
                  <span>Open in Google Maps</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
                <a
                  href={getGoogleMapsDirectionsUrl(provider.neighborhood || provider.city, provider.city)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold border border-[#DBDBDB] bg-white text-[#262626] hover:bg-[#FAFAFA]"
                >
                  <span>Directions</span>
                  <ExternalLink className="w-3 h-3 text-[#737373]" />
                </a>
              </div>
            </div>

            {/* Rates */}
            <div className="grid grid-cols-2 gap-4 py-4 px-4 rounded-xl bg-[#FAFAFA] border border-[#DBDBDB]">
              <div>
                <p className="text-xs text-[#737373]">Hourly rate</p>
                <p className="font-mono-num text-lg font-semibold text-[#262626] mt-0.5">
                  {formatKes(provider.hourlyRateKes)}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#737373]">Event rate</p>
                <p className="font-mono-num text-lg font-semibold text-[#262626] mt-0.5">
                  {formatKes(provider.eventRateKes)}
                </p>
              </div>
            </div>

            {/* Booking Request */}
            <button
              type="button"
              onClick={() => openBookingModal(provider.id)}
              className="w-full py-3 px-4 rounded-lg text-sm font-semibold ig-gradient text-white hover:brightness-95 transition-colors"
            >
              Request booking
            </button>

            {/* Contact Unlock Block */}
            <div className="pt-4 border-t border-[#DBDBDB] space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#262626]">Direct contact access</span>
                <span className="font-mono-num text-sm font-bold text-[#16864A]">
                  {unlocked ? 'Unlocked' : formatKes(db.settings.contactUnlockFeeKes)}
                </span>
              </div>

              {!unlocked && (
                <p className="text-xs text-[#737373] leading-relaxed">
                  Unlock this provider&apos;s contact details for{' '}
                  <strong className="font-mono-num text-[#16864A]">
                    {formatKes(db.settings.contactUnlockFeeKes)}
                  </strong>
                  . Pay securely with M-PESA via Paystack. Contact details are released only after the
                  server confirms your payment.
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => openContactUnlock(provider.id, 'whatsapp')}
                  className="inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-sm font-semibold bg-[#262626] text-white hover:bg-[#171717] transition-colors"
                >
                  <WhatsAppIcon className="w-4 h-4 text-[#FCAF45] shrink-0" />
                  <span>WhatsApp</span>
                  {unlocked ? <Unlock className="w-3.5 h-3.5 text-[#FCAF45]" /> : <Lock className="w-3.5 h-3.5 opacity-75" />}
                </button>
                <button
                  type="button"
                  onClick={() => openContactUnlock(provider.id, 'call')}
                  className="inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-sm font-semibold border border-[#DBDBDB] bg-[#FAFAFA] text-[#262626] hover:border-[#262626]/40 transition-colors"
                >
                  <Phone className="w-4 h-4 shrink-0" />
                  <span>Call</span>
                  {unlocked ? <Unlock className="w-3.5 h-3.5 text-[#E1306C]" /> : <Lock className="w-3.5 h-3.5 opacity-60" />}
                </button>
              </div>
            </div>
          </div>
        </aside>
      </div>

      <VideoPlayerModal
        video={activeVideo}
        onClose={() => setActiveVideo(null)}
        showAdminMeta={false}
      />
    </div>
  );
};
