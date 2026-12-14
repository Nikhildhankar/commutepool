import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Calendar, Clock, Copy, Download, Inbox, Lock, MessageCircle, Navigation, Phone, Share2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { z } from 'zod';
import { apiFetch } from '../api/client.js';
import { BookingDetailSchema, MyRideItemSchema } from '../api/schemas.js';
import MapView from '../components/MapView.jsx';
import { ConfirmDialog, EmptyState, ErrorBanner, StatusChip } from '../components/UiPrimitives.jsx';
import { useOptionalAuth } from '../context/AuthContext.jsx';
import { strings } from '../strings/en.js';
import { formatPaiseINR, formatShortDate } from '../utils/format.js';

function DriverRequestGroupCard({ group, onAction }) {
  const [selectedIds, setSelectedIds] = useState(() => group.items.map((it) => it.booking_id));

  const toggle = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return (
    <div className="card-editorial p-4 sm:p-5 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-base font-extrabold text-[#0f172a]">{group.rider}</h3>
          <p className="text-xs text-[#475569] mt-0.5">
            Wants {group.items.length} {group.items.length === 1 ? 'date' : 'dates'} · {group.route}
          </p>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 text-amber-900 px-2.5 py-0.5 text-xs font-bold shrink-0">
          <Clock className="w-3 h-3" />
          Pending
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {group.items.map((it) => {
          const checked = selectedIds.includes(it.booking_id);
          return (
            <label
              key={it.booking_id}
              className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold cursor-pointer transition-colors ${
                checked
                  ? 'border-[#0f172a]/30 bg-white text-[#0f172a]'
                  : 'border-[#0f172a]/15 bg-[#faf6ef] text-[#475569]'
              }`}
            >
              <input
                type="checkbox"
                checked={checked}
                onChange={() => toggle(it.booking_id)}
                className="w-4 h-4 accent-[#be123c] rounded"
              />
              <span className="tabular-nums">{formatShortDate(it.ride_date)}</span>
            </label>
          );
        })}
      </div>

      <div className="flex gap-2.5 pt-1">
        <button
          type="button"
          disabled={selectedIds.length === 0}
          onClick={() => onAction(group.gid, 'accept', selectedIds)}
          className="flex-1 rounded-xl bg-[#f97316] border border-[#0f172a]/20 py-2.5 text-xs font-bold text-[#0f172a] hover:bg-[#ea580c] disabled:opacity-50 cursor-pointer"
        >
          {selectedIds.length === group.items.length
            ? strings.rides.acceptAll
            : `Accept ${selectedIds.length} dates`}
        </button>
        <button
          type="button"
          onClick={() => onAction(group.gid, 'decline', null)}
          className="flex-1 rounded-xl border border-[#0f172a]/25 bg-white py-2.5 text-xs font-bold text-[#0f172a] hover:bg-[#faf6ef] cursor-pointer"
        >
          {strings.rides.decline}
        </button>
      </div>
    </div>
  );
}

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

  const act = async (gid, action, bookingIds) => {
    setError('');
    try {
      await apiFetch(`/bookings/groups/${gid}/${action}`, {
        method: 'POST',
        body: bookingIds ? { booking_ids: bookingIds } : {},
      });
      await qc.invalidateQueries({ queryKey: ['my-rides'] });
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="space-y-4 max-w-2xl mx-auto">
      <h1 className="text-2xl font-extrabold text-[#0f172a]">{strings.nav.requestsInbox}</h1>
      <ErrorBanner message={error || pendingQ.error?.message} />
      {pendingQ.isLoading ? (
        <p className="text-sm text-[#475569]">Loading requests…</p>
      ) : groups.length === 0 ? (
        <EmptyState icon={Inbox} message={strings.rides.noRequests} />
      ) : (
        <div className="space-y-3">
          {groups.map((g) => (
            <DriverRequestGroupCard key={g.gid} group={g} onAction={act} />
          ))}
        </div>
      )}
    </div>
  );
}

/** S9: My Rides */
export function MyRidesPage() {
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [actionError, setActionError] = useState('');
  const tab = params.get('tab') || 'upcoming';

  const ridesQ = useQuery({
    queryKey: ['my-rides', tab],
    queryFn: () => apiFetch(`/me/rides?tab=${tab}`, { schema: z.array(MyRideItemSchema) }),
  });

  const reqCountQ = useQuery({
    queryKey: ['my-rides', 'requests'],
    queryFn: () => apiFetch('/me/rides?tab=requests', { schema: z.array(MyRideItemSchema) }),
  });

  const requestCount = (reqCountQ.data || []).length;

  const driverGroups = useMemo(() => {
    if (tab !== 'requests') return [];
    const incoming = (ridesQ.data || []).filter((item) => item.role === 'driver');
    return Object.values(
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
  }, [ridesQ.data, tab]);

  const riderRequests = useMemo(() => {
    if (tab !== 'requests') return ridesQ.data || [];
    return (ridesQ.data || []).filter((item) => item.role !== 'driver');
  }, [ridesQ.data, tab]);

  const actGroup = async (gid, action, bookingIds) => {
    setActionError('');
    try {
      await apiFetch(`/bookings/groups/${gid}/${action}`, {
        method: 'POST',
        body: bookingIds ? { booking_ids: bookingIds } : {},
      });
      await qc.invalidateQueries({ queryKey: ['my-rides'] });
    } catch (err) {
      setActionError(err.message);
    }
  };

  return (
    <div className="space-y-5 max-w-2xl mx-auto">
      <h1 className="text-2xl font-extrabold text-[#0f172a]">{strings.nav.myRides}</h1>
      <div className="grid grid-cols-3 rounded-xl border border-[#0f172a]/20 bg-white p-0.5">
        {['upcoming', 'requests', 'past'].map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setParams({ tab: t })}
            className={`py-2 rounded-[10px] text-xs font-bold cursor-pointer transition-colors ${
              tab === t ? 'bg-[#0f172a] text-white' : 'text-[#475569] hover:text-[#0f172a]'
            }`}
          >
            {strings.rides[t]}
            {t === 'requests' && requestCount > 0 ? ` · ${requestCount}` : ''}
          </button>
        ))}
      </div>

      <ErrorBanner message={actionError || ridesQ.error?.message} onRetry={() => ridesQ.refetch()} />

      {ridesQ.isLoading ? (
        <p className="text-sm text-[#475569]">Loading rides…</p>
      ) : (ridesQ.data || []).length === 0 ? (
        <EmptyState icon={Calendar} message={strings.rides.empty} />
      ) : (
        <div className="space-y-3">
          {driverGroups.map((g) => (
            <DriverRequestGroupCard key={g.gid} group={g} onAction={actGroup} />
          ))}
          {riderRequests.map((item) => (
            <Link
              key={item.booking_id}
              to={`/rides/${item.booking_id}`}
              className="block card-editorial p-4 hover:border-[#0f172a]/35 transition-colors"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-bold text-[#0f172a]">
                  {formatShortDate(item.ride_date)} · {item.origin_label} → {item.dest_label}
                </p>
                <StatusChip status={item.status} />
              </div>
              <p className="text-xs text-[#475569] mt-1 tabular-nums">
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
  const auth = useOptionalAuth();
  const user = auth?.user;
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [confirmBlock, setConfirmBlock] = useState(false);
  const [confirmReport, setConfirmReport] = useState(false);
  const [actionError, setActionError] = useState('');
  const [reportedMsg, setReportedMsg] = useState('');
  const [shareToken, setShareToken] = useState('');
  const [gpsActive, setGpsActive] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const watchIdRef = useRef(null);
  const lastSentRef = useRef(0);

  useEffect(() => {
    return () => {
      if (watchIdRef.current != null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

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

  if (detailQ.isLoading) return <p className="text-sm text-[#475569]">Loading…</p>;
  if (detailQ.error) return <ErrorBanner message={detailQ.error.message} />;

  const pickupPt = d.pickup_exact || d.pickup_approx;

  return (
    <div className="max-w-xl mx-auto space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-[#0f172a]">{formatShortDate(d.ride_date)}</h1>
          <p className="text-xl font-extrabold text-[#0f172a] tabular-nums">
            {d.depart_local_time.slice(0, 5)}
          </p>
        </div>
        <StatusChip status={d.status} />
      </div>

      <ErrorBanner message={actionError} />
      {reportedMsg && <p className="text-xs font-semibold text-emerald-800">{reportedMsg}</p>}

      <div className="card-editorial overflow-hidden">
        <MapView
          markers={markers}
          center={[pickupPt.lng, pickupPt.lat]}
          className="h-48 w-full"
        />
      </div>

      {d.details_revealed ? (
        <div className="card-editorial p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#475569]">
              Confirmed contact
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-[#f3efe6] px-2.5 py-0.5 text-[11px] font-semibold text-[#475569]">
              <Clock className="w-3 h-3" />
              Visible until 24h after ride
            </span>
          </div>

          <h2 className="text-xl font-extrabold text-[#0f172a]">{d.other_user_full_name}</h2>

          {d.other_user_phone && (
            <a
              href={`tel:${d.other_user_phone}`}
              className="w-full rounded-xl bg-[#f97316] border border-[#0f172a]/20 py-3 px-4 flex items-center justify-center gap-2 text-sm font-bold text-[#0f172a] hover:bg-[#ea580c]"
            >
              <Phone className="w-4 h-4" />
              <span className="tabular-nums">{d.other_user_phone}</span>
            </a>
          )}

          {d.vehicle_plate && (
            <div className="flex items-center gap-2.5 flex-wrap pt-1">
              <span className="rounded-lg bg-amber-50 border border-[#0f172a]/25 px-2.5 py-1 text-xs font-mono font-bold text-[#0f172a] tracking-wider">
                {d.vehicle_plate}
              </span>
              <span className="text-xs font-medium text-[#475569]">
                {d.vehicle_colour} {d.vehicle_make}
              </span>
            </div>
          )}

          {d.driver_upi_id && d.cost_share_paise > 0 && (
            <a
              href={`upi://pay?pa=${encodeURIComponent(d.driver_upi_id)}&pn=${encodeURIComponent(d.other_user_full_name || 'Driver')}&am=${(d.cost_share_paise / 100).toFixed(2)}&cu=INR&tn=CommutePool`}
              className="w-full rounded-xl bg-[#047857] py-2.5 px-4 flex items-center justify-center gap-2 text-xs font-extrabold text-white hover:bg-[#065f46]"
            >
              Pay {formatPaiseINR(d.cost_share_paise)} via UPI ({d.driver_upi_id})
            </a>
          )}

          {/* Ride-Day Status Pills */}
          {d.status === 'accepted' && (
            <div className="pt-2 border-t border-[#0f172a]/10 space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#475569]">
                Ride status
              </p>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: 'on_the_way', label: 'On my way' },
                  { id: 'at_pickup', label: 'At pickup' },
                  { id: 'completed', label: 'Completed' },
                ].map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={async () => {
                      setActionError('');
                      try {
                        await apiFetch(`/bookings/${bookingId}/status`, {
                          method: 'POST',
                          body: { status: st.id },
                        });
                        qc.invalidateQueries({ queryKey: ['ride-detail', bookingId] });
                      } catch (err) {
                        setActionError(err.message);
                      }
                    }}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-bold cursor-pointer border ${
                      d.trip_status === st.id
                        ? 'bg-[#0f172a] text-white border-[#0f172a]'
                        : 'bg-white text-[#475569] border-[#0f172a]/20 hover:text-[#0f172a]'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Live GPS Sharing for Friends & Family */}
          {d.status === 'accepted' && (
            <div className="pt-2 border-t border-[#0f172a]/10 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#475569]">
                  Live GPS for friends & family
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    setActionError('');
                    if (gpsActive) {
                      if (watchIdRef.current != null && navigator.geolocation) {
                        navigator.geolocation.clearWatch(watchIdRef.current);
                        watchIdRef.current = null;
                      }
                      await apiFetch(`/bookings/${bookingId}/share-live`, { method: 'DELETE' }).catch(() => {});
                      setGpsActive(false);
                      setShareToken('');
                      return;
                    }
                    try {
                      const res = await apiFetch(`/bookings/${bookingId}/share-live`, { method: 'POST' });
                      setShareToken(res.share_token);
                      setGpsActive(true);
                      if (navigator.geolocation) {
                        watchIdRef.current = navigator.geolocation.watchPosition(
                          (pos) => {
                            const now = Date.now();
                            if (now - lastSentRef.current < 10000) return;
                            lastSentRef.current = now;
                            apiFetch(`/bookings/${bookingId}/location`, {
                              method: 'POST',
                              body: { lat: pos.coords.latitude, lng: pos.coords.longitude },
                            }).catch(() => {});
                          },
                          () => {},
                          { enableHighAccuracy: true, maximumAge: 10000 }
                        );
                      }
                    } catch (err) {
                      setActionError(err.message);
                    }
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold cursor-pointer ${
                    gpsActive
                      ? 'bg-rose-50 text-rose-700 border border-rose-200'
                      : 'bg-[#047857] text-white hover:bg-[#065f46]'
                  }`}
                >
                  <Navigation className="w-3.5 h-3.5" />
                  {gpsActive ? 'Stop live GPS' : 'Share live GPS'}
                </button>
              </div>
              {shareToken && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      const url = `${window.location.origin}/track/${shareToken}`;
                      navigator.clipboard?.writeText(url);
                      setCopiedLink(true);
                      setTimeout(() => setCopiedLink(false), 2000);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#0f172a]/20 bg-white px-2.5 py-1.5 font-semibold text-[#0f172a] hover:bg-[#faf6ef] cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    {copiedLink ? 'Copied!' : 'Copy tracking link'}
                  </button>
                  <a
                    href={`https://wa.me/${(user?.trusted_contact_phone || '').replace(/[^0-9]/g, '')}?text=${encodeURIComponent(`Track my CommutePool ride live: ${window.location.origin}/track/${shareToken}`)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 border border-[#047857]/30 px-2.5 py-1.5 font-bold text-[#047857] hover:bg-emerald-100"
                  >
                    Send GPS link on WhatsApp
                  </a>
                </div>
              )}
            </div>
          )}

          {/* Quick WhatsApp coordination & trusted-contact share + .ics export */}
          <div className="flex flex-wrap gap-2 pt-2 border-t border-[#0f172a]/10">
            {d.other_user_phone && (
              <>
                <a
                  href={`https://wa.me/${d.other_user_phone.replace(/[^0-9]/g, '')}?text=${encodeURIComponent("Hi! I'm at the pickup point.")}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#0f172a]/20 bg-[#faf6ef] px-3 py-1.5 text-xs font-bold text-[#0f172a] hover:bg-emerald-50"
                >
                  <MessageCircle className="w-3.5 h-3.5 text-[#047857]" />
                  I&apos;m at pickup
                </a>
                <a
                  href={`https://wa.me/${d.other_user_phone.replace(/[^0-9]/g, '')}?text=${encodeURIComponent('Hi! Running about 5 minutes late.')}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#0f172a]/20 bg-[#faf6ef] px-3 py-1.5 text-xs font-bold text-[#0f172a] hover:bg-emerald-50"
                >
                  <Clock className="w-3.5 h-3.5 text-[#f97316]" />
                  Running 5 min late
                </a>
              </>
            )}
            <a
              href={`https://wa.me/?text=${encodeURIComponent(`CommutePool ride on ${formatShortDate(d.ride_date)} at ${d.depart_local_time.slice(0, 5)} with ${d.other_user_full_name}${d.vehicle_plate ? ` (${d.vehicle_plate})` : ''}.`)}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#0f172a]/20 bg-white px-3 py-1.5 text-xs font-bold text-[#0f172a] hover:bg-[#faf6ef]"
            >
              <Share2 className="w-3.5 h-3.5 text-[#047857]" />
              Share ride
            </a>
            <button
              type="button"
              onClick={() => {
                const dt = `${d.ride_date.replace(/-/g, '')}T${d.depart_local_time.replace(/:/g, '').slice(0, 6)}`;
                const ics = [
                  'BEGIN:VCALENDAR',
                  'VERSION:2.0',
                  'BEGIN:VEVENT',
                  `SUMMARY:CommutePool Ride with ${d.other_user_full_name}`,
                  `DTSTART;TZID=Asia/Kolkata:${dt}`,
                  'DURATION:PT45M',
                  `DESCRIPTION:Vehicle ${d.vehicle_plate || ''} | Est. share ${formatPaiseINR(d.cost_share_paise)}`,
                  'END:VEVENT',
                  'END:VCALENDAR',
                ].join('\r\n');
                const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `commutepool-${d.ride_date}.ics`;
                a.click();
                URL.revokeObjectURL(url);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#0f172a]/20 bg-white px-3 py-1.5 text-xs font-bold text-[#0f172a] hover:bg-[#faf6ef] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Add to calendar
            </button>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl bg-[#f3efe6] border border-[#0f172a]/10 p-4 flex items-start gap-2.5 text-xs text-[#0f172a]">
          <Lock className="w-4 h-4 text-[#047857] shrink-0 mt-0.5" />
          <span>{strings.rides.revealHidden}</span>
        </div>
      )}

      <div className="card-editorial p-4 flex items-center justify-between gap-4">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-wider text-[#475569]">Est. share</p>
          <p className="text-2xl font-extrabold text-[#0f172a] tabular-nums">
            {formatPaiseINR(d.cost_share_paise)}
          </p>
        </div>
        <p className="text-xs text-[#475569] text-right max-w-xs">{d.cost_disclaimer}</p>
      </div>

      <div className="space-y-3 pt-1">
        {(d.status === 'pending' || d.status === 'accepted') && (
          <button
            type="button"
            onClick={() => setConfirmCancel(true)}
            className="w-full rounded-xl border border-[#0f172a]/25 bg-white py-3 text-xs font-bold text-[#0f172a] hover:bg-[#faf6ef] cursor-pointer"
          >
            {strings.rides.cancelThisDate}
          </button>
        )}
        <div className="flex items-center justify-center gap-6 text-xs">
          <button
            type="button"
            onClick={() => setConfirmBlock(true)}
            className="font-semibold text-[#0f172a] underline cursor-pointer"
          >
            Block {d.other_user.display_name}
          </button>
          <button
            type="button"
            onClick={() => setConfirmReport(true)}
            className="font-semibold text-rose-700 underline cursor-pointer"
          >
            Report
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
