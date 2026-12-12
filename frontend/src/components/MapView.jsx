import { useEffect, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';

/**
 * C8: MapView using MapLibre GL JS + OpenFreeMap vector tiles.
 * Stabilizes re-renders via serialized geometry key.
 */
export default function MapView({
  routeCoords = [],
  markers = [],
  center = [81.48, 21.22],
  zoom = 11,
  className = 'h-64 w-full rounded-2xl overflow-hidden border border-slate-200',
}) {
  const containerRef = useRef(null);
  const [webglError, setWebglError] = useState(false);
  const geomKey = JSON.stringify({ routeCoords, markers, center, zoom });

  useEffect(() => {
    if (!containerRef.current) return;
    let map;
    try {
      const parsed = JSON.parse(geomKey);
      map = new maplibregl.Map({
        container: containerRef.current,
        style: 'https://tiles.openfreemap.org/styles/liberty',
        center: parsed.center,
        zoom: parsed.zoom,
      });

      map.on('load', () => {
        if (parsed.routeCoords.length >= 2) {
          map.addSource('route', {
            type: 'geojson',
            data: {
              type: 'Feature',
              geometry: {
                type: 'LineString',
                coordinates: parsed.routeCoords.map((p) => [p.lng, p.lat]),
              },
            },
          });
          map.addLayer({
            id: 'route-line',
            type: 'line',
            source: 'route',
            paint: { 'line-color': '#047857', 'line-width': 4 },
          });
        }
      });

      parsed.markers.forEach((m) => {
        new maplibregl.Marker({ color: m.color || '#047857' })
          .setLngLat([m.lng, m.lat])
          .setPopup(m.label ? new maplibregl.Popup().setText(m.label) : undefined)
          .addTo(map);
      });
    } catch {
      setWebglError(true);
    }

    return () => {
      if (map) map.remove();
    };
  }, [geomKey]);

  if (webglError) {
    return (
      <div className={`${className} bg-slate-100 flex items-center justify-center p-4 text-xs text-slate-600`}>
        Map preview unavailable in this browser; route points are listed below.
      </div>
    );
  }

  return <div ref={containerRef} className={className} aria-label="Commute route map" />;
}
