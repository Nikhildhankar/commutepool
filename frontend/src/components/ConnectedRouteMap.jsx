import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { ArrowLeftRight, Route as RouteIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { apiFetch } from '../api/client.js';
import { RoutePreviewSchema } from '../api/schemas.js';
import { cn, formatDistance } from '../utils/format.js';
import {
  PRIMARY_MAP_STYLE,
  attachTileFallback,
  fitBoundsToCoords,
  reverseGeocode,
} from '../utils/mapStyle.js';

/**
 * Interactive two-point MapLibre route builder:
 * - Click map or drag A/B pins to set locations (with reverse geocoding)
 * - Auto-pans/zooms via fitBounds when searched or dragged
 * - Auto-fetches POST /commutes/preview-route and draws the connected driving route
 */
export default function ConnectedRouteMap({
  start,
  end,
  onStartChange,
  onEndChange,
  startLabel = 'Start (A)',
  endLabel = 'End (B)',
}) {
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const markersRef = useRef({ start: null, end: null });
  const [activePin, setActivePin] = useState('start');
  const [preview, setPreview] = useState(null);
  const [previewError, setPreviewError] = useState('');
  const [webglError, setWebglError] = useState(false);

  const coordsList = (preview?.geometry?.length ? preview.geometry : [start, end]).map((p) => [
    p.lng,
    p.lat,
  ]);
  const latestRef = useRef({ activePin, start, end, coordsList, onStartChange, onEndChange });
  latestRef.current = { activePin, start, end, coordsList, onStartChange, onEndChange };

  // Fetch live route preview whenever start/end coordinates change
  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      try {
        setPreviewError('');
        const res = await apiFetch('/commutes/preview-route', {
          method: 'POST',
          schema: RoutePreviewSchema,
          body: {
            origin_lat: start.lat,
            origin_lng: start.lng,
            dest_lat: end.lat,
            dest_lng: end.lng,
          },
        });
        if (active) setPreview(res);
      } catch (err) {
        if (active) {
          setPreview(null);
          setPreviewError(err.message);
        }
      }
    }, 200);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [start.lat, start.lng, end.lat, end.lng]);

  // Initialize MapLibre once
  useEffect(() => {
    if (!mapContainerRef.current) return undefined;
    let map;
    const applyPinUpdate = async (which, lat, lng) => {
      const roundedLat = Number(lat.toFixed(5));
      const roundedLng = Number(lng.toFixed(5));
      const immediate = {
        label: `Pinned (${roundedLat.toFixed(3)}, ${roundedLng.toFixed(3)})`,
        lat: roundedLat,
        lng: roundedLng,
      };
      const cb = which === 'start' ? latestRef.current.onStartChange : latestRef.current.onEndChange;
      cb(immediate);
      const resolvedLabel = await reverseGeocode(roundedLat, roundedLng);
      cb({ label: resolvedLabel, lat: roundedLat, lng: roundedLng });
    };

    try {
      map = new maplibregl.Map({
        container: mapContainerRef.current,
        style: PRIMARY_MAP_STYLE,
        center: [(start.lng + end.lng) / 2 || 81.48, (start.lat + end.lat) / 2 || 21.22],
        zoom: 11,
      });
      mapRef.current = map;
      attachTileFallback(map);
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');

      const startMarker = new maplibregl.Marker({ color: '#047857', draggable: true })
        .setLngLat([start.lng, start.lat])
        .addTo(map);
      startMarker.on('dragend', () => {
        const ll = startMarker.getLngLat();
        applyPinUpdate('start', ll.lat, ll.lng);
      });
      markersRef.current.start = startMarker;

      const endMarker = new maplibregl.Marker({ color: '#0f172a', draggable: true })
        .setLngLat([end.lng, end.lat])
        .addTo(map);
      endMarker.on('dragend', () => {
        const ll = endMarker.getLngLat();
        applyPinUpdate('end', ll.lat, ll.lng);
      });
      markersRef.current.end = endMarker;

      map.on('load', () => {
        map.addSource('connected-route', {
          type: 'geojson',
          data: {
            type: 'Feature',
            geometry: { type: 'LineString', coordinates: latestRef.current.coordsList },
          },
        });
        map.addLayer({
          id: 'connected-route-line',
          type: 'line',
          source: 'connected-route',
          paint: { 'line-color': '#047857', 'line-width': 4 },
        });
        fitBoundsToCoords(map, [latestRef.current.start, latestRef.current.end]);
      });

      map.on('click', (e) => {
        applyPinUpdate(latestRef.current.activePin, e.lngLat.lat, e.lngLat.lng);
      });
    } catch {
      setWebglError(true);
    }

    return () => {
      mapRef.current = null;
      if (map) map.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Update markers, polyline, and bounds when start/end/preview change
  useEffect(() => {
    if (markersRef.current.start) {
      markersRef.current.start.setLngLat([start.lng, start.lat]);
    }
    if (markersRef.current.end) {
      markersRef.current.end.setLngLat([end.lng, end.lat]);
    }
    const map = mapRef.current;
    if (map) {
      if (map.getSource && map.getSource('connected-route')) {
        const coords = (preview?.geometry || [start, end]).map((p) => [p.lng, p.lat]);
        map.getSource('connected-route').setData({
          type: 'Feature',
          geometry: { type: 'LineString', coordinates: coords },
        });
      }
      fitBoundsToCoords(map, [start, end, ...(preview?.geometry || [])]);
    }
  }, [start, end, preview]);

  const handleSwap = () => {
    const prevStart = start;
    const prevEnd = end;
    onStartChange(prevEnd);
    onEndChange(prevStart);
  };

  return (
    <div className="card-editorial p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div
            className="inline-flex rounded-xl border border-[#0f172a]/15 bg-[#faf6ef] p-0.5"
            role="group"
            aria-label="Active map pin"
          >
            {[
              { id: 'start', text: `Set ${startLabel}` },
              { id: 'end', text: `Set ${endLabel}` },
            ].map((pin) => (
              <button
                key={pin.id}
                type="button"
                aria-pressed={activePin === pin.id}
                onClick={() => setActivePin(pin.id)}
                className={cn(
                  'px-3 py-1 rounded-[10px] text-xs font-bold transition-colors cursor-pointer',
                  activePin === pin.id ? 'bg-[#047857] text-white' : 'text-[#0f172a]'
                )}
              >
                {pin.text}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleSwap}
            aria-label="Swap start and end"
            title="Swap start and end"
            className="inline-flex items-center gap-1 rounded-xl border border-[#0f172a]/20 bg-white px-2.5 py-1.5 text-xs font-bold text-[#0f172a] hover:bg-[#faf6ef] cursor-pointer"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            Swap
          </button>
        </div>

        {preview && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-mono font-bold text-emerald-800 tabular-nums">
            <RouteIcon className="w-3.5 h-3.5" />
            {formatDistance(preview.distance_m)} · {Math.round(preview.duration_s / 60)} min
          </span>
        )}
      </div>

      <p className="text-xs text-[#475569]">
        Click map or drag pins to move <strong>{activePin === 'start' ? startLabel : endLabel}</strong>.
      </p>

      {previewError && <p className="text-xs font-medium text-rose-700">{previewError}</p>}

      {webglError ? (
        <div className="h-64 w-full rounded-xl bg-[#faf6ef] border border-[#0f172a]/10 flex items-center justify-center p-4 text-xs text-[#475569]">
          Interactive map unavailable in this browser; coordinates are synced above.
        </div>
      ) : (
        <div
          ref={mapContainerRef}
          className="h-72 md:h-[420px] w-full rounded-xl overflow-hidden border border-[#0f172a]/15"
          aria-label="Connected route map"
        />
      )}
    </div>
  );
}
