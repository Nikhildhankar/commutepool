import { useEffect, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';

/**
 * C8: MapView using MapLibre GL JS + OpenFreeMap vector tiles.
 * Gracefully degrades to a crisp text summary if WebGL is unavailable.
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

  useEffect(() => {
    if (!containerRef.current) return;
    let map;
    try {
      map = new maplibregl.Map({
        container: containerRef.current,
        style: 'https://tiles.openfreemap.org/styles/liberty',
        center,
        zoom,
      });

      map.on('load', () => {
        if (routeCoords.length >= 2) {
          map.addSource('route', {
            type: 'geojson',
            data: {
              type: 'Feature',
              geometry: {
                type: 'LineString',
                coordinates: routeCoords.map((p) => [p.lng, p.lat]),
              },
            },
          });
          map.addLayer({
            id: 'route-line',
            type: 'line',
            source: 'route',
            paint: { 'line-color': '#059669', 'line-width': 4 },
          });
        }
      });

      markers.forEach((m) => {
        new maplibregl.Marker({ color: m.color || '#059669' })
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
  }, [routeCoords, markers, center, zoom]);

  if (webglError) {
    return (
      <div className={`${className} bg-slate-100 flex items-center justify-center p-4 text-xs text-slate-600`}>
        Map preview unavailable in this browser; route points are listed below.
      </div>
    );
  }

  return <div ref={containerRef} className={className} aria-label="Commute route map" />;
}
