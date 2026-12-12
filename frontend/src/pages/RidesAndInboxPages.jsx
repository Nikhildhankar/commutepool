import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Calendar, Inbox, Phone } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { z } from 'zod';
import { apiFetch } from '../api/client.js';
import { BookingDetailSchema, MyRideItemSchema } from '../api/schemas.js';
import MapView from '../components/MapView.jsx';
import { ConfirmDialog, EmptyState, ErrorBanner, StatusChip } from '../components/UiPrimitives.jsx';
import { strings } from '../strings/en.js';
import { formatPaiseINR } from '../utils/format.js';

/** S8: Driver Requests Inbox */
export function InboxPage() {
  const qc = useQueryClient();
  const [error, setError] = useState('');
  const pendingQ = useQuery({
    queryKey: ['my-rides', 'requests'],
    queryFn: () => apiFetch('/me/rides?tab=requests', { schema: z.array(MyRideItemSchema) }),
  });

  const incoming = (pendingQ.data || []).filter((item) => item.role === 'driver');
  const groups = Object.values(
    incoming.reduce((acc, item) => {
      if (!acc[item.request_group_id]) {
        acc[item.request_group_id] = {
          gid: item.request_group_id,
          rider: item.other_user.display_name,
          route: `${item.origin_label} → ${item.dest_label}`,
          items: [],
        };
      }
      acc[item.request_group_id].items.push(item);
      return acc;
    }, {})
  );

  const act = async (gid, action) => {
    setError('');
    try {
      await apiFetch(`/bookings/groups/${gid}/${action}`, { method: 'POST', body: {} });
      await qc.invalidateQueries({ queryKey: ['my-rides'] });
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="space-y-4">
      <h1 className="text-lg font-bold text-slate-900">{strings.nav.requestsInbox}</h1>
      <ErrorBanner message={error || pendingQ.error?.message} />
      {pendingQ.isLoading ? (
        <p className="text-sm text-slate-500">Loading requests…</p>
      ) : groups.length === 0 ? (
        <EmptyState icon={Inbox} message={strings.rides.noRequests} />
      ) : (
        <div className="space-y-3">
          {groups.map((g) => (
            <div key={g.gid} className="rounded-2xl bg-white p-4 border border-slate-200 space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-slate-900">{g.rider}</p>
                <span className="text-xs text-slate-500">{g.route}</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {g.items.map((it) => (
                  <span
                    key={it.booking_id}
                    className="rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-700"
                  >
                    {it.ride_date}
                  </span>
                ))}
              </div>
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => act(g.gid, 'decline')}
                  className="flex-1 rounded-lg border border-slate-300 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 cursor-pointer"
                >
                  {strings.rides.decline}
                </button>
                <button
                  type="button"
                  onClick={() => act(g.gid, 'accept')}
                  className="flex-1 rounded-lg bg-emerald-700 py-2 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer"
                >
                  {strings.rides.acceptAll}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** S9: My Rides */
export function MyRidesPage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'upcoming';

  const ridesQ = useQuery({
    queryKey: ['my-rides', tab],
    queryFn: () => apiFetch(`/me/rides?tab=${tab}`, { schema: z.array(MyRideItemSchema) }),
  });

  return (
    <div className="space-y-4">
      <h1 className="text-lg font-bold text-slate-900">{strings.nav.myRides}</h1>
      <div className="inline-flex rounded-xl bg-slate-200/70 p-1 gap-1">
        {(['upcoming', 'requests', 'past']).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setParams({ tab: t })}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
              tab === t ? 'bg-white text-emerald-800 shadow-xs' : 'text-slate-600'
            }`}
          >
            {strings.rides[t]}
          </button>
        ))}
      </div>

      {ridesQ.error && <ErrorBanner message={ridesQ.error.message} onRetry={() => ridesQ.refetch()} />}

      {ridesQ.isLoading ? (
        <p className="text-sm text-slate-500">Loading rides…</p>
      ) : (ridesQ.data || []).length === 0 ? (
        <EmptyState icon={Calendar} message={strings.rides.empty} />
      ) : (
        <div className="space-y-2.5">
          {ridesQ.data.map((item) => (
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
                {item.other_user.display_name} · {item.role} · {formatPaiseINR(item.cost_share_paise)}
              </p>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

/** S10: Ride Details (Accepted Bookings, Contact Reveal, Cancel, Block & Report) */
export function RideDetailPage() {
  const { bookingId } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [confirmBlock, setConfirmBlock] = useState(false);
  const [confirmReport, setConfirmReport] = useState(false);
  const [actionError, setActionError] = useState('');
  const [reportedMsg, setReportedMsg] = useState('');

  const detailQ = useQuery({
    queryKey: ['booking-detail', bookingId],
    queryFn: () => apiFetch(`/bookings/${bookingId}`, { schema: BookingDetailSchema }),
  });

  const cancelMut = useMutation({
    mutationFn: () => apiFetch(`/bookings/${bookingId}/cancel`, { method: 'POST', body: {} }),
    onSuccess: () => {
      setConfirmCancel(false);
      qc.invalidateQueries({ queryKey: ['my-rides'] });
      navigate('/rides');
    },
    onError: (err) => {
      setConfirmCancel(false);
      setActionError(err.message);
    },
  });

  const blockMut = useMutation({
    mutationFn: () =>
      apiFetch('/blocks', { method: 'POST', body: { blocked_id: detailQ.data.other_user.id } }),
    onSuccess: () => {
      setConfirmBlock(false);
      qc.invalidateQueries({ queryKey: ['my-rides'] });
      navigate('/rides');
    },
    onError: (err) => {
      setConfirmBlock(false);
      setActionError(err.message);
    },
  });

  const reportMut = useMutation({
    mutationFn: () =>
      apiFetch('/reports', {
        method: 'POST',
        body: {
          reported_id: detailQ.data.other_user.id,
          booking_id: detailQ.data.id,
          reason: 'Safety or no-show concern',
        },
      }),
    onSuccess: () => {
      setConfirmReport(false);
      setReportedMsg('Report submitted. Thank you for helping keep the community safe.');
    },
    onError: (err) => {
      setConfirmReport(false);
      setActionError(err.message);
    },
  });

  const d = detailQ.data;
  const markers = useMemo(() => {
    if (!d) return [];
    const pickupPt = d.pickup_exact || d.pickup_approx;
    const dropoffPt = d.dropoff_exact || d.dropoff_approx;
    return [
      { ...pickupPt, color: '#047857', label: 'Pickup' },
      { ...dropoffPt, color: '#0f172a', label: 'Drop-off' },
    ];
  }, [d]);

  if (detailQ.isLoading) return <p className="text-sm text-slate-500">Loading…</p>;
  if (detailQ.error) return <ErrorBanner message={detailQ.error.message} />;

  const pickupPt = d.pickup_exact || d.pickup_approx;

  return (
    <div className="max-w-xl mx-auto space-y-4">
      <div className="rounded-2xl bg-white p-5 border border-slate-200 space-y-3">
        <div className="flex items-center justify-between">
          <h1 className="text-base font-bold text-slate-900">
            {d.ride_date} · {d.depart_local_time.slice(0, 5)}
          </h1>
          <StatusChip status={d.status} />
        </div>

        <ErrorBanner message={actionError} />
        {reportedMsg && <p className="text-xs font-medium text-emerald-800">{reportedMsg}</p>}

        <MapView
          markers={markers}
          center={[pickupPt.lng, pickupPt.lat]}
          className="h-48 w-full rounded-xl overflow-hidden border border-slate-200"
        />

        {d.details_revealed ? (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 space-y-1 text-sm">
            <p className="font-semibold text-emerald-950">{d.other_user_full_name}</p>
            {d.other_user_phone && (
              <a
                href={`tel:${d.other_user_phone}`}
                className="inline-flex items-center gap-1.5 text-emerald-800 font-medium underline"
              >
                <Phone className="w-3.5 h-3.5" />
                {d.other_user_phone}
              </a>
            )}
            {d.vehicle_plate && (
              <p className="text-xs text-emerald-900">
                {d.vehicle_colour} {d.vehicle_make} · {d.vehicle_plate}
              </p>
            )}
          </div>
        ) : (
          <p className="text-xs text-slate-500">{strings.rides.revealHidden}</p>
        )}

        <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-700">
          <p className="font-semibold text-slate-900">
            Suggested share: {formatPaiseINR(d.cost_share_paise)}
          </p>
          <p className="mt-0.5 text-slate-500">{d.cost_disclaimer}</p>
        </div>

        <div className="flex flex-wrap gap-2 pt-2">
          {(d.status === 'pending' || d.status === 'accepted') && (
            <button
              type="button"
              onClick={() => setConfirmCancel(true)}
              className="flex-1 rounded-lg border border-rose-300 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 cursor-pointer"
            >
              {strings.rides.cancelThisDate}
            </button>
          )}
          <button
            type="button"
            onClick={() => setConfirmReport(true)}
            className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Report
          </button>
          <button
            type="button"
            onClick={() => setConfirmBlock(true)}
            className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Block
          </button>
        </div>
      </div>

      <ConfirmDialog
        open={confirmCancel}
        title="Cancel this ride?"
        message="This releases your seat immediately and notifies the other person."
        confirmLabel="Cancel ride"
        danger
        onCancel={() => setConfirmCancel(false)}
        onConfirm={() => cancelMut.mutate()}
      />
      <ConfirmDialog
        open={confirmBlock}
        title="Block this user?"
        message="You will no longer see each other, and future shared bookings will be cancelled."
        confirmLabel="Block user"
        danger
        onCancel={() => setConfirmBlock(false)}
        onConfirm={() => blockMut.mutate()}
      />
      <ConfirmDialog
        open={confirmReport}
        title="Report this user?"
        message="Submit a safety report to community moderators for review."
        confirmLabel="Submit report"
        danger
        onCancel={() => setConfirmReport(false)}
        onConfirm={() => reportMut.mutate()}
      />
    </div>
  );
}
