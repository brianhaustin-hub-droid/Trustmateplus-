import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { MarkerClusterGroup, MarkerCluster } from 'leaflet.markercluster';
import { Maximize2, Minimize2, Crosshair, RotateCcw } from 'lucide-react';
import { MapTileConfig, ProviderProfile } from '../../types';
import {
  DEFAULT_MAP_TILE_CONFIG,
  KENYA_CENTER,
  KENYA_DEFAULT_ZOOM,
} from '../../data/kenyaLocations';
import {
  formatDistanceApprox,
  getGoogleMapsDirectionsUrl,
  getGoogleMapsExternalUrl,
  resolveProviderPublicCoordinates,
} from '../../services/locationService';
import { useApp } from '../../context/AppContext';
import { formatKes } from '../../utils/format';

export interface MapProviderEntry {
  provider: ProviderProfile;
  distanceKm?: number | null;
}

interface OpenStreetMapViewProps {
  entries: MapProviderEntry[];
  selectedProviderId?: string | null;
  onSelectProvider?: (providerId: string | null) => void;
  userLocation?: { lat: number; lng: number } | null;
  heightClass?: string;
  tileConfig?: MapTileConfig;
  recenterTarget?: { lat: number; lng: number; zoom?: number } | null;
  onRequestFindNearMe?: () => void;
}

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

export const OpenStreetMapView: React.FC<OpenStreetMapViewProps> = ({
  entries,
  selectedProviderId,
  onSelectProvider,
  userLocation,
  heightClass = 'h-[520px] sm:h-[620px]',
  tileConfig,
  recenterTarget,
  onRequestFindNearMe,
}) => {
  const { db, navigate, getCategoryById, openContactUnlock, isProviderUnlocked } = useApp();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const mapElRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const clusterGroupRef = useRef<MarkerClusterGroup | null>(null);
  const markerByIdRef = useRef<Map<string, L.Marker>>(new Map());
  const userMarkerRef = useRef<L.Marker | null>(null);
  const onSelectRef = useRef(onSelectProvider);
  onSelectRef.current = onSelectProvider;

  const [isFullscreen, setIsFullscreen] = useState(false);

  const activeTiles = tileConfig || db.mapTileConfig || DEFAULT_MAP_TILE_CONFIG;
  const unlockFee = db.settings.contactUnlockFeeKes;

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapElRef.current || mapRef.current) return;

    const map = L.map(mapElRef.current, {
      center: KENYA_CENTER,
      zoom: KENYA_DEFAULT_ZOOM,
      zoomControl: false,
      scrollWheelZoom: true,
      touchZoom: true,
      dragging: true,
      tapHold: false,
      attributionControl: true,
    });

    L.control.zoom({ position: 'topright' }).addTo(map);

    const tileLayer = L.tileLayer(activeTiles.tileUrlTemplate, {
      attribution: activeTiles.attribution,
      maxZoom: activeTiles.maxZoom || 18,
    }).addTo(map);

    const clusterGroup = new MarkerClusterGroup({
      showCoverageOnHover: false,
      maxClusterRadius: 48,
      spiderfyOnMaxZoom: true,
      iconCreateFunction: (cluster: MarkerCluster) => {
        const count = cluster.getChildCount();
        const size = count >= 20 ? 46 : count >= 10 ? 40 : 34;
        return L.divIcon({
          html: `<div class="tmp-cluster-icon" style="width:${size}px;height:${size}px;">${count}</div>`,
          className: 'bg-transparent border-0',
          iconSize: L.point(size, size),
        });
      },
    });
    map.addLayer(clusterGroup as unknown as L.Layer);

    mapRef.current = map;
    tileLayerRef.current = tileLayer;
    clusterGroupRef.current = clusterGroup;

    // Handle popup button clicks safely via delegation
    const container = map.getContainer();
    const handlePopupClick = (ev: MouseEvent) => {
      const target = (ev.target as HTMLElement)?.closest('[data-map-action]') as HTMLElement | null;
      if (!target) return;
      const action = target.dataset.mapAction;
      const pid = target.dataset.providerId;
      if (!pid) return;
      ev.preventDefault();
      ev.stopPropagation();
      if (action === 'profile') {
        navigate(`/providers/${pid}`);
      } else if (action === 'unlock') {
        openContactUnlock(pid, 'whatsapp');
      }
    };
    container.addEventListener('click', handlePopupClick);

    const timer = window.setTimeout(() => map.invalidateSize(), 140);

    return () => {
      window.clearTimeout(timer);
      container.removeEventListener('click', handlePopupClick);
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      clusterGroupRef.current = null;
      markerByIdRef.current.clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Update tile provider dynamically without rewriting map
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }
    tileLayerRef.current = L.tileLayer(activeTiles.tileUrlTemplate, {
      attribution: activeTiles.attribution,
      maxZoom: activeTiles.maxZoom || 18,
    }).addTo(map);
  }, [activeTiles.tileUrlTemplate, activeTiles.attribution, activeTiles.maxZoom]);

  // Rebuild markers ONLY when entries/locations/fee change (NOT on selection changes, so popups stay open!)
  useEffect(() => {
    const map = mapRef.current;
    const cluster = clusterGroupRef.current;
    if (!map || !cluster) return;

    cluster.clearLayers();
    markerByIdRef.current.clear();

    entries.forEach(({ provider, distanceKm }) => {
      const coords = resolveProviderPublicCoordinates(provider, db.locations);
      if (!coords) return;

      const firstCategory =
        provider.categoryIds.map((id) => getCategoryById(id)?.name).find(Boolean) ||
        'Social Companion';
      const unlocked = isProviderUnlocked(provider.id);
      const areaLabel = provider.neighborhood
        ? `${provider.neighborhood}, ${provider.city}`
        : provider.city;
      const gmapsUrl = getGoogleMapsExternalUrl(provider.neighborhood || provider.city, provider.city);
      const gmapsDirUrl = getGoogleMapsDirectionsUrl(provider.neighborhood || provider.city, provider.city);

      const icon = L.divIcon({
        html: `<div class="tmp-marker-pin" data-marker-pid="${escapeHtml(provider.id)}">
          <img src="${escapeHtml(provider.avatarUrl)}" alt="${escapeHtml(provider.displayName)}" />
        </div>`,
        className: 'bg-transparent border-0',
        iconSize: [42, 42],
        iconAnchor: [21, 21],
        popupAnchor: [0, -22],
      });

      const distanceHtml =
        typeof distanceKm === 'number'
          ? `<div style="font-size:11px;color:#5B51D8;font-weight:600;margin-top:2px;">${escapeHtml(
              formatDistanceApprox(distanceKm)
            )}</div>`
          : '';

      const verifiedHtml =
        provider.verificationStatus === 'verified'
          ? `<span style="color:#E1306C;font-weight:600;">Verified</span>`
          : `<span style="color:#737373;">${escapeHtml(
              provider.verificationStatus === 'pending_review' ? 'In review' : 'Unverified'
            )}</span>`;

      const popupHtml = `
        <div style="background:#ffffff;color:#262626;font-family:'Plus Jakarta Sans',system-ui,sans-serif;">
          <div style="display:flex;gap:10px;padding:12px;align-items:center;">
            <img
              src="${escapeHtml(provider.avatarUrl)}"
              alt="${escapeHtml(provider.displayName)}"
              style="width:54px;height:54px;border-radius:10px;object-fit:cover;object-position:top;flex-shrink:0;border:1px solid #DBDBDB;"
            />
            <div style="min-width:0;flex:1;">
              <button
                type="button"
                data-map-action="profile"
                data-provider-id="${escapeHtml(provider.id)}"
                style="background:none;border:0;padding:0;text-align:left;cursor:pointer;font-size:15px;font-weight:700;color:#262626;line-height:1.25;width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;"
              >${escapeHtml(provider.displayName)}</button>
              <div style="font-size:11px;color:#C13584;font-weight:600;margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                ${escapeHtml(firstCategory)}
              </div>
              <div style="font-size:11px;color:#737373;margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                ${escapeHtml(areaLabel)} · ${verifiedHtml}
              </div>
              ${distanceHtml}
            </div>
          </div>
          <div style="display:flex;align-items:center;justify-content:space-between;padding:8px 12px;background:#FAFAFA;border-top:1px solid #DBDBDB;border-bottom:1px solid #DBDBDB;font-size:11px;">
            <span style="font-family:'JetBrains Mono',monospace;font-weight:600;color:#262626;">${escapeHtml(
              formatKes(provider.hourlyRateKes)
            )}/hr</span>
            <span style="color:${provider.isAvailableNow ? '#262626' : '#737373'};font-weight:500;">${escapeHtml(
              provider.availabilityLabel
            )}</span>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;padding:10px 12px 8px;">
            <button
              type="button"
              data-map-action="profile"
              data-provider-id="${escapeHtml(provider.id)}"
              style="padding:7px 8px;border-radius:8px;border:1px solid #DBDBDB;background:#FFFFFF;color:#262626;font-size:11px;font-weight:600;cursor:pointer;"
            >View profile</button>
            <button
              type="button"
              data-map-action="unlock"
              data-provider-id="${escapeHtml(provider.id)}"
              style="padding:7px 8px;border-radius:8px;border:0;background:#16864A;color:#FFFFFF;font-size:11px;font-weight:700;cursor:pointer;"
            >${unlocked ? 'View contact' : `Unlock · ${escapeHtml(formatKes(unlockFee))}`}</button>
          </div>
          <div style="padding:0 12px 10px;display:flex;align-items:center;justify-content:space-between;font-size:10px;gap:6px;">
            <a
              href="${escapeHtml(gmapsUrl)}"
              target="_blank"
              rel="noopener noreferrer"
              style="color:#5B51D8;font-weight:600;text-decoration:none;"
            >Open in Google Maps ↗</a>
            <a
              href="${escapeHtml(gmapsDirUrl)}"
              target="_blank"
              rel="noopener noreferrer"
              style="color:#737373;font-weight:600;text-decoration:none;"
            >Directions ↗</a>
          </div>
        </div>
      `;

      const marker = L.marker([coords.lat, coords.lng], { icon });
      marker.bindPopup(popupHtml, { maxWidth: 292, minWidth: 240, closeButton: true });
      marker.on('click', () => {
        onSelectRef.current?.(provider.id);
      });

      cluster.addLayer(marker);
      markerByIdRef.current.set(provider.id, marker);
    });

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entries, db.locations, unlockFee]);

  // Smoothly highlight active marker, center map & open popup WITHOUT rebuilding layers
  useEffect(() => {
    const map = mapRef.current;
    const cluster = clusterGroupRef.current;
    if (!map || !cluster) return;

    const container = map.getContainer();
    container.querySelectorAll('.tmp-marker-pin').forEach((el) => {
      const pid = (el as HTMLElement).dataset.markerPid;
      if (selectedProviderId && pid === selectedProviderId) {
        el.classList.add('is-active');
      } else {
        el.classList.remove('is-active');
      }
    });

    if (!selectedProviderId) return;
    const marker = markerByIdRef.current.get(selectedProviderId);
    if (!marker) return;

    cluster.zoomToShowLayer(marker, () => {
      const latLng = marker.getLatLng();
      const targetZoom = Math.max(map.getZoom(), 11);
      map.setView(latLng, targetZoom, { animate: true });
      marker.openPopup();
      const activeEl = container.querySelector(
        `[data-marker-pid="${CSS.escape(selectedProviderId)}"]`
      );
      if (activeEl) activeEl.classList.add('is-active');
    });
  }, [selectedProviderId]);

  // Ephemeral visitor location dot (never stored)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (userMarkerRef.current) {
      map.removeLayer(userMarkerRef.current);
      userMarkerRef.current = null;
    }
    if (userLocation) {
      const userIcon = L.divIcon({
        html: '<div class="tmp-user-dot" title="Your approximate area (not stored)"></div>',
        className: 'bg-transparent border-0',
        iconSize: [18, 18],
        iconAnchor: [9, 9],
      });
      userMarkerRef.current = L.marker([userLocation.lat, userLocation.lng], {
        icon: userIcon,
        interactive: false,
      }).addTo(map);
      map.setView([userLocation.lat, userLocation.lng], 11, { animate: true });
    }
  }, [userLocation]);

  // External recenter trigger
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !recenterTarget) return;
    map.setView([recenterTarget.lat, recenterTarget.lng], recenterTarget.zoom ?? 12, {
      animate: true,
    });
  }, [recenterTarget]);

  // Fullscreen resize sync
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const t = window.setTimeout(() => map.invalidateSize(), 120);
    return () => window.clearTimeout(t);
  }, [isFullscreen]);

  const handleRecenterKenya = () => {
    const map = mapRef.current;
    if (!map) return;
    map.setView(KENYA_CENTER, KENYA_DEFAULT_ZOOM, { animate: true });
  };

  const toggleFullscreen = () => {
    const el = wrapperRef.current;
    if (!isFullscreen) {
      setIsFullscreen(true);
      if (el && el.requestFullscreen) {
        el.requestFullscreen().catch(() => {});
      }
    } else {
      setIsFullscreen(false);
      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    }
  };

  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement) setIsFullscreen(false);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  return (
    <div
      ref={wrapperRef}
      className={`relative w-full overflow-hidden border border-[#DBDBDB] bg-[#FAFAFA] ${
        isFullscreen ? 'fixed inset-0 z-50 h-screen w-screen rounded-none' : `rounded-xl ${heightClass}`
      }`}
    >
      <div ref={mapElRef} className="tmp-map-container w-full h-full" aria-label="Interactive map of Kenya" />

      {/* Map utility controls positioned safely below Leaflet zoom buttons */}
      <div className="absolute top-[86px] right-[10px] z-[400] flex flex-col gap-1.5">
        <button
          type="button"
          onClick={toggleFullscreen}
          title={isFullscreen ? 'Exit full screen' : 'Full screen map'}
          aria-label={isFullscreen ? 'Exit full screen' : 'Full screen map'}
          className="w-[34px] h-[34px] rounded-lg bg-white border border-[#DBDBDB] text-[#262626] shadow-sm flex items-center justify-center hover:bg-[#FAFAFA] transition-colors"
        >
          {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
        </button>
        <button
          type="button"
          onClick={handleRecenterKenya}
          title="Recenter on Kenya"
          aria-label="Recenter on Kenya"
          className="w-[34px] h-[34px] rounded-lg bg-white border border-[#DBDBDB] text-[#262626] shadow-sm flex items-center justify-center hover:bg-[#FAFAFA] transition-colors"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
        {onRequestFindNearMe && (
          <button
            type="button"
            onClick={onRequestFindNearMe}
            title="Find near me"
            aria-label="Find near me"
            className="w-[34px] h-[34px] rounded-lg bg-white border border-[#DBDBDB] text-[#E1306C] shadow-sm flex items-center justify-center hover:bg-[#FAFAFA] transition-colors"
          >
            <Crosshair className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Subtle top-left privacy label */}
      <div className="absolute top-3 left-3 z-[400] max-w-[190px] sm:max-w-none bg-white/95 border border-[#DBDBDB] rounded-lg px-2.5 py-1.5 text-[11px] font-medium text-[#262626] shadow-sm">
        Approximate public areas only
      </div>
    </div>
  );
};
