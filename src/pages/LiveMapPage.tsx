import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Crosshair,
  ExternalLink,
  Search,
  ShieldCheck,
  X,
  ChevronUp,
  ChevronDown,
  Map as MapIcon,
  LayoutGrid,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { OpenStreetMapView, MapProviderEntry } from '../components/map/OpenStreetMapView';
import { HierarchicalLocationSelect } from '../components/ui/HierarchicalLocationSelect';
import { ProviderCard } from '../components/ui/ProviderCard';
import {
  calculateDistanceKm,
  getGoogleMapsExternalUrl,
  hasValidCoordinates,
  providerMatchesLocationFilter,
  providerMatchesSearchQuery,
  resolveProviderPublicCoordinates,
} from '../services/locationService';
import { formatKes } from '../utils/format';
import { applySeo } from '../utils/seo';

export const LiveMapPage: React.FC = () => {
  const { db, publishedProviders, activeCategories, getCategoryById, navigate, pushToast } = useApp();

  const [query, setQuery] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [countyId, setCountyId] = useState('');
  const [townId, setTownId] = useState('');
  const [neighbourhoodId, setNeighbourhoodId] = useState('');
  const [selectedCountyName, setSelectedCountyName] = useState('');
  const [selectedTownName, setSelectedTownName] = useState('');
  const [selectedNbhName, setSelectedNbhName] = useState('');
  const [availableOnly, setAvailableOnly] = useState(false);

  const [selectedProviderId, setSelectedProviderId] = useState<string | null>(null);
  const [recenterTarget, setRecenterTarget] = useState<{ lat: number; lng: number; zoom?: number } | null>(null);
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [geoStatus, setGeoStatus] = useState<'idle' | 'requesting' | 'granted' | 'denied'>('idle');

  // Mobile view switch & expandable bottom drawer
  const [mobileView, setMobileView] = useState<'map' | 'list'>('map');
  const [drawerExpanded, setDrawerExpanded] = useState(false);

  // Refs for bidirectional auto-scroll when clicking a map marker
  const cardRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  useEffect(() => {
    applySeo({
      title: 'Explore Companions Near You — TrustMatePlus Kenya Map',
      description:
        'Discover available independent adult companions across Kenya using approximate public neighbourhood locations.',
      path: '/map',
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: 'TrustMatePlus Kenya Live Companion Map',
        description:
          'Browse published public companionship profiles across Nairobi, Mombasa, Kisumu, Nakuru, and all 47 Kenyan counties.',
      },
    });
  }, []);

  // Scroll right-side listing panel to selected provider whenever a marker is clicked
  useEffect(() => {
    if (!selectedProviderId) return;
    const node = cardRefs.current.get(selectedProviderId);
    if (node) {
      node.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [selectedProviderId]);

  const entries: MapProviderEntry[] = useMemo(() => {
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
        if (categoryId && !p.categoryIds.includes(categoryId)) return false;
        if (availableOnly && !p.isAvailableNow) return false;
        if (
          !providerMatchesLocationFilter(p, db.locations, {
            countyId,
            townId,
            neighbourhoodId,
            countyName: selectedCountyName,
            townName: selectedTownName,
            neighbourhoodName: selectedNbhName,
          })
        ) {
          return false;
        }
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

    if (userLocation) {
      list.sort((a, b) => (a.distanceKm ?? 99999) - (b.distanceKm ?? 99999));
    }
    return list;
  }, [
    publishedProviders,
    db.locations,
    getCategoryById,
    query,
    categoryId,
    availableOnly,
    countyId,
    townId,
    neighbourhoodId,
    selectedCountyName,
    selectedTownName,
    selectedNbhName,
    userLocation,
  ]);

  const mappedCount = useMemo(
    () =>
      entries.filter((e) => Boolean(resolveProviderPublicCoordinates(e.provider, db.locations)))
        .length,
    [entries, db.locations]
  );

  const handleFindNearMe = () => {
    if (!navigator.geolocation) {
      setGeoStatus('denied');
      pushToast('info', 'Geolocation unavailable', 'Select a county or neighbourhood manually below.');
      return;
    }
    setGeoStatus('requesting');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setGeoStatus('granted');
        setDrawerExpanded(true);
        pushToast(
          'success',
          'Approximate area detected',
          'Showing nearby published listings sorted by approximate distance. Your GPS is not stored.'
        );
      },
      () => {
        setGeoStatus('denied');
        pushToast(
          'info',
          'Location permission declined',
          'You can browse manually by choosing a Kenyan county, town, or neighbourhood.'
        );
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 }
    );
  };

  const clearFilters = () => {
    setQuery('');
    setCategoryId('');
    setCountyId('');
    setTownId('');
    setNeighbourhoodId('');
    setSelectedCountyName('');
    setSelectedTownName('');
    setSelectedNbhName('');
    setAvailableOnly(false);
    setSelectedProviderId(null);
    setRecenterTarget(null);
  };

  const areaSearchLabel = selectedNbhName || selectedTownName || selectedCountyName || 'Kenya';
  const unlockFee = db.settings.contactUnlockFeeKes;

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-5">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-[#DBDBDB]">
        <div>
          <h1 className="font-display text-2xl sm:text-4xl font-bold text-[#262626]">
            Explore Companions Near You
          </h1>
          <p className="text-sm sm:text-base text-[#737373] mt-1">
            Discover available providers across Kenya. Click any marker or listing to sync.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleFindNearMe}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold ig-gradient text-white hover:brightness-95 transition-all"
          >
            <Crosshair className="w-4 h-4" />
            <span>{geoStatus === 'requesting' ? 'Requesting…' : 'Find Near Me'}</span>
          </button>
          <a
            href={getGoogleMapsExternalUrl(areaSearchLabel)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg text-xs font-semibold border border-[#DBDBDB] bg-white text-[#5B51D8] hover:bg-[#5B51D8]/5"
          >
            <span>Open in Google Maps</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>

      {/* Filters bar */}
      <div className="bg-white rounded-xl border border-[#DBDBDB] p-4 space-y-3.5">
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-5 relative">
            <Search className="w-4 h-4 text-[#737373] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search Karen, Nyali, Westlands, name, or category…"
              aria-label="Search locations, providers, or categories"
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
            />
          </div>
          <div className="sm:col-span-4">
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              aria-label="Filter by category"
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
            >
              <option value="">All service categories</option>
              {activeCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-3 flex items-center justify-between gap-2 px-1">
            <label className="flex items-center gap-2 text-sm text-[#262626] cursor-pointer whitespace-nowrap">
              <input
                type="checkbox"
                checked={availableOnly}
                onChange={(e) => setAvailableOnly(e.target.checked)}
                className="accent-[#E1306C]"
              />
              <span>Available now</span>
            </label>
            {(query.trim() ||
              categoryId ||
              countyId ||
              townId ||
              neighbourhoodId ||
              selectedCountyName ||
              selectedTownName ||
              selectedNbhName ||
              availableOnly) && (
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#E1306C] hover:underline"
              >
                <X className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            )}
          </div>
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
            setSelectedCountyName(next.countyName);
            setTownId(next.townId);
            setSelectedTownName(next.townName);
            setNeighbourhoodId(next.neighbourhoodId);
            setSelectedNbhName(next.neighbourhoodName);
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
      </div>

      {/* Mobile Map / List Switcher */}
      <div className="lg:hidden flex items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-[#DBDBDB] bg-white p-1">
          <button
            type="button"
            onClick={() => setMobileView('map')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold ${
              mobileView === 'map' ? 'ig-gradient text-white' : 'text-[#262626]'
            }`}
          >
            <MapIcon className="w-3.5 h-3.5" />
            <span>Map</span>
          </button>
          <button
            type="button"
            onClick={() => setMobileView('list')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold ${
              mobileView === 'list' ? 'ig-gradient text-white' : 'text-[#262626]'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>Listings ({entries.length})</span>
          </button>
        </div>
        <span className="font-mono-num text-xs font-bold text-[#16864A]">
          Unlock: {formatKes(unlockFee)}
        </span>
      </div>

      {/* MAIN DESKTOP SPLIT: Map LEFT + Independently Scrollable Listing Cards RIGHT */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT: Interactive Kenya Map */}
        <div
          className={`lg:col-span-7 lg:sticky lg:top-20 space-y-2.5 ${
            mobileView === 'list' ? 'hidden lg:block' : 'block'
          }`}
        >
          <OpenStreetMapView
            entries={entries}
            selectedProviderId={selectedProviderId}
            onSelectProvider={(id) => {
              setSelectedProviderId(id);
              setDrawerExpanded(true);
            }}
            userLocation={userLocation}
            recenterTarget={recenterTarget}
            heightClass="h-[460px] sm:h-[560px] lg:h-[calc(100vh-13rem)] lg:min-h-[540px] lg:max-h-[760px]"
            onRequestFindNearMe={handleFindNearMe}
          />
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#737373] px-1">
            <span>
              <strong className="font-mono-num text-[#262626]">{mappedCount}</strong> published{' '}
              {mappedCount === 1 ? 'listing' : 'listings'} pinned
              {entries.length > mappedCount && (
                <>
                  {' '}
                  · <strong className="font-mono-num text-[#262626]">{entries.length - mappedCount}</strong>{' '}
                  searchable without pin
                </>
              )}{' '}
              · Contact unlock:{' '}
              <strong className="font-mono-num text-[#16864A]">{formatKes(unlockFee)}</strong>
            </span>
            <button
              type="button"
              onClick={() => navigate('/marketplace')}
              className="font-semibold text-[#C13584] hover:underline"
            >
              Open full marketplace →
            </button>
          </div>
        </div>

        {/* RIGHT: Visible Scrollable Provider Listing Cards (Desktop) + Expandable Bottom Drawer (Mobile) */}
        <div
          className={`lg:col-span-5 ${
            mobileView === 'map'
              ? 'bg-white lg:bg-transparent rounded-xl lg:rounded-none border border-[#DBDBDB] lg:border-0 overflow-hidden lg:overflow-visible'
              : 'block'
          }`}
        >
          {/* Mobile expandable bottom drawer header */}
          <button
            type="button"
            onClick={() => setDrawerExpanded((prev) => !prev)}
            className={`lg:hidden w-full flex items-center justify-between px-4 py-3.5 bg-white border-b border-[#DBDBDB] text-sm font-bold text-[#262626] ${
              mobileView === 'list' ? 'hidden' : 'flex'
            }`}
          >
            <span>
              {userLocation ? 'Nearby listings' : 'Published listings'} ({entries.length})
            </span>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#E1306C]">
              {drawerExpanded ? 'Collapse' : 'Expand'}
              {drawerExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
            </span>
          </button>

          {/* Desktop panel header */}
          <div className="hidden lg:flex items-center justify-between mb-3 px-1">
            <h2 className="text-sm font-bold text-[#262626]">
              {userLocation ? 'Nearby published listings' : 'Published listings'} ({entries.length})
            </h2>
            <span className="text-xs text-[#737373]">Click any card to locate on map</span>
          </div>

          <div
            className={`${
              mobileView === 'map' && !drawerExpanded ? 'max-h-[260px] lg:max-h-[calc(100vh-14.5rem)]' : 'lg:max-h-[calc(100vh-14.5rem)]'
            } overflow-y-auto space-y-3 p-3 lg:p-0 lg:pr-1`}
          >
            {entries.length === 0 ? (
              <div className="bg-white rounded-xl border border-[#DBDBDB] p-8 text-center text-sm text-[#737373]">
                No published listings match your current search or location filter.
              </div>
            ) : (
              entries.map(({ provider, distanceKm }) => (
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
              ))
            )}
          </div>
        </div>
      </div>

      {/* Privacy & Attribution notice */}
      <div className="bg-white rounded-xl border border-[#DBDBDB] p-4 flex items-start gap-3 text-xs text-[#737373]">
        <ShieldCheck className="w-4 h-4 text-[#E1306C] shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong className="text-[#262626]">Privacy first:</strong> Pins represent approximate
          public neighbourhood or town areas only (for example Karen, Westlands, or Nyali).
          TrustMatePlus never displays residential home addresses, exact GPS coordinates, or live
          movements. Visitor location from &ldquo;Find Near Me&rdquo; is used temporarily in your
          browser and is never stored.
        </p>
      </div>
    </div>
  );
};
