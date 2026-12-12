import { useQuery } from '@tanstack/react-query';
import { Calendar, Car, Compass, Inbox } from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import { z } from 'zod';
import { apiFetch } from '../api/client.js';
import { CommuteSchema, MyRideItemSchema, RequestSchema } from '../api/schemas.js';
import { EmptyState, ErrorBanner, StatusChip } from '../components/UiPrimitives.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { strings } from '../strings/en.js';
import { formatDaysMask } from '../utils/format.js';

/** S3: Home (Rider & Driver mode) */
export default function HomePage() {
  const { mode } = useAuth();
  const navigate = useNavigate();

  const commutesQ = useQuery({
    queryKey: ['commutes'],
    queryFn: () => apiFetch('/commutes', { schema: z.array(CommuteSchema) }),
    enabled: mode === 'driver',
  });
  const requestsQ = useQuery({
    queryKey: ['requests'],
    queryFn: () => apiFetch('/requests', { schema: z.array(RequestSchema) }),
    enabled: mode === 'rider',
  });
  const upcomingQ = useQuery({
    queryKey: ['my-rides', 'upcoming'],
    queryFn: () => apiFetch('/me/rides?tab=upcoming', { schema: z.array(MyRideItemSchema) }),
  });
  const pendingQ = useQuery({
    queryKey: ['my-rides', 'requests'],
    queryFn: () => apiFetch('/me/rides?tab=requests', { schema: z.array(MyRideItemSchema) }),
  });

  const upcoming = (upcomingQ.data || []).slice(0, 3);
  const pendingCount = (pendingQ.data || []).filter((r) => r.role === 'driver').length;
  const activeError =
    (mode === 'rider' ? requestsQ.error : commutesQ.error) || upcomingQ.error || pendingQ.error;

  return (
    <div className="space-y-6">
      {activeError && <ErrorBanner message={activeError.message} />}

      {mode === 'rider' ? (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900">{strings.home.savedRequests}</h2>
            <button
              type="button"
              onClick={() => navigate('/requests/new')}
              className="rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer whitespace-nowrap"
            >
              {strings.home.findRide}
            </button>
          </div>
          {requestsQ.isLoading ? (
            <p className="text-sm text-slate-500">Loading requests…</p>
          ) : (requestsQ.data || []).length === 0 ? (
            <EmptyState
              icon={Compass}
              message={strings.home.riderEmpty}
              actionLabel={strings.home.findRide}
              onAction={() => navigate('/requests/new')}
            />
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {requestsQ.data.map((req) => (
                <div
                  key={req.id}
                  className="rounded-2xl bg-white p-4 border border-slate-200 flex items-center justify-between gap-3"
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {req.pickup_label} → {req.dropoff_label}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {req.window_start_local.slice(0, 5)} ±{req.window_min}m ·{' '}
                      {formatDaysMask(req.days_mask)}
                    </p>
                  </div>
                  <Link
                    to={`/requests/${req.id}/matches`}
                    className="rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 whitespace-nowrap"
                  >
                    View matches
                  </Link>
                </div>
              ))}
            </div>
          )}
        </section>
      ) : (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900">{strings.home.myCommutes}</h2>
            <div className="flex items-center gap-2">
              <Link
                to="/inbox"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
              >
                <Inbox className="w-3.5 h-3.5" />
                {strings.nav.requestsInbox}
                {pendingCount > 0 && (
                  <span className="rounded-full bg-emerald-700 px-1.5 py-0.5 text-xs font-bold text-white">
                    {pendingCount}
                  </span>
                )}
              </Link>
              <button
                type="button"
                onClick={() => navigate('/commutes/new')}
                className="rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer whitespace-nowrap"
              >
                {strings.home.postCommute}
              </button>
            </div>
          </div>

          {commutesQ.isLoading ? (
            <p className="text-sm text-slate-500">Loading commutes…</p>
          ) : (commutesQ.data || []).length === 0 ? (
            <EmptyState
              icon={Car}
              message={strings.home.driverEmpty}
              actionLabel={strings.home.postCommute}
              onAction={() => navigate('/commutes/new')}
            />
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {commutesQ.data.map((c) => (
                <div key={c.id} className="rounded-2xl bg-white p-4 border border-slate-200">
                  <p className="text-sm font-semibold text-slate-900">
                    {c.origin_label} → {c.dest_label}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    {c.depart_local_time.slice(0, 5)} · {c.seats} seats ·{' '}
                    {formatDaysMask(c.days_mask)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-slate-900">{strings.home.upcomingTitle}</h2>
        {upcomingQ.isLoading ? (
          <p className="text-sm text-slate-500">Loading upcoming rides…</p>
        ) : upcoming.length === 0 ? (
          <EmptyState icon={Calendar} message={strings.rides.empty} />
        ) : (
          <div className="space-y-2">
            {upcoming.map((item) => (
              <Link
                key={item.booking_id}
                to={`/rides/${item.booking_id}`}
                className="block rounded-2xl bg-white p-4 border border-slate-200 hover:border-emerald-300"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-slate-900">
                    {item.ride_date} · {item.origin_label} → {item.dest_label}
                  </p>
                  <StatusChip status={item.status} />
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  With {item.other_user.display_name} ({item.role})
                </p>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
