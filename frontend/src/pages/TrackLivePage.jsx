import { useQuery } from '@tanstack/react-query';
import { Navigation, ShieldCheck } from 'lucide-react';
import { useParams } from 'react-router';
import { apiFetch } from '../api/client.js';
import BrandLogo from '../components/BrandLogo.jsx';
import MapView from '../components/MapView.jsx';
import { ErrorBanner } from '../components/UiPrimitives.jsx';

export default function TrackLivePage() {
  const { token } = useParams();

  const trackQ = useQuery({
    queryKey: ['track', token],
    queryFn: () => apiFetch(`/track/${token}`, { retry: false }),
    refetchInterval: 8000,
  });

  const data = trackQ.data;
  const markers =
    data?.last_lat != null && data?.last_lng != null
      ? [{ lat: data.last_lat, lng: data.last_lng, color: '#047857', label: 'Live location' }]
      : [];

  return (
    <div className="min-h-screen bg-[#faf6ef] text-[#0f172a] p-4">
      <div className="max-w-xl mx-auto space-y-4">
        <div className="flex items-center justify-between">
          <BrandLogo />
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-[#047857]">
            <ShieldCheck className="w-3.5 h-3.5" />
            Live Ride Tracker
          </span>
        </div>

        {trackQ.error && <ErrorBanner message={trackQ.error.message} />}

        {trackQ.isLoading ? (
          <div className="card-editorial p-6 text-sm text-[#475569]">Loading live ride…</div>
        ) : data ? (
          <div className="card-editorial overflow-hidden">
            <MapView routeCoords={[]} markers={markers} />
            <div className="p-5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-base font-extrabold text-[#0f172a]">
                  {data.origin_label} → {data.dest_label}
                </p>
                <span className="rounded-full bg-[#f3efe6] px-2.5 py-0.5 text-xs font-bold capitalize text-[#0f172a]">
                  {(data.trip_status || 'scheduled').replace('_', ' ')}
                </span>
              </div>
              <p className="text-xs text-[#475569]">
                {data.ride_date} · Departs {data.depart_local_time} · Driver: {data.driver_first_name}
                {data.vehicle_make ? ` · ${data.vehicle_colour || ''} ${data.vehicle_make}` : ''}
                {data.vehicle_plate ? ` (${data.vehicle_plate})` : ''}
              </p>
              <div className="pt-1 flex items-center gap-2 text-xs text-[#047857] font-semibold">
                <Navigation className="w-3.5 h-3.5" />
                {data.last_lat != null
                  ? `Updated ${data.last_updated_at ? new Date(data.last_updated_at).toLocaleTimeString() : 'just now'}`
                  : 'Waiting for GPS signal from commuter…'}
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
