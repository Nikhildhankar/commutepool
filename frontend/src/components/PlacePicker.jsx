import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { LocateFixed, MapPin, Search } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  PRIMARY_MAP_STYLE,
  attachTileFallback,
  reverseGeocode,
} from '../utils/mapStyle.js';

const PILOT_LANDMARKS = [
  { label: 'NIT Raipur', lat: 21.2497, lng: 81.605 },
  { label: 'Raipur Railway Station', lat: 21.2566, lng: 81.6299 },
  { label: 'Telibandha, Raipur', lat: 21.2408, lng: 81.6626 },
  { label: 'Sector 6, Bhilai', lat: 21.1938, lng: 81.3509 },
  { label: 'Bhilai Steel Plant Gate', lat: 21.1865, lng: 81.3752 },
  { label: 'IIT Bhilai, Kutelabhata', lat: 21.2471, lng: 81.3186 },
  { label: 'Durg Junction', lat: 21.1904, lng: 81.2849 },
];

/**
 * C1: Interactive PlacePicker supporting:
 * - Debounced live OpenStreetMap Nominatim India search (countrycodes=in)
 * - Browser geolocation ("Use my location") with reverse geocoding
 * - Interactive MapLibre click/drag-to-pin mini-map with flyTo sync
 * - Optional quick landmarks & manual coordinates
 */
export default function PlacePicker({ label, value, onChange }) {
  const selectId = useId();
  const searchId = useId();
  const mapRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markerRef = useRef(null);
  const latestRef = useRef({ value, onChange });
  latestRef.current = { value, onChange };

  const abortRef = useRef(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searchFeedback, setSearchFeedback] = useState('');
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);
  const [showMap, setShowMap] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const handlePreset = (e) => {
    const found = PILOT_LANDMARKS.find((p) => p.label === e.target.value);
    if (found) onChange(found);
  };

  const searchAddress = useCallback(async (rawQuery) => {
    const q = (rawQuery ?? query).trim();
    if (!q) return;
    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setSearching(true);
    setSearchFeedback('');
    try {
      const res = await fetch(`/api/places/search?q=${encodeURIComponent(q)}`, {
        signal: controller.signal,
        credentials: 'include',
      });
      if (!res.ok) {
        setResults([]);
        setSearchFeedback('Search unavailable right now.');
        return;
      }
      const mapped = await res.json();
      setResults(Array.isArray(mapped) ? mapped : []);
      if (!mapped || mapped.length === 0) setSearchFeedback('No places found in India.');
    } catch (err) {
      if (err.name !== 'AbortError') {
        setResults([]);
        setSearchFeedback('Could not search places.');
      }
    } finally {
      setSearching(false);
    }
  }, [query]);

  // Debounced live autocomplete when typing >= 3 chars
  useEffect(() => {
    const q = query.trim();
    if (q.length < 3) {
      setResults([]);
      setSearchFeedback('');
      return undefined;
    }
    const timer = setTimeout(() => {
      searchAddress(q);
    }, 350);
    return () => clearTimeout(timer);
  }, [query, searchAddress]);

  const useMyLocation = () => {
    if (!navigator.geolocation) {
      setSearchFeedback('Location is not supported by this browser.');
      return;
    }
    setLocating(true);
    setSearchFeedback('');
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(5));
        const lng = Number(pos.coords.longitude.toFixed(5));
        const resolved = await reverseGeocode(lat, lng);
        onChange({ label: resolved, lat, lng });
        setLocating(false);
      },
      () => {
        setSearchFeedback('Could not access current location.');
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 6000 }
    );
  };

  // Initialize MapLibre mini-map only when showMap toggles on
  useEffect(() => {
    if (!showMap || !mapRef.current) return undefined;
    let map;
    const applyPin = async (lat, lng) => {
      const rLat = Number(lat.toFixed(5));
      const rLng = Number(lng.toFixed(5));
      latestRef.current.onChange({
        label: `Pinned (${rLat.toFixed(3)}, ${rLng.toFixed(3)})`,
        lat: rLat,
        lng: rLng,
      });
      const resolved = await reverseGeocode(rLat, rLng);
      latestRef.current.onChange({ label: resolved, lat: rLat, lng: rLng });
    };

    try {
      const initVal = latestRef.current.value;
      const initLng = initVal.lng ?? 81.48;
      const initLat = initVal.lat ?? 21.22;
      map = new maplibregl.Map({
        container: mapRef.current,
        style: PRIMARY_MAP_STYLE,
        center: [initLng, initLat],
        zoom: 13,
      });
      mapInstanceRef.current = map;
      attachTileFallback(map);
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');

      const marker = new maplibregl.Marker({ color: '#047857', draggable: true })
        .setLngLat([initLng, initLat])
        .addTo(map);
      marker.on('dragend', () => {
        const ll = marker.getLngLat();
        applyPin(ll.lat, ll.lng);
      });
      markerRef.current = marker;

      map.on('click', (e) => {
        marker.setLngLat([e.lngLat.lng, e.lngLat.lat]);
        applyPin(e.lngLat.lat, e.lngLat.lng);
      });
    } catch {
      // Headless / no-WebGL fallback
    }
    return () => {
      markerRef.current = null;
      mapInstanceRef.current = null;
      if (map) map.remove();
    };
  }, [showMap]);

  // Sync marker position and fly mini-map when value changes
  useEffect(() => {
    if (typeof value.lat === 'number' && typeof value.lng === 'number') {
      if (markerRef.current) {
        markerRef.current.setLngLat([value.lng, value.lat]);
      }
      if (mapInstanceRef.current) {
        mapInstanceRef.current.flyTo?.({ center: [value.lng, value.lat], zoom: 13, duration: 400 });
      }
    }
  }, [value.lat, value.lng]);

  return (
    <div className="space-y-2.5 rounded-xl border border-[#0f172a]/15 bg-[#faf6ef]/70 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={searchId} className="block text-[11px] font-bold uppercase tracking-wide text-[#475569]">
          {label}
        </label>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={useMyLocation}
            disabled={locating}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0f172a] hover:text-[#047857] cursor-pointer disabled:opacity-50"
          >
            <LocateFixed className="w-3.5 h-3.5" />
            {locating ? 'Locating…' : 'My location'}
          </button>
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="text-[11px] font-semibold text-[#475569] hover:text-[#0f172a] cursor-pointer"
          >
            {showAdvanced ? 'Hide options' : 'Presets & coords'}
          </button>
          <button
            type="button"
            onClick={() => setShowMap((v) => !v)}
            className="inline-flex items-center gap-1 text-xs font-bold text-[#047857] hover:underline cursor-pointer"
          >
            <MapPin className="w-3.5 h-3.5" />
            {showMap ? 'Hide map' : 'Pick on map'}
          </button>
        </div>
      </div>

      {/* Selected place display name */}
      <input
        type="text"
        aria-label={`${label} name`}
        placeholder="Place name"
        value={value.label}
        onChange={(e) => onChange({ ...value, label: e.target.value })}
        className="w-full rounded-xl border border-[#0f172a]/20 bg-white px-3 py-2 text-sm font-semibold text-[#0f172a] focus:outline-none focus:ring-2 focus:ring-[#047857]"
      />

      {/* Live address / place search */}
      <div className="flex gap-1.5">
        <input
          id={searchId}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              searchAddress(query);
            }
          }}
          placeholder="Search any college, office, or address…"
          className="flex-1 rounded-xl border border-[#0f172a]/15 bg-white px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#047857]"
        />
        <button
          type="button"
          onClick={() => searchAddress(query)}
          disabled={searching}
          aria-label={`Search ${label}`}
          className="inline-flex items-center gap-1 rounded-xl bg-[#0f172a] px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
        >
          <Search className="w-3.5 h-3.5" />
          {searching ? '…' : 'Search'}
        </button>
      </div>

      {searchFeedback && <p className="text-xs text-[#475569]">{searchFeedback}</p>}

      {results.length > 0 && (
        <ul className="rounded-xl border border-[#0f172a]/15 bg-white divide-y divide-[#0f172a]/10 max-h-40 overflow-y-auto shadow-sm">
          {results.map((r, i) => (
            <li key={`${r.lat}-${r.lng}-${i}`}>
              <button
                type="button"
                onClick={() => {
                  onChange(r);
                  setResults([]);
                  setQuery('');
                  setSearchFeedback('');
                }}
                className="w-full text-left px-3 py-2 text-xs font-medium text-[#0f172a] hover:bg-emerald-50 cursor-pointer flex items-center justify-between gap-2"
              >
                <span className="truncate">{r.label}</span>
                <span className="text-[10px] font-mono text-[#475569] shrink-0">
                  {r.lat.toFixed(2)}, {r.lng.toFixed(2)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {showMap && (
        <div
          ref={mapRef}
          className="h-44 w-full rounded-xl border border-[#0f172a]/20 overflow-hidden"
          aria-label={`Map picker for ${label}`}
        />
      )}

      {showAdvanced && (
        <div className="space-y-2 pt-1 border-t border-[#0f172a]/10">
          <select
            id={selectId}
            aria-label={`${label} quick landmarks`}
            onChange={handlePreset}
            value={PILOT_LANDMARKS.some((p) => p.label === value.label) ? value.label : ''}
            className="w-full rounded-xl border border-[#0f172a]/15 px-2.5 py-1.5 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-[#047857]"
          >
            <option value="">Or pick a quick landmark…</option>
            {PILOT_LANDMARKS.map((p) => (
              <option key={p.label} value={p.label}>
                {p.label}
              </option>
            ))}
          </select>

          <div className="grid grid-cols-2 gap-2">
            <input
              type="number"
              step="0.0001"
              aria-label={`${label} latitude`}
              placeholder="Lat"
              value={value.lat ?? ''}
              onChange={(e) =>
                onChange({ ...value, lat: e.target.value === '' ? 0 : Number(e.target.value) })
              }
              className="rounded-xl border border-[#0f172a]/15 px-2.5 py-1.5 text-xs font-mono bg-white"
            />
            <input
              type="number"
              step="0.0001"
              aria-label={`${label} longitude`}
              placeholder="Lng"
              value={value.lng ?? ''}
              onChange={(e) =>
                onChange({ ...value, lng: e.target.value === '' ? 0 : Number(e.target.value) })
              }
              className="rounded-xl border border-[#0f172a]/15 px-2.5 py-1.5 text-xs font-mono bg-white"
            />
          </div>
        </div>
      )}
    </div>
  );
}
