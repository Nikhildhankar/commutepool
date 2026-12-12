import maplibregl from 'maplibre-gl';
import { MapPin, Search } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';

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
 * C1: Flexible PlacePicker supporting:
 * - Live OpenStreetMap Nominatim address search
 * - Interactive MapLibre click-to-pin (stable map instance via refs)
 * - Quick landmarks & manual custom label/coordinates
 */
export default function PlacePicker({ label, value, onChange }) {
  const selectId = useId();
  const searchId = useId();
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const latestRef = useRef({ value, onChange });
  latestRef.current = { value, onChange };

  const abortRef = useRef(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searchFeedback, setSearchFeedback] = useState('');
  const [searching, setSearching] = useState(false);
  const [showMap, setShowMap] = useState(false);

  const handlePreset = (e) => {
    const found = PILOT_LANDMARKS.find((p) => p.label === e.target.value);
    if (found) onChange(found);
  };

  const searchAddress = async () => {
    const q = query.trim();
    if (!q) return;
    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setSearching(true);
    setSearchFeedback('');
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(q)}`,
        { signal: controller.signal }
      );
      if (!res.ok) {
        setResults([]);
        setSearchFeedback('Search unavailable right now.');
        return;
      }
      const data = await res.json();
      const mapped = data.map((item) => ({
        label: item.display_name.split(',').slice(0, 2).join(',').trim(),
        lat: Number(Number(item.lat).toFixed(5)),
        lng: Number(Number(item.lon).toFixed(5)),
      }));
      setResults(mapped);
      if (mapped.length === 0) setSearchFeedback('No places found.');
    } catch (err) {
      if (err.name !== 'AbortError') {
        setResults([]);
        setSearchFeedback('Could not search places.');
      }
    } finally {
      setSearching(false);
    }
  };

  // Initialize MapLibre only when showMap toggles on
  useEffect(() => {
    if (!showMap || !mapRef.current) return undefined;
    let map;
    try {
      const initVal = latestRef.current.value;
      const initLng = initVal.lng ?? 81.48;
      const initLat = initVal.lat ?? 21.22;
      map = new maplibregl.Map({
        container: mapRef.current,
        style: 'https://tiles.openfreemap.org/styles/liberty',
        center: [initLng, initLat],
        zoom: 12,
      });
      const marker = new maplibregl.Marker({ color: '#047857' })
        .setLngLat([initLng, initLat])
        .addTo(map);
      markerRef.current = marker;

      map.on('click', (e) => {
        const lat = Number(e.lngLat.lat.toFixed(5));
        const lng = Number(e.lngLat.lng.toFixed(5));
        marker.setLngLat([lng, lat]);
        const cur = latestRef.current.value;
        latestRef.current.onChange({
          label:
            cur.label && !PILOT_LANDMARKS.some((p) => p.label === cur.label)
              ? cur.label
              : `Pinned (${lat.toFixed(3)}, ${lng.toFixed(3)})`,
          lat,
          lng,
        });
      });
    } catch {
      // Headless / no-WebGL fallback
    }
    return () => {
      markerRef.current = null;
      if (map) map.remove();
    };
  }, [showMap]);

  // Sync marker position if user picks a preset/search result while map is open
  useEffect(() => {
    if (markerRef.current && typeof value.lat === 'number' && typeof value.lng === 'number') {
      markerRef.current.setLngLat([value.lng, value.lat]);
    }
  }, [value.lat, value.lng]);

  return (
    <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={searchId} className="block text-xs font-semibold text-slate-800">
          {label}
        </label>
        <button
          type="button"
          onClick={() => setShowMap((v) => !v)}
          className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
        >
          <MapPin className="w-3.5 h-3.5" />
          {showMap ? 'Hide map' : 'Pick on map'}
        </button>
      </div>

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
              searchAddress();
            }
          }}
          placeholder="Search any college, office, or address…"
          className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-600"
        />
        <button
          type="button"
          onClick={searchAddress}
          disabled={searching}
          aria-label={`Search ${label}`}
          className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
        >
          <Search className="w-3.5 h-3.5" />
          {searching ? '…' : 'Search'}
        </button>
      </div>

      {searchFeedback && <p className="text-xs text-slate-600">{searchFeedback}</p>}

      {results.length > 0 && (
        <ul className="rounded-lg border border-slate-200 bg-white divide-y divide-slate-100 max-h-36 overflow-y-auto">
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
                className="w-full text-left px-3 py-2 text-xs text-slate-700 hover:bg-emerald-50 cursor-pointer"
              >
                {r.label}
              </button>
            </li>
          ))}
        </ul>
      )}

      {showMap && (
        <div
          ref={mapRef}
          className="h-44 w-full rounded-lg border border-slate-300 overflow-hidden"
          aria-label={`Map picker for ${label}`}
        />
      )}

      {/* Quick presets + custom name/coordinates */}
      <select
        id={selectId}
        aria-label={`${label} quick landmarks`}
        onChange={handlePreset}
        value={PILOT_LANDMARKS.some((p) => p.label === value.label) ? value.label : ''}
        className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
      >
        <option value="">Or pick a quick landmark…</option>
        {PILOT_LANDMARKS.map((p) => (
          <option key={p.label} value={p.label}>
            {p.label}
          </option>
        ))}
      </select>

      <div className="grid grid-cols-3 gap-2">
        <input
          type="text"
          aria-label={`${label} name`}
          placeholder="Custom place name"
          value={value.label}
          onChange={(e) => onChange({ ...value, label: e.target.value })}
          className="col-span-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
        />
        <input
          type="number"
          step="0.0001"
          aria-label={`${label} latitude`}
          placeholder="Lat"
          value={value.lat ?? ''}
          onChange={(e) =>
            onChange({ ...value, lat: e.target.value === '' ? 0 : Number(e.target.value) })
          }
          className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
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
          className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
        />
      </div>
    </div>
  );
}
