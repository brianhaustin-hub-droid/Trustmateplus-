import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import { RotateCcw, Trash2 } from 'lucide-react';
import {
  DEFAULT_MAP_TILE_CONFIG,
  KENYA_CENTER,
  KENYA_DEFAULT_ZOOM,
} from '../../data/kenyaLocations';
import { hasValidCoordinates } from '../../services/locationService';
import { useApp } from '../../context/AppContext';

interface LocationPickerMapProps {
  latitude: number | null;
  longitude: number | null;
  onChange: (lat: number | null, lng: number | null) => void;
  heightClass?: string;
}

export const LocationPickerMap: React.FC<LocationPickerMapProps> = ({
  latitude,
  longitude,
  onChange,
  heightClass = 'h-64',
}) => {
  const { db } = useApp();
  const mapElRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const tileConfig = db.mapTileConfig || DEFAULT_MAP_TILE_CONFIG;

  useEffect(() => {
    if (!mapElRef.current || mapRef.current) return;

    const initialValid = hasValidCoordinates(latitude, longitude);
    const map = L.map(mapElRef.current, {
      center: initialValid ? [latitude as number, longitude as number] : KENYA_CENTER,
      zoom: initialValid ? 12 : KENYA_DEFAULT_ZOOM,
      scrollWheelZoom: true,
    });

    L.tileLayer(tileConfig.tileUrlTemplate, {
      attribution: tileConfig.attribution,
      maxZoom: tileConfig.maxZoom || 18,
    }).addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      const lat = Math.round(e.latlng.lat * 10000) / 10000;
      const lng = Math.round(e.latlng.lng * 10000) / 10000;
      onChangeRef.current(lat, lng);
    });

    mapRef.current = map;
    const t = window.setTimeout(() => map.invalidateSize(), 120);

    return () => {
      window.clearTimeout(t);
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (hasValidCoordinates(latitude, longitude)) {
      const pos: [number, number] = [latitude as number, longitude as number];
      if (!markerRef.current) {
        const icon = L.divIcon({
          html: '<div style="width:22px;height:22px;border-radius:9999px;background:linear-gradient(135deg,#F77737,#E1306C,#833AB4);border:3px solid #ffffff;box-shadow:0 3px 10px rgba(0,0,0,0.3);"></div>',
          className: 'bg-transparent border-0',
          iconSize: [22, 22],
          iconAnchor: [11, 11],
        });
        const marker = L.marker(pos, { icon, draggable: true }).addTo(map);
        marker.on('dragend', () => {
          const ll = marker.getLatLng();
          onChangeRef.current(
            Math.round(ll.lat * 10000) / 10000,
            Math.round(ll.lng * 10000) / 10000
          );
        });
        markerRef.current = marker;
      } else {
        markerRef.current.setLatLng(pos);
      }
    } else if (markerRef.current) {
      map.removeLayer(markerRef.current);
      markerRef.current = null;
    }
  }, [latitude, longitude]);

  const handleRecenter = () => {
    const map = mapRef.current;
    if (!map) return;
    if (hasValidCoordinates(latitude, longitude)) {
      map.setView([latitude as number, longitude as number], 12, { animate: true });
    } else {
      map.setView(KENYA_CENTER, KENYA_DEFAULT_ZOOM, { animate: true });
    }
  };

  return (
    <div className="space-y-2">
      <div className={`relative w-full overflow-hidden rounded-xl border border-[#DBDBDB] ${heightClass}`}>
        <div ref={mapElRef} className="tmp-map-container w-full h-full" />
        <div className="absolute top-2.5 right-2.5 z-[400] flex gap-1.5">
          <button
            type="button"
            onClick={handleRecenter}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#DBDBDB] text-xs font-medium text-[#262626] shadow-sm hover:bg-[#FAFAFA]"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Center</span>
          </button>
          {hasValidCoordinates(latitude, longitude) && (
            <button
              type="button"
              onClick={() => onChange(null, null)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#DBDBDB] text-xs font-medium text-[#E1306C] shadow-sm hover:bg-[#FAFAFA]"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>
          )}
        </div>
      </div>
      <p className="text-[11px] text-[#737373]">
        Click anywhere on the map or drag the marker to set an approximate public area coordinate.
        Leave empty if coordinates are not yet verified.
      </p>
    </div>
  );
};
