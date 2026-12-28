import React, { useEffect, useState } from 'react';
import {
  Search,
  ArrowRight,
  ShieldCheck,
  Lock,
  CalendarCheck,
  ChevronDown,
  MapPin,
  Map as MapIcon,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { KENYAN_CITIES, MEDIA_ASSETS } from '../services/storage';
import { ProviderCard } from '../components/ui/ProviderCard';
import { SafeImage } from '../components/ui/SafeImage';
import { CategoryIcon } from '../components/ui/Icons';
import { formatKes } from '../utils/format';
import { applySeo } from '../utils/seo';

export const LandingPage: React.FC = () => {
  const { db, activeCategories, publishedProviders, navigate } = useApp();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCity, setSelectedCity] = useState('');
  const [openFaqId, setOpenFaqId] = useState<string | null>(db.content.faqs[0]?.id || null);

  useEffect(() => {
    applySeo({
      title: 'TrustMatePlus — Companion Marketplace & Map in Kenya',
      description:
        'Discover independent adult companions across Kenya for dining, events, travel, and social outings. Explore listings on the interactive map.',
      path: '/',
    });
  }, []);

  const featuredProviders = db.content.featuredProviderIds
    .map((id) => publishedProviders.find((p) => p.id === id))
    .filter((p): p is NonNullable<typeof p> => Boolean(p))
    .slice(0, 4);

  const displayFeatured =
    featuredProviders.length > 0 ? featuredProviders : publishedProviders.slice(0, 4);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams();
    if (searchQuery.trim()) params.set('q', searchQuery.trim());
    if (selectedCity) params.set('city', selectedCity);
    navigate(`/marketplace${params.toString() ? `?${params.toString()}` : ''}`);
  };

  return (
    <div className="bg-[#FAFAFA]">
      {/* Hero Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 sm:pt-12 pb-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          {/* Left Copy & Search */}
          <div className="lg:col-span-6 flex flex-col justify-center">
            <p className="text-xs font-medium text-[#E1306C] mb-4">
              Kenya&apos;s adult social companionship marketplace · 18+ non-sexual experiences
            </p>
            <h1 className="font-display text-[clamp(2.25rem,4.1vw,3.6rem)] font-semibold text-[#262626] leading-[1.08] tracking-tight">
              {db.content.heroHeadline}
            </h1>
            <p className="text-base sm:text-lg text-[#737373] leading-relaxed mt-5 max-w-xl">
              {db.content.heroSubheadline}
            </p>

            {/* Quick Search Bar */}
            <form
              onSubmit={handleSearch}
              className="mt-8 bg-white rounded-xl border border-[#DBDBDB] p-2 flex flex-col sm:flex-row gap-2 shadow-sm"
            >
              <div className="flex-1 flex items-center gap-2.5 px-3 py-2 min-w-0">
                <Search className="w-4 h-4 text-[#737373] shrink-0" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search dinner, events, travel, or name"
                  aria-label="Search companions"
                  className="w-full bg-transparent text-sm text-[#262626] placeholder:text-[#737373]/75 focus:outline-none"
                />
              </div>

              <div className="sm:border-l border-[#DBDBDB] flex items-center gap-2 px-3 py-2 sm:w-44 shrink-0">
                <MapPin className="w-4 h-4 text-[#737373] shrink-0" />
                <select
                  value={selectedCity}
                  onChange={(e) => setSelectedCity(e.target.value)}
                  aria-label="Filter by city"
                  className="w-full bg-transparent text-sm text-[#262626] focus:outline-none"
                >
                  <option value="">All cities</option>
                  {KENYAN_CITIES.map((city) => (
                    <option key={city} value={city}>
                      {city}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="submit"
                className="px-5 py-2.5 rounded-lg text-sm font-semibold ig-gradient text-white hover:brightness-95 transition-colors whitespace-nowrap shrink-0"
              >
                Search
              </button>
            </form>

            {/* Primary & Secondary CTA */}
            <div className="flex flex-wrap items-center gap-3 mt-6">
              <button
                type="button"
                onClick={() => navigate('/marketplace')}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-lg text-sm font-semibold ig-gradient text-white hover:brightness-95 transition-colors whitespace-nowrap"
              >
                <span>Browse companions</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => navigate('/map')}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-lg text-sm font-semibold border border-[#E1306C]/35 bg-white text-[#E1306C] hover:bg-[#E1306C]/5 transition-colors whitespace-nowrap"
              >
                <MapIcon className="w-4 h-4" />
                <span>Explore Kenya map</span>
              </button>
              <button
                type="button"
                onClick={() => navigate('/become-a-provider')}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-lg text-sm font-semibold border border-[#262626]/25 text-[#262626] hover:bg-white transition-colors whitespace-nowrap"
              >
                <span>Become a provider</span>
              </button>
            </div>
          </div>

          {/* Right Editorial Photography */}
          <div className="lg:col-span-6 relative min-h-[300px] sm:min-h-[380px] lg:min-h-[460px] rounded-xl overflow-hidden border border-[#DBDBDB]">
            <SafeImage
              src={MEDIA_ASSETS.heroTerrace}
              alt="Kenyan adults enjoying refined dinner companionship on a leafy Nairobi terrace"
              fallbackTitle="TrustMatePlus Nairobi"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#262626]/75 via-[#262626]/15 to-transparent" />
            <div className="absolute bottom-5 left-5 right-5 text-white">
              <p className="text-xs font-medium text-[#FCAF45]">Nairobi · Mombasa · Kisumu · Nakuru</p>
              <p className="font-display text-lg sm:text-xl font-medium mt-1 leading-snug max-w-md">
                {db.settings.tagline} Thoughtful company for evenings, events, and journeys.
              </p>
            </div>
          </div>
        </div>

        {/* Full-width subtle proof strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 mt-10 pt-8 border-t border-[#DBDBDB]">
          <div>
            <p className="font-mono-num text-xl sm:text-2xl font-semibold text-[#262626]">
              {publishedProviders.length}
            </p>
            <p className="text-xs text-[#737373] mt-0.5">Published demo profiles</p>
          </div>
          <div>
            <p className="font-mono-num text-xl sm:text-2xl font-semibold text-[#262626]">
              {activeCategories.length}
            </p>
            <p className="text-xs text-[#737373] mt-0.5">Experience categories</p>
          </div>
          <div>
            <p className="font-mono-num text-xl sm:text-2xl font-bold text-[#16864A]">
              {formatKes(db.settings.contactUnlockFeeKes)}
            </p>
            <p className="text-xs text-[#737373] mt-0.5">Contact-access unlock fee</p>
          </div>
          <div>
            <p className="font-mono-num text-xl sm:text-2xl font-semibold text-[#262626]">18+</p>
            <p className="text-xs text-[#737373] mt-0.5">Strictly non-sexual platform</p>
          </div>
        </div>
      </section>

      {/* Featured Profiles */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 border-t border-[#DBDBDB]">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#262626]">
              Featured companions
            </h2>
            <p className="text-sm text-[#737373] mt-1.5 max-w-xl">
              Explore published companion profiles across Kenya. Browse freely with no account
              required before choosing whether to unlock contact access.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/marketplace')}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#262626] hover:text-[#E1306C] whitespace-nowrap shrink-0"
          >
            <span>View all listings</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {displayFeatured.length === 0 ? (
          <div className="bg-white rounded-xl border border-[#DBDBDB] p-10 text-center space-y-3">
            <h3 className="font-display text-xl font-semibold text-[#262626]">
              No published listings yet
            </h3>
            <p className="text-sm text-[#737373] max-w-md mx-auto leading-relaxed">
              Verified listings across Kenya will appear here once published. Explore all 47
              counties on the live map in the meantime.
            </p>
            <div className="pt-1">
              <button
                type="button"
                onClick={() => navigate('/map')}
                className="px-5 py-2.5 rounded-lg text-sm font-semibold ig-gradient text-white hover:brightness-95"
              >
                Explore Kenya map
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {displayFeatured.map((provider) => (
              <ProviderCard key={provider.id} provider={provider} />
            ))}
          </div>
        )}
      </section>

      {/* Popular Categories (Dynamically Admin-Configured) */}
      <section className="bg-white border-y border-[#DBDBDB] py-14">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#262626]">
                Popular categories
              </h2>
              <p className="text-sm text-[#737373] mt-1.5 max-w-xl">
                Curated non-sexual social experiences. Administrators can add, edit, or reorder
                categories at any time from the dashboard.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/categories')}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#262626] hover:text-[#E1306C] whitespace-nowrap shrink-0"
            >
              <span>All categories</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {activeCategories.slice(0, 6).map((cat) => {
              const count = publishedProviders.filter((p) => p.categoryIds.includes(cat.id)).length;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => navigate(`/marketplace?category=${encodeURIComponent(cat.id)}`)}
                  className="group text-left flex items-start gap-4 p-5 rounded-xl bg-[#FAFAFA] border border-[#DBDBDB] hover:border-[#262626]/35 transition-colors"
                >
                  <span className="w-11 h-11 rounded-lg bg-[#262626] text-white flex items-center justify-center shrink-0">
                    <CategoryIcon iconKey={cat.iconKey} className="w-5 h-5" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="font-display text-lg font-semibold text-[#262626] group-hover:underline underline-offset-4 decoration-[#E1306C]">
                      {cat.name}
                    </h3>
                    <p className="text-sm text-[#737373] leading-relaxed mt-1 line-clamp-2">
                      {cat.description}
                    </p>
                    <p className="font-mono-num text-xs text-[#E1306C] font-medium mt-2.5">
                      {count} {count === 1 ? 'listing' : 'listings'}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* How It Works & Trust Split */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="max-w-2xl mb-10">
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#262626]">
            How TrustMatePlus works
          </h2>
          <p className="text-sm sm:text-base text-[#737373] mt-2">
            Designed around privacy, transparent pricing, and clear boundaries before anyone meets.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          <div className="space-y-3 pt-5 border-t border-[#262626]/25">
            <p className="font-mono-num text-xs font-semibold text-[#E1306C]">01</p>
            <h3 className="font-display text-xl font-semibold text-[#262626]">
              Browse freely in public
            </h3>
            <p className="text-sm text-[#737373] leading-relaxed">
              No account is required to search companions by city, experience category, availability,
              or hourly rate in Kenyan shillings.
            </p>
          </div>
          <div className="space-y-3 pt-5 border-t border-[#262626]/25">
            <p className="font-mono-num text-xs font-semibold text-[#E1306C]">02</p>
            <h3 className="font-display text-xl font-semibold text-[#262626]">
              Unlock contact for {formatKes(db.settings.contactUnlockFeeKes)}
            </h3>
            <p className="text-sm text-[#737373] leading-relaxed">
              No account required — unlock a provider&apos;s WhatsApp or Call access per profile. In
              this prototype, unlocking uses a clearly labelled Demo Payment action.
            </p>
          </div>
          <div className="space-y-3 pt-5 border-t border-[#262626]/25">
            <p className="font-mono-num text-xs font-semibold text-[#E1306C]">03</p>
            <h3 className="font-display text-xl font-semibold text-[#262626]">
              Schedule in public venues
            </h3>
            <p className="text-sm text-[#737373] leading-relaxed">
              Request a booking directly from the profile calendar, confirm details in writing, and
              meet comfortably at reputable public locations.
            </p>
          </div>
        </div>
      </section>

      {/* Benefits & Safety */}
      <section className="bg-[#262626] text-white py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
            <div className="lg:col-span-5 space-y-5">
              <div className="inline-flex items-center gap-2 text-xs font-medium text-[#FCAF45]">
                <ShieldCheck className="w-4 h-4" />
                <span>Trust & safety first</span>
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold leading-tight">
                Built with privacy controls and adult-only standards.
              </h2>
              <p className="text-sm text-white/80 leading-relaxed">
                {db.content.safetySummary}
              </p>
              <button
                type="button"
                onClick={() => navigate('/safety')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold ig-gradient text-white hover:brightness-95 transition-colors"
              >
                <span>Read safety guidelines</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-8">
              <div className="space-y-4 border-t border-white/20 pt-5">
                <h3 className="font-display text-xl font-semibold text-[#FCAF45]">
                  For customers
                </h3>
                <ul className="space-y-2.5 text-sm text-white/80 leading-relaxed">
                  <li className="flex gap-2.5">
                    <Lock className="w-4 h-4 text-[#E1306C] shrink-0 mt-0.5" />
                    <span>Clear KES rates and transparent per-provider contact unlock fees.</span>
                  </li>
                  <li className="flex gap-2.5">
                    <CalendarCheck className="w-4 h-4 text-[#E1306C] shrink-0 mt-0.5" />
                    <span>Saved companions, booking history, and unlocked contact logs in one dashboard.</span>
                  </li>
                  <li className="flex gap-2.5">
                    <ShieldCheck className="w-4 h-4 text-[#E1306C] shrink-0 mt-0.5" />
                    <span>Verified badges are awarded strictly after manual review—never automatically.</span>
                  </li>
                </ul>
              </div>

              <div className="space-y-4 border-t border-white/20 pt-5">
                <h3 className="font-display text-xl font-semibold text-[#FCAF45]">
                  For independent providers
                </h3>
                <ul className="space-y-2.5 text-sm text-white/80 leading-relaxed">
                  <li className="flex gap-2.5">
                    <Lock className="w-4 h-4 text-[#E1306C] shrink-0 mt-0.5" />
                    <span>Your private phone number stays shielded from public scraping and browsing.</span>
                  </li>
                  <li className="flex gap-2.5">
                    <CalendarCheck className="w-4 h-4 text-[#E1306C] shrink-0 mt-0.5" />
                    <span>Full control over your calendar slots, rates, categories, and booking approvals.</span>
                  </li>
                  <li className="flex gap-2.5">
                    <ShieldCheck className="w-4 h-4 text-[#E1306C] shrink-0 mt-0.5" />
                    <span>Applications are reviewed by an administrator before publication.</span>
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* FAQs */}
      <section className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#262626]">
            Frequently asked questions
          </h2>
          <button
            type="button"
            onClick={() => navigate('/faqs')}
            className="text-sm font-semibold text-[#262626] hover:text-[#E1306C] whitespace-nowrap"
          >
            View all FAQs
          </button>
        </div>

        <div className="divide-y divide-[#DBDBDB] border-y border-[#DBDBDB]">
          {db.content.faqs
            .slice()
            .sort((a, b) => a.order - b.order)
            .slice(0, 5)
            .map((faq) => {
              const isOpen = openFaqId === faq.id;
              return (
                <div key={faq.id}>
                  <button
                    type="button"
                    onClick={() => setOpenFaqId(isOpen ? null : faq.id)}
                    className="w-full py-5 flex items-center justify-between gap-4 text-left"
                    aria-expanded={isOpen}
                  >
                    <span className="text-base font-semibold text-[#262626]">{faq.question}</span>
                    <ChevronDown
                      className={`w-4 h-4 text-[#737373] shrink-0 transition-transform duration-200 ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <p className="pb-5 text-sm text-[#737373] leading-relaxed max-w-2xl">
                      {faq.answer}
                    </p>
                  )}
                </div>
              );
            })}
        </div>
      </section>
    </div>
  );
};
