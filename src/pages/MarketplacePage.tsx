import React, { useMemo, useRef, useState, useEffect } from 'react';
import {
  Search,
  SlidersHorizontal,
  X,
  LayoutGrid,
  Map as MapIcon,
  Crosshair,
  ChevronUp,
  ChevronDown,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ProviderCard } from '../components/ui/ProviderCard';
import { OpenStreetMapView } from '../components/map/OpenStreetMapView';
import { HierarchicalLocationSelect } from '../components/ui/HierarchicalLocationSelect';
import {
  calculateDistanceKm,
  hasValidCoordinates,
  providerMatchesLocationFilter,
  providerMatchesSearchQuery,
  resolveProviderPublicCoordinates,
} from '../services/locationService';
import { formatKes } from '../utils/format';
import { applySeo } from '../utils/seo';

export const MarketplacePage: React.FC = () => {
  const {
    db,
    publishedProviders,
    activeCategories,
    getCategoryById,
    route,
    navigate,
    pushToast,
  } = useApp();

  const initialParams = useMemo(() => {
    const idx = route.indexOf('?');
    return new URLSearchParams(idx >= 0 ? route.slice(idx + 1) : '');
  }, [route]);

  const [viewMode, setViewMode] = useState<'list' | 'map'>(
    initialParams.get('view') === 'map' ? 'map' : 'list'
  );
  const [query, setQuery] = useState(initialParams.get('q') || '');
  const [countyId, setCountyId] = useState('');
  const [townId, setTownId] = useState('');
  const [neighbourhoodId, setNeighbourhoodId] = useState('');
  const [countyName, setCountyName] = useState(initialParams.get('city') || '');
  const [townName, setTownName] = useState('');
  const [nbhName, setNbhName] = useState('');
  const [categoryId, setCategoryId] = useState(initialParams.get('category') || '');
  const [maxPrice, setMaxPrice] = useState(10000);
  const [availableOnly, setAvailableOnly] = useState(false);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [sortBy, setSortBy] = useState<'newest' | 'price_asc' | 'price_desc' | 'availability' | 'distance'>('newest');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [selectedProviderId, setSelectedProviderId] = useState<string | null>(null);
  const [recenterTarget, setRecenterTarget] = useState<{ lat: number; lng: number; zoom?: number } | null>(null);
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [drawerExpanded, setDrawerExpanded] = useState(false);

  const cardRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  useEffect(() => {
    applySeo({
      title: 'Companion Marketplace — Browse Verified Profiles in Kenya | TrustMatePlus',
      description:
        'Filter adult non-sexual companions by category, county, town, neighbourhood, and availability across Kenya.',
      path: '/marketplace',
    });
  }, []);

  useEffect(() => {
    const q = initialParams.get('q');
    const c = initialParams.get('city');
    const cat = initialParams.get('category');
    if (q !== null) setQuery(q);
    if (c !== null) {
      setCountyName(c);
      const matched = db.locations.find(
        (l) => l.level === 'county' && l.county.toLowerCase() === c.trim().toLowerCase()
      );
      if (matched) {
        setCountyId(matched.id);
        setTownId('');
        setTownName('');
        setNeighbourhoodId('');
        setNbhName('');
      }
    }
    if (cat !== null) setCategoryId(cat);
  }, [initialParams, db.locations]);

  // Auto-scroll listing panel to selected marker
  useEffect(() => {
    if (viewMode !== 'map' || !selectedProviderId) return;
    const el = cardRefs.current.get(selectedProviderId);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [selectedProviderId, viewMode]);

  const entries = useMemo(() => {
    const list = publishedProviders
      .filter((p) => {
        if (
          query.trim() &&
          !providerMatchesSearchQuery(
            p,
            query,
            db.locations,
            (cid) => getCategoryById(cid)?.name || ''
          )
        ) {
          return false;
        }
        if (
          !providerMatchesLocationFilter(p, db.locations, {
            countyId,
            townId,
            neighbourhoodId,
            countyName,
            townName,
            neighbourhoodName: nbhName,
          })
        ) {
          return false;
        }
        if (categoryId && !p.categoryIds.includes(categoryId)) return false;
        if (p.hourlyRateKes > maxPrice) return false;
        if (availableOnly && !p.isAvailableNow) return false;
        if (verifiedOnly && p.verificationStatus !== 'verified') return false;
        return true;
      })
      .map((provider) => {
        const coords = resolveProviderPublicCoordinates(provider, db.locations);
        const distanceKm =
          userLocation && coords
            ? calculateDistanceKm(userLocation.lat, userLocation.lng, coords.lat, coords.lng)
            : null;
        return { provider, distanceKm };
      });

    return list.sort((a, b) => {
      if (sortBy === 'distance' && userLocation) {
        return (a.distanceKm ?? 99999) - (b.distanceKm ?? 99999);
      }
      if (sortBy === 'price_asc') return a.provider.hourlyRateKes - b.provider.hourlyRateKes;
      if (sortBy === 'price_desc') return b.provider.hourlyRateKes - a.provider.hourlyRateKes;
      if (sortBy === 'availability') {
        return Number(b.provider.isAvailableNow) - Number(a.provider.isAvailableNow);
      }
      return b.provider.createdAt.localeCompare(a.provider.createdAt);
    });
  }, [
    publishedProviders,
    db.locations,
    getCategoryById,
    query,
    countyId,
    townId,
    neighbourhoodId,
    countyName,
    townName,
    nbhName,
    categoryId,
    maxPrice,
    availableOnly,
    verifiedOnly,
    sortBy,
    userLocation,
  ]);

  const hasFilters =
    Boolean(query.trim()) ||
    Boolean(countyId) ||
    Boolean(townId) ||
    Boolean(neighbourhoodId) ||
    Boolean(countyName) ||
    Boolean(townName) ||
    Boolean(nbhName) ||
    Boolean(categoryId) ||
    maxPrice < 10000 ||
    availableOnly ||
    verifiedOnly;

  const clearFilters = () => {
    setQuery('');
    setCountyId('');
    setTownId('');
    setNeighbourhoodId('');
    setCountyName('');
    setTownName('');
    setNbhName('');
    setCategoryId('');
    setMaxPrice(10000);
    setAvailableOnly(false);
    setVerifiedOnly(false);
    setSortBy('newest');
    setSelectedProviderId(null);
    setRecenterTarget(null);
    navigate('/marketplace');
  };

  const handleFindNearMe = () => {
    if (!navigator.geolocation) {
      pushToast('info', 'Geolocation unavailable', 'Please choose a county or area manually.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setSortBy('distance');
        setViewMode('map');
        setDrawerExpanded(true);
        pushToast('success', 'Sorted by approximate distance', 'Your exact location is never stored.');
      },
      () => {
        pushToast('info', 'Location permission declined', 'Select a location from the dropdown instead.');
      },
      { enableHighAccuracy: false, timeout: 8000 }
    );
  };

  const unlockFee = db.settings.contactUnlockFeeKes;

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-[#DBDBDB]">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#262626]">
            Companion marketplace
          </h1>
          <p className="text-sm sm:text-base text-[#737373] mt-1.5 max-w-2xl">
            {db.content.marketplaceIntro}
          </p>
        </div>

        {/* LIST VIEW / MAP VIEW Switcher */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex rounded-xl border border-[#DBDBDB] bg-white p-1">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                viewMode === 'list'
                  ? 'ig-gradient text-white shadow-sm'
                  : 'text-[#262626] hover:bg-[#FAFAFA]'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>List view</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('map')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                viewMode === 'map'
                  ? 'ig-gradient text-white shadow-sm'
                  : 'text-[#262626] hover:bg-[#FAFAFA]'
              }`}
            >
              <MapIcon className="w-3.5 h-3.5" />
              <span>Map view</span>
            </button>
          </div>
          <p className="font-mono-num text-xs text-[#737373] whitespace-nowrap">
            {entries.length} {entries.length === 1 ? 'listing' : 'listings'}
          </p>
        </div>
      </div>

      {/* Category Filter Row */}
      <div className="flex items-center gap-2 overflow-x-auto py-4 no-scrollbar">
        <button
          type="button"
          onClick={() => setCategoryId('')}
          className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
            categoryId === ''
              ? 'bg-[#262626] text-white'
              : 'bg-white border border-[#DBDBDB] text-[#262626] hover:border-[#262626]/40'
          }`}
        >
          All categories
        </button>
        {activeCategories.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => setCategoryId(categoryId === cat.id ? '' : cat.id)}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              categoryId === cat.id
                ? 'bg-[#262626] text-white'
                : 'bg-white border border-[#DBDBDB] text-[#262626] hover:border-[#262626]/40'
            }`}
          >
            {cat.name}
          </button>
        ))}
      </div>

      {/* Search & Hierarchical Location Controls */}
      <div className="bg-white rounded-xl border border-[#DBDBDB] p-4 mb-6 space-y-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#737373] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search Karen, Makongeni, Nyali, name, or category…"
              aria-label="Search listings"
              className="w-full pl-10 pr-4 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
            />
          </div>

          <button
            type="button"
            onClick={handleFindNearMe}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg text-sm font-semibold border border-[#DBDBDB] bg-white text-[#E1306C] hover:bg-[#FAFAFA] whitespace-nowrap"
          >
            <Crosshair className="w-4 h-4" />
            <span>Find Near Me</span>
          </button>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            aria-label="Sort listings"
            className="sm:w-48 px-3 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
          >
            <option value="newest">Sort: Newest</option>
            {userLocation && <option value="distance">Nearest first (approx.)</option>}
            <option value="price_asc">Price: Low to high</option>
            <option value="price_desc">Price: High to low</option>
            <option value="availability">Availability first</option>
          </select>

          <button
            type="button"
            onClick={() => setMobileFiltersOpen((prev) => !prev)}
            className="sm:hidden inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold border border-[#DBDBDB] bg-[#FAFAFA] text-[#262626]"
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span>More filters</span>
          </button>
        </div>

        <HierarchicalLocationSelect
          locations={db.locations}
          countyId={countyId}
          townId={townId}
          neighbourhoodId={neighbourhoodId}
          showSearch={false}
          compact
          publicOnly
          onChange={(next) => {
            setCountyId(next.countyId);
            setCountyName(next.countyName);
            setTownId(next.townId);
            setTownName(next.townName);
            setNeighbourhoodId(next.neighbourhoodId);
            setNbhName(next.neighbourhoodName);
            if (
              next.selectedNode &&
              hasValidCoordinates(next.selectedNode.latitude, next.selectedNode.longitude)
            ) {
              setRecenterTarget({
                lat: next.selectedNode.latitude as number,
                lng: next.selectedNode.longitude as number,
                zoom:
                  next.selectedNode.level === 'neighbourhood'
                    ? 13
                    : next.selectedNode.level === 'town'
                    ? 11
                    : 8,
              });
            }
          }}
        />

        <div
          className={`${
            mobileFiltersOpen ? 'flex' : 'hidden sm:flex'
          } flex-wrap items-center justify-between gap-4 pt-3 border-t border-[#DBDBDB] text-sm`}
        >
          <div className="flex flex-wrap items-center gap-5">
            <label className="flex items-center gap-2 cursor-pointer text-[#262626]">
              <input
                type="checkbox"
                checked={availableOnly}
                onChange={(e) => setAvailableOnly(e.target.checked)}
                className="accent-[#E1306C]"
              />
              <span>Available now</span>
            </label>

            <label className="flex items-center gap-2 cursor-pointer text-[#262626]">
              <input
                type="checkbox"
                checked={verifiedOnly}
                onChange={(e) => setVerifiedOnly(e.target.checked)}
                className="accent-[#E1306C]"
              />
              <span>Verified profiles only</span>
            </label>

            <label className="flex items-center gap-3 text-[#262626]">
              <span className="text-xs text-[#737373] whitespace-nowrap">
                Max rate: <strong className="font-mono-num text-[#262626]">{formatKes(maxPrice)}/hr</strong>
              </span>
              <input
                type="range"
                min={1500}
                max={10000}
                step={500}
                value={maxPrice}
                onChange={(e) => setMaxPrice(Number(e.target.value))}
                className="w-28 sm:w-36 accent-[#E1306C]"
              />
            </label>
          </div>

          {hasFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#E1306C] hover:underline"
            >
              <X className="w-3.5 h-3.5" />
              <span>Reset filters</span>
            </button>
          )}
        </div>
      </div>

      {/* Results: LIST VIEW or SYNCHRONIZED MAP VIEW (Map LEFT + Cards RIGHT) */}
      {entries.length === 0 ? (
        publishedProviders.length === 0 ? (
          <div className="bg-white rounded-xl border border-[#DBDBDB] p-12 text-center space-y-3">
            <h2 className="font-display text-xl font-bold text-[#262626]">
              No published listings yet
            </h2>
            <p className="text-sm text-[#737373] max-w-md mx-auto leading-relaxed">
              Verified listings will appear here once published. You can still explore all 47
              Kenyan counties, towns, and localities on the interactive map.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => navigate('/map')}
                className="px-5 py-2.5 rounded-lg text-sm font-semibold ig-gradient text-white hover:brightness-95"
              >
                Explore Kenya map
              </button>
              <button
                type="button"
                onClick={() => navigate('/become-a-provider')}
                className="px-5 py-2.5 rounded-lg text-sm font-semibold border border-[#DBDBDB] bg-[#FAFAFA] text-[#262626]"
              >
                Become a provider
              </button>
            </div>
          </div>
        ) : (
          <div className="bg-white rounded-xl border border-[#DBDBDB] p-12 text-center">
            <h2 className="font-display text-xl font-bold text-[#262626]">
              No companions match your filters
            </h2>
            <p className="text-sm text-[#737373] mt-2 max-w-md mx-auto">
              Try widening your hourly rate, selecting another Kenyan county, or clearing active filters.
            </p>
            <button
              type="button"
              onClick={clearFilters}
              className="mt-5 px-5 py-2.5 rounded-lg text-sm font-semibold ig-gradient text-white hover:brightness-95"
            >
              Clear all filters
            </button>
          </div>
        )
      ) : viewMode === 'list' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {entries.map(({ provider, distanceKm }) => (
            <ProviderCard
              key={provider.id}
              provider={provider}
              distanceKm={distanceKm}
              highlighted={selectedProviderId === provider.id}
            />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* LEFT: Interactive Map */}
          <div className="lg:col-span-7 lg:sticky lg:top-20">
            <OpenStreetMapView
              entries={entries}
              selectedProviderId={selectedProviderId}
              onSelectProvider={(id) => {
                setSelectedProviderId(id);
                setDrawerExpanded(true);
              }}
              userLocation={userLocation}
              recenterTarget={recenterTarget}
              heightClass="h-[440px] sm:h-[540px] lg:h-[calc(100vh-13rem)] lg:min-h-[540px] lg:max-h-[760px]"
              onRequestFindNearMe={handleFindNearMe}
            />
          </div>

          {/* RIGHT: Independently Scrollable Full Provider Cards (Mobile bottom expandable drawer) */}
          <div className="lg:col-span-5 bg-white lg:bg-transparent rounded-xl lg:rounded-none border border-[#DBDBDB] lg:border-0 overflow-hidden lg:overflow-visible">
            <button
              type="button"
              onClick={() => setDrawerExpanded((prev) => !prev)}
              className="lg:hidden w-full flex items-center justify-between px-4 py-3.5 bg-white border-b border-[#DBDBDB] text-sm font-bold text-[#262626]"
            >
              <span>Matching providers ({entries.length})</span>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#E1306C]">
                {drawerExpanded ? 'Collapse' : 'Expand'}
                {drawerExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
              </span>
            </button>

            <div className="hidden lg:flex items-center justify-between mb-3 px-1">
              <h2 className="text-sm font-bold text-[#262626]">
                Matching listings ({entries.length})
              </h2>
              <span className="text-xs text-[#737373]">Click card to focus map pin</span>
            </div>

            <div
              className={`${
                drawerExpanded ? 'max-h-[680px]' : 'max-h-[260px]'
              } lg:max-h-[calc(100vh-14.5rem)] overflow-y-auto p-3 lg:p-0 lg:pr-1 space-y-3`}
            >
              {entries.map(({ provider, distanceKm }) => (
                <div
                  key={provider.id}
                  ref={(el) => {
                    if (el) cardRefs.current.set(provider.id, el);
                    else cardRefs.current.delete(provider.id);
                  }}
                >
                  <ProviderCard
                    provider={provider}
                    distanceKm={distanceKm}
                    highlighted={selectedProviderId === provider.id}
                    compact
                    onCardClick={() => {
                      setSelectedProviderId(provider.id);
                      const coords = resolveProviderPublicCoordinates(provider, db.locations);
                      if (coords) {
                        setRecenterTarget({ lat: coords.lat, lng: coords.lng, zoom: 13 });
                      }
                    }}
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <p className="text-xs text-[#737373] mt-10 text-center">
        All listings shown are clearly labelled fictional demonstration profiles using approximate
        area locations. Contact unlock fee:{' '}
        <span className="font-mono-num font-bold text-[#16864A]">{formatKes(unlockFee)}</span> per
        provider (simulated).
      </p>
    </div>
  );
};
