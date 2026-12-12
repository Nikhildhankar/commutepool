import maplibregl from 'maplibre-gl';
import { Route as RouteIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { apiFetch } from '../api/client.js';
import { RoutePreviewSchema } from '../api/schemas.js';
import { cn, formatDistance } from '../utils/format.js';

/**
 * Interactive two-point MapLibre route builder:
 * - Click map to assign Start (A) or End (B)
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

  const latestRef = useRef({ activePin, onStartChange, onEndChange });
  latestRef.current = { activePin, onStartChange, onEndChange };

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
    try {
      map = new maplibregl.Map({
        container: mapContainerRef.current,
        style: 'https://tiles.openfreemap.org/styles/liberty',
        center: [(start.lng + end.lng) / 2 || 81.48, (start.lat + end.lat) / 2 || 21.22],
        zoom: 11,
      });
      mapRef.current = map;

      markersRef.current.start = new maplibregl.Marker({ color: '#047857' })
        .setLngLat([start.lng, start.lat])
        .addTo(map);
      markersRef.current.end = new maplibregl.Marker({ color: '#0f172a' })
        .setLngLat([end.lng, end.lat])
        .addTo(map);

      map.on('load', () => {
        map.addSource('connected-route', {
          type: 'geojson',
          data: { type: 'Feature', geometry: { type: 'LineString', coordinates: [] } },
        });
        map.addLayer({
          id: 'connected-route-line',
          type: 'line',
          source: 'connected-route',
          paint: { 'line-color': '#047857', 'line-width': 4 },
        });
      });

      map.on('click', (e) => {
        const lat = Number(e.lngLat.lat.toFixed(5));
        const lng = Number(e.lngLat.lng.toFixed(5));
        const pt = { label: `Pinned (${lat.toFixed(3)}, ${lng.toFixed(3)})`, lat, lng };
        if (latestRef.current.activePin === 'start') {
          latestRef.current.onStartChange(pt);
        } else {
          latestRef.current.onEndChange(pt);
        }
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

  // Update markers & polyline when start/end/preview change
  useEffect(() => {
    if (markersRef.current.start) {
      markersRef.current.start.setLngLat([start.lng, start.lat]);
    }
    if (markersRef.current.end) {
      markersRef.current.end.setLngLat([end.lng, end.lat]);
    }
    const map = mapRef.current;
    if (map && map.getSource && map.getSource('connected-route')) {
      const coords = (preview?.geometry || [start, end]).map((p) => [p.lng, p.lat]);
      map.getSource('connected-route').setData({
        type: 'Feature',
        geometry: { type: 'LineString', coordinates: coords },
      });
    }
  }, [start, end, preview]);

  return (
    <div className="rounded-2xl bg-white p-4 border border-slate-200 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-xl bg-slate-100 p-1" role="group" aria-label="Active map pin">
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
                'px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer',
                activePin === pin.id ? 'bg-emerald-700 text-white' : 'text-slate-700'
              )}
            >
              {pin.text}
            </button>
          ))}
        </div>

        {preview && (
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">
            <RouteIcon className="w-3.5 h-3.5" />
            {formatDistance(preview.distance_m)} · {Math.round(preview.duration_s / 60)} min
          </span>
        )}
      </div>

      <p className="text-xs text-slate-500">
        Click anywhere on the map to move <strong>{activePin === 'start' ? startLabel : endLabel}</strong>, or search on the left.
      </p>

      {previewError && <p className="text-xs text-rose-700">{previewError}</p>}

      {webglError ? (
        <div className="h-64 w-full rounded-xl bg-slate-100 flex items-center justify-center p-4 text-xs text-slate-600">
          Interactive map unavailable in this browser; coordinates are synced above.
        </div>
      ) : (
        <div
          ref={mapContainerRef}
          className="h-72 md:h-96 w-full rounded-xl overflow-hidden border border-slate-200"
          aria-label="Connected route map"
        />
      )}
    </div>
  );
}
