import maplibregl from 'maplibre-gl';

export const PRIMARY_MAP_STYLE = 'https://tiles.openfreemap.org/styles/liberty';

export const OSM_RASTER_STYLE = {
  version: 8,
  sources: {
    osm: {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      attribution: '© OpenStreetMap contributors',
    },
  },
  layers: [
    {
      id: 'osm-tiles',
      type: 'raster',
      source: 'osm',
    },
  ],
};

/** Fall back to OSM raster tiles if vector style fails to load. */
export function attachTileFallback(map) {
  let fellBack = false;
  map.on('error', () => {
    if (fellBack) return;
    fellBack = true;
    try {
      map.setStyle(OSM_RASTER_STYLE);
    } catch {
      // Ignore if map was already unmounted
    }
  });
}

/** Fit map viewport to 1 or more { lat, lng } points. */
export function fitBoundsToCoords(map, points) {
  if (!map || !Array.isArray(points)) return;
  const valid = points.filter(
    (p) => p && typeof p.lat === 'number' && typeof p.lng === 'number' && !Number.isNaN(p.lat) && !Number.isNaN(p.lng)
  );
  if (valid.length === 0) return;
  if (valid.length === 1) {
    map.flyTo?.({ center: [valid[0].lng, valid[0].lat], zoom: 13, duration: 400 });
    return;
  }
  const bounds = new maplibregl.LngLatBounds(
    [valid[0].lng, valid[0].lat],
    [valid[0].lng, valid[0].lat]
  );
  for (let i = 1; i < valid.length; i += 1) {
    bounds.extend([valid[i].lng, valid[i].lat]);
  }
  map.fitBounds?.(bounds, { padding: 52, maxZoom: 14, duration: 450 });
}

/** Generate a GeoJSON Polygon approximating a circle of radiusM meters around (lat, lng). */
export function makeApproxCirclePolygon(lat, lng, radiusM = 300, steps = 32) {
  const coords = [];
  const dLat = radiusM / 111320;
  const dLng = radiusM / (111320 * Math.max(0.1, Math.cos((lat * Math.PI) / 180)));
  for (let i = 0; i <= steps; i += 1) {
    const angle = (i / steps) * 2 * Math.PI;
    coords.push([lng + dLng * Math.cos(angle), lat + dLat * Math.sin(angle)]);
  }
  return {
    type: 'Feature',
    geometry: {
      type: 'Polygon',
      coordinates: [coords],
    },
  };
}

/** Reverse-geocode coordinates via backend cached proxy with graceful coordinate fallback. */
export async function reverseGeocode(lat, lng) {
  const fallback = `Pinned (${lat.toFixed(3)}, ${lng.toFixed(3)})`;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(
      `/api/places/reverse?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`,
      { signal: controller.signal, credentials: 'include' }
    );
    clearTimeout(timer);
    if (!res.ok) return fallback;
    const data = await res.json();
    return data?.label || fallback;
  } catch {
    return fallback;
  }
}
