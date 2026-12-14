import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, Car, Check, Clock, Compass, Inbox, Lock, Minus, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { z } from 'zod';
import { apiFetch } from '../api/client.js';
import {
  CommuteSchema,
  MatchListSchema,
  MyRideItemSchema,
  NotificationSchema,
  RequestGroupSchema,
  RequestSchema,
} from '../api/schemas.js';
import { ConfirmDialog, EmptyState, ErrorBanner } from '../components/UiPrimitives.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { strings } from '../strings/en.js';
import {
  DAY_LABELS,
  cn,
  formatDaysMask,
  formatPaiseINR,
  formatShortDate,
  istDatePlusDays,
  titleCaseFirstName,
} from '../utils/format.js';

function getGreeting(name) {
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      hour12: false,
      timeZone: 'Asia/Kolkata',
    }).format(new Date())
  );
  const prefix = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  return `${prefix}, ${titleCaseFirstName(name)}`;
}

function getNext7ISTDays() {
  return Array.from({ length: 7 }, (_, idx) => {
    const iso = istDatePlusDays(idx);
    const d = new Date(`${iso}T12:00:00Z`);
    const dow = (d.getUTCDay() + 6) % 7; // 0=Mon..6=Sun
    return {
      iso,
      dateNum: d.getUTCDate(),
      dow,
      label: DAY_LABELS[dow],
      idx,
    };
  });
}

function shortRoute(a, b) {
  const first = (s) => (s || '').split(',')[0].trim();
  return `${first(a)} → ${first(b)}`;
}

/** S4: Interactive 7-day Weekly Board Home (Rider & Driver mode) */
export default function HomePage() {
  const { user, mode } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [selectedReqId, setSelectedReqId] = useState(null);
  const [selectedDayIso, setSelectedDayIso] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null); // { type: 'request'|'commute', id, label }
  const [actionError, setActionError] = useState('');

  const requestsQ = useQuery({
    queryKey: ['requests'],
    queryFn: () => apiFetch('/requests', { schema: z.array(RequestSchema) }),
    enabled: mode === 'rider',
  });
  const commutesQ = useQuery({
    queryKey: ['commutes'],
    queryFn: () => apiFetch('/commutes', { schema: z.array(CommuteSchema) }),
    enabled: mode === 'driver',
  });
  const upcomingQ = useQuery({
    queryKey: ['my-rides', 'upcoming'],
    queryFn: () => apiFetch('/me/rides?tab=upcoming', { schema: z.array(MyRideItemSchema) }),
  });
  const pendingQ = useQuery({
    queryKey: ['my-rides', 'requests'],
    queryFn: () => apiFetch('/me/rides?tab=requests', { schema: z.array(MyRideItemSchema) }),
  });
  const notifsQ = useQuery({
    queryKey: ['notifications'],
    queryFn: () => apiFetch('/notifications', { schema: z.array(NotificationSchema) }),
  });

  const requests = requestsQ.data || [];
  const activeReq =
    requests.find((r) => r.id === selectedReqId) || requests[0] || null;

  const matchesQ = useQuery({
    queryKey: ['home-matches', activeReq?.id],
    queryFn: () =>
      apiFetch(`/requests/${activeReq.id}/matches?sort=best`, { schema: MatchListSchema }),
    enabled: mode === 'rider' && Boolean(activeReq?.id),
  });

  const requestMutation = useMutation({
    mutationFn: ({ commuteId, requestId, rideIds, meetingMode }) =>
      apiFetch('/bookings', {
        method: 'POST',
        schema: RequestGroupSchema,
        body: {
          commute_id: commuteId,
          rider_request_id: requestId,
          ride_ids: rideIds,
          meeting_mode: meetingMode,
        },
      }),
    onSuccess: () => {
      setActionError('');
      qc.invalidateQueries({ queryKey: ['my-rides'] });
      qc.invalidateQueries({ queryKey: ['home-matches'] });
    },
    onError: (err) => setActionError(err.message),
  });

  const cancelMutation = useMutation({
    mutationFn: (bookingId) =>
      apiFetch(`/bookings/${bookingId}/cancel`, { method: 'POST', body: {} }),
    onSuccess: () => {
      setActionError('');
      qc.invalidateQueries({ queryKey: ['my-rides'] });
      qc.invalidateQueries({ queryKey: ['home-matches'] });
    },
    onError: (err) => setActionError(err.message),
  });

  const deleteRouteMutation = useMutation({
    mutationFn: ({ type, id }) =>
      apiFetch(type === 'commute' ? `/commutes/${id}` : `/requests/${id}`, {
        method: 'DELETE',
      }),
    onSuccess: (_, vars) => {
      setConfirmDelete(null);
      setActionError('');
      if (vars.type === 'request') {
        setSelectedReqId(null);
        qc.invalidateQueries({ queryKey: ['requests'] });
        qc.invalidateQueries({ queryKey: ['home-matches'] });
      } else {
        qc.invalidateQueries({ queryKey: ['commutes'] });
        qc.invalidateQueries({ queryKey: ['my-rides'] });
      }
    },
    onError: (err) => {
      setConfirmDelete(null);
      setActionError(err.message);
    },
  });

  const toggleNotifyMut = useMutation({
    mutationFn: ({ id, notify }) =>
      apiFetch(`/requests/${id}`, {
        method: 'PATCH',
        body: { notify_on_match: notify },
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['requests'] }),
    onError: (err) => setActionError(err.message),
  });

  const week = useMemo(() => getNext7ISTDays(), []);
  const upcoming = useMemo(() => upcomingQ.data || [], [upcomingQ.data]);
  const pendingAll = useMemo(() => pendingQ.data || [], [pendingQ.data]);
  const unreadCount = (notifsQ.data || []).filter((n) => !n.read_at).length;

  const todayLabel = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date());

  // Map existing bookings by `${commute_id}|${ride_date}` for quick cell lookup
  const bookingByKey = useMemo(() => {
    const map = {};
    for (const item of [...upcoming, ...pendingAll]) {
      map[`${item.commute_id}|${item.ride_date}`] = item;
    }
    return map;
  }, [upcoming, pendingAll]);

  const matches = matchesQ.data?.matches || [];
  const bestMatch = matches[0] || null;
  const nextAccepted = upcoming.find((r) => r.status === 'accepted') || null;
  const driverPendingCount = pendingAll.filter((r) => r.role === 'driver').length;
  const riderPendingCount = pendingAll.filter((r) => r.role === 'rider').length;

  const activeDayIso =
    selectedDayIso ||
    (activeReq ? week.find((w) => (activeReq.days_mask & (1 << w.dow)) !== 0)?.iso : null) ||
    week[0].iso;

  const bulkOpenDates = useMemo(() => {
    if (!bestMatch || !activeReq) return [];
    const weekSet = new Set(week.map((w) => w.iso));
    return bestMatch.available_dates.filter((d) => {
      if (!weekSet.has(d.ride_date)) return false;
      return !bookingByKey[`${bestMatch.commute_id}|${d.ride_date}`];
    });
  }, [bestMatch, activeReq, week, bookingByKey]);

  const bestFirstOpen = bulkOpenDates[0] || null;
  const bestFirstDay = bestFirstOpen
    ? week.find((w) => w.iso === bestFirstOpen.ride_date)
    : null;

  const activeError =
    actionError ||
    (mode === 'rider' ? requestsQ.error?.message : commutesQ.error?.message) ||
    upcomingQ.error?.message ||
    pendingQ.error?.message;

  const renderMatchCellCard = (match, w) => {
    const dateEntry = match.available_dates.find((d) => d.ride_date === w.iso);
    const existing = bookingByKey[`${match.commute_id}|${w.iso}`];
    const isAcc = existing?.status === 'accepted';
    const isPen = existing?.status === 'pending';
    const busy = requestMutation.isPending || cancelMutation.isPending;

    return (
      <div
        key={`${match.commute_id}-${w.iso}`}
        className={cn(
          'rounded-xl p-2.5 text-xs flex flex-col gap-1.5 transition-colors',
          isAcc
            ? 'bg-[#e1f5ea] border border-[#047857]/30'
            : isPen
              ? 'bg-[#fdf3d4] border border-amber-300'
              : 'bg-[#f6f2ea] border border-transparent'
        )}
      >
        <div className="flex items-center justify-between gap-1 font-extrabold text-[#0f172a]">
          <span className="truncate">{match.driver.display_name}</span>
          <span className="font-mono tabular-nums shrink-0">
            {formatPaiseINR(match.estimated_cost_share_paise)}
          </span>
        </div>
        <p className="text-[11px] text-[#475569] font-mono tabular-nums">
          {match.depart_local_time.slice(0, 5)} · {match.score} pts ·{' '}
          {match.meeting_mode === 'route' ? `walk ${match.walk_m} m` : `detour ${match.detour_min} m`}
        </p>

        {isAcc ? (
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <Link
              to={`/rides/${existing.booking_id}`}
              className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[11px] font-extrabold text-[#047857] hover:underline"
            >
              <Check className="w-3 h-3" />
              Accepted
            </Link>
            <button
              type="button"
              disabled={busy}
              onClick={() => cancelMutation.mutate(existing.booking_id)}
              className="text-[11px] font-semibold text-[#475569] underline cursor-pointer"
            >
              Cancel
            </button>
          </div>
        ) : isPen ? (
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <span className="inline-flex items-center gap-1 rounded-full bg-white/80 px-2 py-0.5 text-[11px] font-extrabold text-[#92400e]">
              <Clock className="w-3 h-3 animate-breathe" />
              Pending
            </span>
            <Link
              to={`/rides/${existing.booking_id}`}
              className="text-[11px] font-semibold text-[#475569] underline"
            >
              Details
            </Link>
          </div>
        ) : dateEntry ? (
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              requestMutation.mutate({
                commuteId: match.commute_id,
                requestId: activeReq.id,
                rideIds: [dateEntry.ride_id],
                meetingMode: match.meeting_mode,
              })
            }
            className="mt-0.5 w-full rounded-lg bg-[#f97316] py-1.5 text-xs font-extrabold text-[#0f172a] hover:brightness-105 disabled:opacity-50 cursor-pointer"
          >
            Request
          </button>
        ) : (
          <span className="text-[11px] text-[#64748b]">Full / not scheduled</span>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="animate-rise">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-3xl sm:text-[34px] font-extrabold tracking-tight text-[#0f172a]">
              {getGreeting(user?.name)}
            </h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs sm:text-sm text-[#64748b]">
              <span>{todayLabel}</span>
              {(mode === 'rider' ? riderPendingCount : driverPendingCount) > 0 && (
                <Link
                  to="/rides?tab=requests"
                  className="inline-flex items-center gap-1 rounded-full bg-[#fdf3d4] text-[#92400e] px-2.5 py-0.5 text-xs font-extrabold"
                >
                  <Clock className="w-3 h-3 animate-breathe" />
                  {mode === 'rider' ? riderPendingCount : driverPendingCount} pending
                </Link>
              )}
              {unreadCount > 0 && (
                <Link
                  to="/notifications"
                  className="inline-flex items-center gap-1 rounded-full bg-[#eceff3] text-[#0f172a] px-2.5 py-0.5 text-xs font-bold"
                >
                  <Bell className="w-3 h-3" />
                  {unreadCount} unread
                </Link>
              )}
            </div>
          </div>

          <span
            className={cn(
              'inline-flex items-center rounded-full px-3 py-1 text-xs font-bold',
              mode === 'driver' ? 'bg-[#0f172a] text-white' : 'bg-[#e1f5ea] text-[#047857]'
            )}
          >
            {mode === 'driver' ? 'Driver mode · Offering seats' : 'Rider mode · Weekly board'}
          </span>
        </div>
      </div>

      {activeError && (
        <div className="space-y-1.5">
          <ErrorBanner message={activeError} />
          {activeError.toLowerCase().includes('phone') && (
            <Link to="/profile" className="inline-block text-xs font-bold text-[#047857] underline">
              Add your phone number in Profile →
            </Link>
          )}
        </div>
      )}

      {mode === 'rider' ? (
        <>
          {/* Dark Emerald-Glow Hero Card */}
          <section className="hero-home text-white rounded-[22px] p-5 sm:p-6 flex flex-wrap items-center justify-between gap-5 animate-rise">
            {nextAccepted ? (
              <>
                <div className="space-y-1 min-w-[220px] flex-1">
                  <p className="text-[11px] font-bold uppercase tracking-widest text-slate-400">
                    Next ride
                  </p>
                  <p className="text-4xl font-extrabold font-mono tabular-nums">
                    {nextAccepted.depart_local_time.slice(0, 5)}
                  </p>
                  <p className="text-sm text-slate-300">
                    {formatShortDate(nextAccepted.ride_date)} · {nextAccepted.other_user.display_name} ·{' '}
                    {shortRoute(nextAccepted.origin_label, nextAccepted.dest_label)} ·{' '}
                    <span className="font-mono">{formatPaiseINR(nextAccepted.cost_share_paise)}</span>
                  </p>
                </div>
                <Link
                  to={`/rides/${nextAccepted.booking_id}`}
                  className="rounded-xl bg-[#f97316] px-5 py-3 text-sm font-extrabold text-[#0f172a] hover:brightness-105 whitespace-nowrap"
                >
                  View ride details
                </Link>
              </>
            ) : bestMatch && bestFirstOpen && bestFirstDay ? (
              <>
                <div className="space-y-1 min-w-[220px] flex-1">
                  <p className="text-[11px] font-bold uppercase tracking-widest text-emerald-300">
                    Best match · Score {bestMatch.score}
                  </p>
                  <p className="text-4xl font-extrabold font-mono tabular-nums">
                    {bestMatch.depart_local_time.slice(0, 5)}
                  </p>
                  <p className="text-sm text-slate-300">
                    {bestFirstDay.label} {bestFirstDay.dateNum} · {bestMatch.driver.display_name} ·{' '}
                    {[bestMatch.driver.vehicle_colour, bestMatch.driver.vehicle_make].filter(Boolean).join(' ')}
                    <br />
                    {bestMatch.reason}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={requestMutation.isPending}
                  onClick={() =>
                    requestMutation.mutate({
                      commuteId: bestMatch.commute_id,
                      requestId: activeReq.id,
                      rideIds: [bestFirstOpen.ride_id],
                      meetingMode: bestMatch.meeting_mode,
                    })
                  }
                  className="rounded-xl bg-[#f97316] px-5 py-3 text-sm font-extrabold text-[#0f172a] hover:brightness-105 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  Request {bestFirstDay.label} {bestFirstDay.dateNum}
                </button>
              </>
            ) : (
              <>
                <div className="space-y-1 min-w-[220px] flex-1">
                  <p className="text-[11px] font-bold uppercase tracking-widest text-slate-400">
                    {activeReq ? 'No ride yet' : 'Get started'}
                  </p>
                  <p className="text-2xl font-extrabold">
                    {activeReq
                      ? 'No driver passes this route yet'
                      : 'Post a route to see matching drivers'}
                  </p>
                  <p className="text-sm text-slate-300">
                    {activeReq
                      ? 'Widen how far you will walk or try another time window.'
                      : 'Set your pickup, drop-off, and schedule in under a minute.'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  {activeReq && (
                    <button
                      type="button"
                      disabled={toggleNotifyMut.isPending}
                      onClick={() =>
                        toggleNotifyMut.mutate({
                          id: activeReq.id,
                          notify: !activeReq.notify_on_match,
                        })
                      }
                      className={`rounded-xl px-4 py-3 text-xs font-extrabold cursor-pointer whitespace-nowrap border ${
                        activeReq.notify_on_match
                          ? 'bg-emerald-950/70 text-emerald-300 border-emerald-500/40'
                          : 'bg-white/10 text-white border-white/25 hover:bg-white/15'
                      }`}
                    >
                      {activeReq.notify_on_match
                        ? '✓ Alert active'
                        : 'Let me know when available'}
                    </button>
                  )}
                  <Link
                    to={activeReq ? `/requests/${activeReq.id}/matches` : '/requests/new'}
                    className="rounded-xl bg-[#f97316] px-5 py-3 text-sm font-extrabold text-[#0f172a] hover:brightness-105 whitespace-nowrap"
                  >
                    {activeReq ? 'Widen walk distance' : strings.home.findRide}
                  </Link>
                </div>
              </>
            )}
          </section>

          {/* Saved Requests Selector + Weekly Board */}
          {requestsQ.isLoading ? (
            <p className="text-sm text-[#64748b]">Loading your weekly board…</p>
          ) : requests.length === 0 ? (
            <EmptyState
              icon={Compass}
              message={strings.home.riderEmpty}
              actionLabel={strings.home.findRide}
              onAction={() => navigate('/requests/new')}
            />
          ) : (
            <section className="space-y-3">
              {/* Request Tabs */}
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {requests.map((r) => {
                  const isSel = r.id === activeReq?.id;
                  const label = shortRoute(r.pickup_label, r.dropoff_label);
                  return (
                    <div
                      key={r.id}
                      className={cn(
                        'flex-none inline-flex items-center rounded-xl border transition-colors whitespace-nowrap',
                        isSel
                          ? 'bg-[#0f172a] border-[#0f172a] text-white'
                          : 'bg-white border-[#0f172a]/15 text-[#0f172a] hover:bg-[#f6f2ea]'
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedReqId(r.id);
                          setSelectedDayIso(null);
                        }}
                        className="inline-flex items-center gap-2 pl-3.5 pr-1.5 py-2 text-xs font-bold cursor-pointer"
                      >
                        <span>{label}</span>
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${label}`}
                        title={`Delete ${label}`}
                        onClick={() =>
                          setConfirmDelete({
                            type: 'request',
                            id: r.id,
                            label,
                          })
                        }
                        className={cn(
                          'mr-2 w-5 h-5 rounded-full inline-flex items-center justify-center transition-colors cursor-pointer',
                          isSel
                            ? 'bg-white/20 text-white hover:bg-rose-500'
                            : 'bg-[#f6f2ea] text-[#64748b] hover:bg-rose-100 hover:text-rose-700'
                        )}
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                    </div>
                  );
                })}
                <Link
                  to="/requests/new"
                  className="flex-none rounded-xl border border-dashed border-[#0f172a]/25 px-3.5 py-2 text-xs font-bold text-[#64748b] hover:text-[#0f172a] whitespace-nowrap"
                >
                  + New
                </Link>
              </div>

              {/* Request Meta + Bulk Request Button */}
              {activeReq && (
                <div className="flex flex-wrap items-center gap-2.5 text-xs text-[#64748b]">
                  <span className="font-semibold text-[#0f172a]">
                    {formatDaysMask(activeReq.days_mask)}
                  </span>
                  <span className="font-mono tabular-nums">
                    {activeReq.window_start_local.slice(0, 5)} ±{activeReq.window_min} min
                  </span>
                  {bestMatch ? (
                    <span className="rounded-full bg-[#e1f5ea] text-[#047857] px-2.5 py-0.5 font-extrabold">
                      best score {bestMatch.score}
                    </span>
                  ) : matchesQ.isLoading ? (
                    <span>Checking matches…</span>
                  ) : (
                    <span className="rounded-full bg-[#eceff3] text-[#64748b] px-2.5 py-0.5 font-bold">
                      no matches yet
                    </span>
                  )}

                  <div className="ml-auto flex items-center gap-3">
                    {bestMatch && (
                      <>
                        <span className="hidden sm:inline">
                          {bestMatch.driver.display_name} ·{' '}
                          <span className="font-mono">
                            {formatPaiseINR(bestMatch.estimated_cost_share_paise)}
                          </span>{' '}
                          each
                        </span>
                        <button
                          type="button"
                          disabled={bulkOpenDates.length === 0 || requestMutation.isPending}
                          onClick={() =>
                            requestMutation.mutate({
                              commuteId: bestMatch.commute_id,
                              requestId: activeReq.id,
                              rideIds: bulkOpenDates.map((d) => d.ride_id),
                              meetingMode: bestMatch.meeting_mode,
                            })
                          }
                          className="rounded-xl bg-[#f97316] px-3.5 py-1.5 text-xs font-extrabold text-[#0f172a] hover:brightness-105 disabled:opacity-45 cursor-pointer"
                        >
                          {bulkOpenDates.length > 0
                            ? `Request ${bulkOpenDates.length} dates`
                            : 'All requested'}
                        </button>
                      </>
                    )}
                    <Link
                      to={`/requests/${activeReq.id}/matches`}
                      className="text-xs font-bold text-[#047857] hover:underline"
                    >
                      All matches →
                    </Link>
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmDelete({
                          type: 'request',
                          id: activeReq.id,
                          label: shortRoute(activeReq.pickup_label, activeReq.dropoff_label),
                        })
                      }
                      aria-label="Delete route"
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-xs font-bold text-rose-700 hover:bg-rose-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete
                    </button>
                  </div>
                </div>
              )}

              {/* Desktop 7-Column Weekly Board */}
              <div className="hidden md:grid md:grid-cols-7 gap-2.5">
                {week.map((w) => {
                  const isScheduled = activeReq && (activeReq.days_mask & (1 << w.dow)) !== 0;
                  const dayMatches = isScheduled
                    ? matches.filter((m) => (m.days_mask & (1 << w.dow)) !== 0)
                    : [];

                  return (
                    <div
                      key={w.iso}
                      className={cn(
                        'rounded-2xl border p-2.5 flex flex-col gap-2 min-h-[165px]',
                        isScheduled
                          ? 'bg-white border-[#0f172a]/15'
                          : 'bg-transparent border-dashed border-[#0f172a]/15'
                      )}
                    >
                      <div className="flex items-baseline justify-between px-0.5">
                        <span className="text-[11px] font-extrabold tracking-wider text-[#64748b] flex items-center gap-1.5">
                          {w.idx === 0 && (
                            <span className="w-2 h-2 rounded-full bg-[#047857] animate-today-ping" />
                          )}
                          {w.idx === 0 ? 'TODAY' : w.label.toUpperCase()}
                        </span>
                        <span className="text-xl font-extrabold text-[#0f172a] tabular-nums">
                          {w.dateNum}
                        </span>
                      </div>

                      {!isScheduled ? (
                        <p className="text-xs text-[#64748b] text-center my-auto px-1">
                          No ride planned
                        </p>
                      ) : dayMatches.length === 0 ? (
                        <p className="text-xs text-[#64748b] text-center my-auto px-1">
                          No driver this day
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {dayMatches.slice(0, 3).map((m) => renderMatchCellCard(m, w))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Mobile Day Strip + Selected Day Cards */}
              <div className="md:hidden space-y-3">
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {week.map((w) => {
                    const isScheduled = activeReq && (activeReq.days_mask & (1 << w.dow)) !== 0;
                    const dayMatches = isScheduled
                      ? matches.filter((m) => (m.days_mask & (1 << w.dow)) !== 0)
                      : [];
                    const hasAcc = dayMatches.some(
                      (m) => bookingByKey[`${m.commute_id}|${w.iso}`]?.status === 'accepted'
                    );
                    const hasPen = dayMatches.some(
                      (m) => bookingByKey[`${m.commute_id}|${w.iso}`]?.status === 'pending'
                    );
                    const statusText = !isScheduled
                      ? '–'
                      : hasAcc
                        ? '✓ Booked'
                        : hasPen
                          ? '⏳ Pending'
                          : dayMatches.length > 0
                            ? 'Open'
                            : 'None';

                    return (
                      <button
                        key={w.iso}
                        type="button"
                        onClick={() => setSelectedDayIso(w.iso)}
                        className={cn(
                          'flex-none min-w-[66px] rounded-2xl border py-2 px-1.5 text-center cursor-pointer',
                          !isScheduled
                            ? 'border-dashed border-[#0f172a]/20 bg-transparent text-[#64748b]'
                            : hasAcc
                              ? 'border-[#047857] bg-[#e1f5ea] text-[#047857]'
                              : hasPen
                                ? 'border-amber-400 bg-[#fdf3d4] text-[#92400e]'
                                : 'border-[#0f172a]/15 bg-white text-[#0f172a]',
                          w.iso === activeDayIso && 'ring-2 ring-[#0f172a]'
                        )}
                      >
                        <p className="text-[10px] font-extrabold">
                          {w.idx === 0 ? 'TODAY' : w.label.toUpperCase()}
                        </p>
                        <p className="text-lg font-extrabold tabular-nums text-[#0f172a]">
                          {w.dateNum}
                        </p>
                        <p className="text-[10px] font-bold">{statusText}</p>
                      </button>
                    );
                  })}
                </div>

                {(() => {
                  const sd = week.find((w) => w.iso === activeDayIso) || week[0];
                  const isScheduled = activeReq && (activeReq.days_mask & (1 << sd.dow)) !== 0;
                  const dayMatches = isScheduled
                    ? matches.filter((m) => (m.days_mask & (1 << sd.dow)) !== 0)
                    : [];

                  if (!isScheduled) {
                    return (
                      <div className="rounded-2xl border border-dashed border-[#0f172a]/20 p-4 text-center text-xs text-[#64748b]">
                        No ride planned for {sd.label} {sd.dateNum}.
                      </div>
                    );
                  }
                  if (dayMatches.length === 0) {
                    return (
                      <div className="rounded-2xl border border-dashed border-[#0f172a]/20 p-4 text-center text-xs text-[#64748b]">
                        No driver this day.
                      </div>
                    );
                  }
                  return (
                    <div className="space-y-2.5 animate-swap">
                      {dayMatches.map((m) => renderMatchCellCard(m, sd))}
                    </div>
                  );
                })()}
              </div>
            </section>
          )}

          {/* Privacy & Cost Disclaimer Footer */}
          <div className="pt-2 space-y-1 text-xs text-[#64748b]">
            <p className="flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-[#047857] shrink-0" />
              <span>{strings.rides.revealHidden}</span>
            </p>
            <p>{strings.costDisclaimer}</p>
          </div>
        </>
      ) : (
        /* Driver Mode Home */
        <section className="space-y-4">
          {!user?.vehicle && (
            <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-bold text-amber-950">Add your vehicle first</p>
                <p className="text-xs text-amber-900 mt-0.5">
                  Drivers need a car or SUV on file before posting a commute.
                </p>
              </div>
              <Link
                to="/profile"
                className="rounded-xl bg-[#0f172a] px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800 whitespace-nowrap"
              >
                Add vehicle
              </Link>
            </div>
          )}

          <div className="hero-home text-white rounded-[22px] p-5 sm:p-6 flex flex-wrap items-center justify-between gap-5">
            <div className="space-y-1">
              <p className="text-[11px] font-bold uppercase tracking-widest text-emerald-300">
                Driver dashboard
              </p>
              <p className="text-2xl font-extrabold">
                {driverPendingCount > 0
                  ? `${driverPendingCount} incoming rider ${driverPendingCount === 1 ? 'request' : 'requests'}`
                  : 'Share your daily drive'}
              </p>
              <p className="text-sm text-slate-300">
                {driverPendingCount > 0
                  ? 'Review requested dates and accept or decline.'
                  : 'Post your recurring route and fill empty seats.'}
              </p>
            </div>
            <div className="flex items-center gap-2.5">
              {driverPendingCount > 0 && (
                <Link
                  to="/rides?tab=requests"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 border border-white/20 px-4 py-2.5 text-xs font-bold text-white hover:bg-white/25"
                >
                  <Inbox className="w-4 h-4" />
                  Review requests
                </Link>
              )}
              <button
                type="button"
                onClick={() => navigate('/commutes/new')}
                className="rounded-xl bg-[#f97316] px-5 py-2.5 text-sm font-extrabold text-[#0f172a] hover:brightness-105 cursor-pointer"
              >
                {strings.home.postCommute}
              </button>
            </div>
          </div>

          {commutesQ.isLoading ? (
            <p className="text-sm text-[#64748b]">Loading commutes…</p>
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
                <div key={c.id} className="card-editorial p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748b]">
                      My commute · {c.category}
                    </p>
                    <p className="text-sm font-extrabold text-[#0f172a] truncate mt-0.5">
                      {c.origin_label} → {c.dest_label}
                    </p>
                    <p className="text-xs text-[#64748b] mt-0.5 font-mono tabular-nums">
                      {c.depart_local_time.slice(0, 5)} · {c.seats} seats · {formatDaysMask(c.days_mask)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Link
                      to="/rides"
                      className="rounded-xl border border-[#0f172a]/20 bg-white px-3.5 py-2 text-xs font-bold text-[#0f172a] hover:bg-[#faf6ef] whitespace-nowrap"
                    >
                      Manage
                    </Link>
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmDelete({
                          type: 'commute',
                          id: c.id,
                          label: shortRoute(c.origin_label, c.dest_label),
                        })
                      }
                      aria-label={`Delete commute ${c.origin_label}`}
                      className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title={confirmDelete?.type === 'commute' ? 'Delete this commute?' : 'Delete this route?'}
        message={`Remove "${confirmDelete?.label || ''}"? This deactivates the route and cancels pending matches for it.`}
        confirmLabel="Delete route"
        danger
        onCancel={() => setConfirmDelete(null)}
        onConfirm={() => confirmDelete && deleteRouteMutation.mutate(confirmDelete)}
      />
    </div>
  );
}
