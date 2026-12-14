import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, BellRing, Compass, Lock } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { apiFetch } from '../api/client.js';
import { MatchListSchema, RequestGroupSchema, RequestSchema } from '../api/schemas.js';
import ConnectedRouteMap from '../components/ConnectedRouteMap.jsx';
import MapView from '../components/MapView.jsx';
import MatchCard from '../components/MatchCard.jsx';
import PlacePicker from '../components/PlacePicker.jsx';
import {
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  RouteCategorySelector,
  SchedulePicker,
  TimeWindowInput,
  weekdayBitForISO,
} from '../components/UiPrimitives.jsx';
import { useOptionalAuth } from '../context/AuthContext.jsx';
import { strings } from '../strings/en.js';
import {
  DAY_LABELS,
  formatDistance,
  formatPaiseINR,
  formatShortDate,
  localTodayISO,
} from '../utils/format.js';
import {
  formatRatePerKm,
  formatVehicleBadge,
  formatVehicleOptionLabel,
  isTwoWheeler,
} from '../utils/vehiclePricing.js';

/** S5: Post Rider Request */
export function PostRequestPage() {
  const navigate = useNavigate();
  const walkId = useId();
  const today = localTodayISO();

  const [pickup, setPickup] = useState({ label: 'Telibandha, Raipur', lat: 21.2408, lng: 81.6626 });
  const [dropoff, setDropoff] = useState({ label: 'Sector 6, Bhilai', lat: 21.1938, lng: 81.3509 });
  const [windowTime, setWindowTime] = useState('08:30');
  const [windowMin, setWindowMin] = useState(15);
  const [daysMask, setDaysMask] = useState(() => weekdayBitForISO(today));
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [maxWalkM, setMaxWalkM] = useState(800);
  const [notifyOnMatch, setNotifyOnMatch] = useState(true);
  const [nonSmokingOnly, setNonSmokingOnly] = useState(true);
  const [category, setCategory] = useState('general');
  const [showMore, setShowMore] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const created = await apiFetch('/requests', {
        method: 'POST',
        schema: RequestSchema,
        body: {
          pickup_lat: pickup.lat,
          pickup_lng: pickup.lng,
          dropoff_lat: dropoff.lat,
          dropoff_lng: dropoff.lng,
          pickup_label: pickup.label,
          dropoff_label: dropoff.label,
          window_start_local: `${windowTime}:00`,
          window_min: windowMin,
          days_mask: daysMask,
          max_walk_m: maxWalkM,
          start_date: startDate,
          end_date: endDate || null,
          notify_on_match: notifyOnMatch,
          non_smoking_only: nonSmokingOnly,
          category,
        },
      });
      navigate(`/requests/${created.id}/matches`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-6 md:grid-cols-2 items-start">
      <div className="card-editorial p-5 sm:p-6 space-y-4 order-2 md:order-1">
        <h1 className="text-2xl font-extrabold text-[#0f172a]">Find a ride</h1>
        <ErrorBanner message={error} />
        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <RouteCategorySelector value={category} onChange={setCategory} />
          </div>
          <PlacePicker label="Pickup" value={pickup} onChange={setPickup} />
          <PlacePicker label="Drop-off" value={dropoff} onChange={setDropoff} />
          <TimeWindowInput
            label="Pickup time"
            time={windowTime}
            windowMin={windowMin}
            onTimeChange={setWindowTime}
            onWindowChange={setWindowMin}
          />
          <SchedulePicker
            startDate={startDate}
            endDate={endDate}
            daysMask={daysMask}
            onStartChange={setStartDate}
            onEndChange={setEndDate}
            onDaysMaskChange={setDaysMask}
          />
          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor={walkId} className="text-[11px] font-bold uppercase tracking-wide text-[#475569]">
                Max walk
              </label>
              <span className="text-xs font-extrabold font-mono text-[#0f172a] tabular-nums">
                {formatDistance(maxWalkM)}
              </span>
            </div>
            <input
              id={walkId}
              type="range"
              min={200}
              max={1500}
              step={100}
              value={maxWalkM}
              onChange={(e) => setMaxWalkM(Number(e.target.value))}
              className="w-full accent-[#047857]"
            />
          </div>

          <button
            type="button"
            onClick={() => setShowMore((v) => !v)}
            className="text-xs font-bold text-[#047857] hover:underline cursor-pointer"
          >
            {showMore ? 'Hide optional settings' : 'Optional settings (alerts, smoking)'}
          </button>

          {showMore && (
            <div className="space-y-3 rounded-xl bg-[#faf6ef] border border-[#0f172a]/10 p-3.5">
              <div className="flex flex-col gap-2 text-xs text-[#0f172a]">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={notifyOnMatch}
                    onChange={(e) => setNotifyOnMatch(e.target.checked)}
                    className="accent-[#047857]"
                  />
                  Notify me when a driver matches
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={nonSmokingOnly}
                    onChange={(e) => setNonSmokingOnly(e.target.checked)}
                    className="accent-[#047857]"
                  />
                  Non-smoking rides only
                </label>
              </div>
            </div>
          )}
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-[#f97316] border border-[#0f172a]/20 py-3.5 text-sm font-bold text-[#0f172a] hover:bg-[#ea580c] disabled:opacity-50 cursor-pointer"
          >
            {busy ? 'Searching…' : 'Show matches'}
          </button>
        </form>
      </div>

      <div className="order-1 md:order-2 md:sticky md:top-20">
        <ConnectedRouteMap
          start={pickup}
          end={dropoff}
          onStartChange={setPickup}
          onEndChange={setDropoff}
          startLabel="Pickup (A)"
          endLabel="Drop-off (B)"
        />
      </div>
    </div>
  );
}

/** S6: Matches list + Map */
export function MatchesPage() {
  const { requestId } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [sort, setSort] = useState('best');
  const [day, setDay] = useState('');
  const [category, setCategory] = useState('all');
  const [vehicleFilter, setVehicleFilter] = useState('all');
  const [selected, setSelected] = useState(null);

  const reqQ = useQuery({
    queryKey: ['request', requestId],
    queryFn: () => apiFetch(`/requests/${requestId}`, { schema: RequestSchema }),
  });

  const toggleNotifyMut = useMutation({
    mutationFn: (nextNotify) =>
      apiFetch(`/requests/${requestId}`, {
        method: 'PATCH',
        body: { notify_on_match: nextNotify },
        schema: RequestSchema,
      }),
    onSuccess: (updated) => {
      qc.setQueryData(['request', requestId], updated);
      qc.invalidateQueries({ queryKey: ['requests'] });
    },
  });

  const widenWalkMut = useMutation({
    mutationFn: (nextWalk) =>
      apiFetch(`/requests/${requestId}`, {
        method: 'PATCH',
        body: { max_walk_m: nextWalk },
        schema: RequestSchema,
      }),
    onSuccess: (updated) => {
      qc.setQueryData(['request', requestId], updated);
      qc.invalidateQueries({ queryKey: ['requests'] });
      qc.invalidateQueries({ queryKey: ['matches', requestId] });
    },
  });

  const matchesQ = useQuery({
    queryKey: ['matches', requestId, sort, day, category],
    queryFn: () => {
      const qs = new URLSearchParams({ sort });
      if (day !== '') qs.set('day', day);
      if (category !== '' && category !== 'all') qs.set('category', category);
      return apiFetch(`/requests/${requestId}/matches?${qs.toString()}`, {
        schema: MatchListSchema,
      });
    },
  });

  const allMatches = useMemo(() => matchesQ.data?.matches || [], [matchesQ.data]);
  const matches = useMemo(() => {
    if (vehicleFilter === 'all') return allMatches;
    if (vehicleFilter === '2w') return allMatches.filter((m) => isTwoWheeler(m.driver.vehicle_type));
    return allMatches.filter((m) => !isTwoWheeler(m.driver.vehicle_type));
  }, [allMatches, vehicleFilter]);
  const activeMatch =
    (selected && matches.find((m) => m.commute_id === selected.commute_id)) || matches[0] || null;
  const markers = useMemo(
    () =>
      activeMatch
        ? [
            { ...activeMatch.meeting_pickup_approx, color: '#047857', label: 'Pickup (approx)' },
            { ...activeMatch.meeting_dropoff_approx, color: '#0f172a', label: 'Drop-off (approx)' },
          ]
        : [],
    [activeMatch]
  );

  const openDetail = (match) => {
    navigate(`/requests/${requestId}/matches/${match.commute_id}`, { state: { match } });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link to="/" className="text-xs font-bold text-[#047857] hover:underline">
            ← Back to Home
          </Link>
          <h1 className="text-2xl font-extrabold text-[#0f172a] mt-0.5">
            {matchesQ.isLoading
              ? strings.matches.title
              : `${matches.length} ${matches.length === 1 ? 'match' : 'matches'}`}
          </h1>
          <p className="text-xs text-[#475569] mt-0.5">
            Sorted by {sort === 'best' ? 'best match' : sort === 'earliest' ? 'earliest' : 'least walking'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-[#0f172a]/20 bg-white p-0.5" role="group" aria-label="Filter by vehicle">
            {[
              { id: 'all', label: 'Any vehicle' },
              { id: '2w', label: '2-Wheeler' },
              { id: '4w', label: 'Car / SUV' },
            ].map((vf) => (
              <button
                key={vf.id}
                type="button"
                aria-pressed={vehicleFilter === vf.id}
                onClick={() => setVehicleFilter(vf.id)}
                className={`px-2.5 py-1.5 rounded-[10px] text-xs font-bold cursor-pointer ${
                  vehicleFilter === vf.id ? 'bg-[#047857] text-white' : 'text-[#475569] hover:text-[#0f172a]'
                }`}
              >
                {vf.label}
              </button>
            ))}
          </div>
          <div className="inline-flex rounded-xl border border-[#0f172a]/20 bg-white p-0.5" role="group" aria-label="Sort matches">
            {[
              { id: 'best', label: strings.matches.sortBest },
              { id: 'earliest', label: strings.matches.sortEarliest },
              { id: 'least_walk', label: strings.matches.sortLeastWalk },
            ].map((s) => (
              <button
                key={s.id}
                type="button"
                aria-pressed={sort === s.id}
                onClick={() => setSort(s.id)}
                className={`px-3 py-1.5 rounded-[10px] text-xs font-bold cursor-pointer ${
                  sort === s.id ? 'bg-[#0f172a] text-white' : 'text-[#475569] hover:text-[#0f172a]'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
          <select
            aria-label="Filter by day"
            value={day}
            onChange={(e) => setDay(e.target.value)}
            className="rounded-xl border border-[#0f172a]/20 bg-white px-3 py-1.5 text-xs font-bold text-[#0f172a]"
          >
            <option value="">{strings.matches.allDays}</option>
            {DAY_LABELS.map((d, idx) => (
              <option key={d} value={String(idx)}>
                {d}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by route type"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="rounded-xl border border-[#0f172a]/20 bg-white px-3 py-1.5 text-xs font-bold text-[#0f172a]"
          >
            <option value="all">All routes</option>
            <option value="college">College</option>
            <option value="office">Office</option>
            <option value="general">General</option>
          </select>
        </div>
      </div>

      {matchesQ.error && (
        <ErrorBanner message={matchesQ.error.message} onRetry={() => matchesQ.refetch()} />
      )}

      {matchesQ.isLoading ? (
        <p className="text-sm text-[#475569]">Searching matches…</p>
      ) : !matchesQ.error && matches.length === 0 ? (
        <div className="card-editorial p-8 text-center space-y-4">
          <div className="w-11 h-11 rounded-2xl bg-[#f3efe6] text-[#047857] grid place-items-center mx-auto">
            <Compass className="w-5 h-5" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h2 className="text-base font-extrabold text-[#0f172a]">No drivers match yet</h2>
            <p className="text-xs text-[#475569]">{strings.matches.empty}</p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            {reqQ.data && (
              <button
                type="button"
                disabled={toggleNotifyMut.isPending}
                onClick={() => toggleNotifyMut.mutate(!reqQ.data.notify_on_match)}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-extrabold cursor-pointer transition ${
                  reqQ.data.notify_on_match
                    ? 'bg-emerald-50 text-[#047857] border border-[#047857]/30'
                    : 'bg-[#047857] text-white hover:bg-[#065f46]'
                }`}
              >
                {reqQ.data.notify_on_match ? (
                  <>
                    <BellRing className="w-4 h-4" />
                    We&apos;ll notify you when available (On)
                  </>
                ) : (
                  <>
                    <Bell className="w-4 h-4" />
                    Let me know when available
                  </>
                )}
              </button>
            )}
            {reqQ.data && reqQ.data.max_walk_m < 3000 && (
              <button
                type="button"
                disabled={widenWalkMut.isPending}
                onClick={() => widenWalkMut.mutate(Math.min(3000, reqQ.data.max_walk_m + 500))}
                className="rounded-xl border border-[#0f172a]/20 bg-white px-4 py-2.5 text-xs font-bold text-[#0f172a] hover:bg-[#faf6ef] cursor-pointer"
              >
                Widen walk to {Math.min(3000, reqQ.data.max_walk_m + 500)} m
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-[1.05fr_0.95fr] items-start">
          <div className="space-y-3 order-2 md:order-1">
            {matches.map((m) => (
              <div key={m.commute_id} onMouseEnter={() => setSelected(m)}>
                <MatchCard match={m} onDetails={openDetail} onRequest={openDetail} />
              </div>
            ))}
          </div>
          <div className="order-1 md:order-2 md:sticky md:top-20 space-y-2">
            <div className="card-editorial overflow-hidden">
              <MapView routeCoords={activeMatch?.trimmed_route || []} markers={markers} />
              <div className="px-4 py-2.5 bg-[#f3efe6] border-t border-[#0f172a]/10 flex items-center gap-2 text-[11px] text-[#475569]">
                <Lock className="w-3.5 h-3.5 text-[#047857] shrink-0" />
                <span>
                  Shaded circles are approximate areas. Route ends are hidden until a request is accepted.
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** S7: Match Detail & Request */
export function MatchDetailPage() {
  const { requestId, commuteId } = useParams();
  const { state } = useLocation();
  const navigate = useNavigate();
  const auth = useOptionalAuth();

  const matchesQ = useQuery({
    queryKey: ['matches', requestId, 'best', ''],
    queryFn: () => apiFetch(`/requests/${requestId}/matches`, { schema: MatchListSchema }),
    enabled: !state?.match,
  });

  const match =
    state?.match || matchesQ.data?.matches.find((m) => String(m.commute_id) === String(commuteId));

  const [selectedMode, setSelectedMode] = useState(() => match?.meeting_mode || 'route');
  const [selectedRides, setSelectedRides] = useState(() =>
    match ? match.available_dates.slice(0, 5).map((d) => d.ride_id) : []
  );
  const initializedRef = useRef(Boolean(match));
  const [message, setMessage] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Sync default dates & mode once when match loads via direct URL / refresh
  useEffect(() => {
    if (match && !initializedRef.current) {
      initializedRef.current = true;
      setSelectedMode(match.meeting_mode);
      setSelectedRides(match.available_dates.slice(0, 5).map((d) => d.ride_id));
    }
  }, [match]);

  if (matchesQ.isError) {
    return <ErrorBanner message={matchesQ.error.message} onRetry={() => matchesQ.refetch()} />;
  }
  if (!match && matchesQ.isLoading) {
    return <p className="text-sm text-slate-600">Loading match details…</p>;
  }
  if (!match) {
    return <EmptyState icon={Compass} message="This match is no longer available." />;
  }

  const toggleRide = (rid) => {
    setSelectedRides((prev) =>
      prev.includes(rid) ? prev.filter((id) => id !== rid) : [...prev, rid]
    );
  };

  const activeOption =
    (match.options || []).find((o) => o.mode === selectedMode) || {
      mode: match.meeting_mode,
      detour_min: match.detour_min,
      walk_m: match.walk_m,
      time_diff_min: match.time_diff_min,
      score: match.score,
    };

  const detailMarkers = [
    { ...match.meeting_pickup_approx, color: '#047857', label: 'Pickup area' },
    { ...match.meeting_dropoff_approx, color: '#0f172a', label: 'Drop-off area' },
  ];

  const submitRequest = async () => {
    setConfirmOpen(false);
    setError('');
    setBusy(true);
    try {
      await apiFetch('/bookings', {
        method: 'POST',
        schema: RequestGroupSchema,
        body: {
          commute_id: match.commute_id,
          rider_request_id: Number(requestId),
          ride_ids: selectedRides,
          meeting_mode: activeOption.mode,
          message: message || null,
        },
      });
      navigate('/rides?tab=requests');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const firstName = (match.driver.display_name || 'driver').split(' ')[0];
  const vehicle = [match.driver.vehicle_colour, match.driver.vehicle_make].filter(Boolean).join(' ');
  const missingPhone = Boolean(auth?.user && !auth.user.phone);

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      <div className="card-editorial overflow-hidden">
        <MapView
          routeCoords={match.trimmed_route}
          markers={detailMarkers}
          className="h-48 w-full"
        />
        <div className="p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-full border-2 border-[#047857] bg-emerald-50/60 flex flex-col items-center justify-center shrink-0">
                <span className="text-sm font-extrabold text-[#0f172a] leading-none tabular-nums">
                  {activeOption.score}
                </span>
                <span className="text-[9px] font-bold tracking-wider text-[#047857] mt-0.5">
                  MATCH
                </span>
              </div>
              <div>
                <h1 className="text-xl font-extrabold text-[#0f172a]">{match.driver.display_name}</h1>
                <p className="text-xs text-[#475569]">
                  {[vehicle, match.driver.smoking_ok === false ? 'no smoking' : null]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                {(match.vehicle_options || []).length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-1.5">
                    {match.vehicle_options.map((opt) => (
                      <span
                        key={opt}
                        className="rounded-full bg-[#faf6ef] border border-[#0f172a]/15 px-2 py-0.5 text-[10px] font-semibold text-[#0f172a]"
                      >
                        {formatVehicleOptionLabel(opt)}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <div className="text-right">
              <p className="text-xl font-extrabold text-[#0f172a] tabular-nums">
                {formatPaiseINR(match.estimated_cost_share_paise)}
              </p>
              <p className="text-[11px] text-[#475569] font-mono tabular-nums">
                {formatRatePerKm(match.rate_paise_per_km)} ·{' '}
                {formatVehicleBadge(match.driver.vehicle_type, match.driver.engine_cc)}
              </p>
            </div>
          </div>

          {(match.options || []).length > 1 && (
            <div className="space-y-1.5">
              <span className="block text-[11px] font-bold uppercase tracking-wide text-[#475569]">
                Where you meet
              </span>
              <div className="grid grid-cols-2 rounded-xl border border-[#0f172a]/15 bg-[#faf6ef] p-0.5">
                {match.options.map((opt) => (
                  <button
                    key={opt.mode}
                    type="button"
                    aria-pressed={activeOption.mode === opt.mode}
                    onClick={() => setSelectedMode(opt.mode)}
                    className={`py-2 rounded-[10px] text-xs font-bold cursor-pointer transition-colors ${
                      activeOption.mode === opt.mode
                        ? 'bg-[#0f172a] text-white'
                        : 'text-[#475569] hover:text-[#0f172a]'
                    }`}
                  >
                    {opt.mode === 'route' ? 'Meet on route' : 'Door pickup'}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* 3-column metrics */}
          <div className="grid grid-cols-3 rounded-xl border border-[#0f172a]/15 divide-x divide-[#0f172a]/15 text-center py-2.5 bg-[#faf6ef]/50">
            <div>
              <p className="text-base font-extrabold text-[#0f172a] tabular-nums">
                {activeOption.detour_min} <span className="text-xs font-semibold">min</span>
              </p>
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#475569]">Detour</p>
            </div>
            <div>
              <p className="text-base font-extrabold text-[#0f172a] tabular-nums">
                {activeOption.walk_m} <span className="text-xs font-semibold">m</span>
              </p>
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#475569]">Walk</p>
            </div>
            <div>
              <p className="text-base font-extrabold text-[#0f172a] tabular-nums">
                {activeOption.time_diff_min} <span className="text-xs font-semibold">min</span>
              </p>
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#475569]">Off your time</p>
            </div>
          </div>

          {missingPhone && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs text-amber-950">
              <span>Add your phone number in Profile before requesting rides.</span>
              <Link to="/profile" className="font-bold text-[#047857] underline whitespace-nowrap">
                Add phone →
              </Link>
            </div>
          )}

          {/* Lock privacy banner */}
          <div className="rounded-xl bg-[#f3efe6] px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-[#0f172a]">
            <Lock className="w-4 h-4 text-[#047857] shrink-0 mt-0.5" />
            <span>{strings.rides.revealHidden}</span>
          </div>
        </div>
      </div>

      <div className="card-editorial p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-extrabold text-[#0f172a]">Pick dates</h2>
          <div className="flex items-center gap-3">
            <span className="text-xs font-semibold text-[#475569] tabular-nums">
              {selectedRides.length} selected
            </span>
            <button
              type="button"
              onClick={() => setSelectedRides(match.available_dates.map((d) => d.ride_id))}
              className="text-xs font-bold text-[#047857] hover:underline cursor-pointer"
            >
              Select all
            </button>
          </div>
        </div>

        <ErrorBanner message={error} />

        <div className="divide-y divide-[#0f172a]/10 border-y border-[#0f172a]/10">
          {match.available_dates.map((d) => {
            const checked = selectedRides.includes(d.ride_id);
            return (
              <label
                key={d.ride_id}
                className="flex items-center justify-between py-2.5 text-sm cursor-pointer"
              >
                <span className="flex items-center gap-3 font-semibold text-[#0f172a]">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleRide(d.ride_id)}
                    className="w-4 h-4 accent-[#047857] rounded"
                  />
                  <span>
                    {formatShortDate(d.ride_date)}
                    <span className="sr-only"> ({d.ride_date})</span>
                  </span>
                </span>
                <span className="text-xs text-[#475569] tabular-nums">
                  {d.seats_left} seat{d.seats_left === 1 ? '' : 's'}
                </span>
              </label>
            );
          })}
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wide text-[#475569]">
              Message to {firstName}
            </span>
            <span className="text-[11px] text-[#475569] tabular-nums">{message.length}/200</span>
          </div>
          <textarea
            aria-label="Message to driver"
            maxLength={200}
            rows={2}
            placeholder="Optional note (e.g. I will wait near the main gate)…"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            className="w-full rounded-xl border border-[#0f172a]/20 p-3 text-sm bg-white"
          />
        </div>

        <p className="text-xs text-[#475569] flex items-center gap-1.5">
          <span>⚑</span>
          <span>{strings.costDisclaimer}</span>
        </p>

        <button
          type="button"
          disabled={busy || selectedRides.length === 0}
          onClick={() => setConfirmOpen(true)}
          className="w-full rounded-xl bg-[#f97316] border border-[#0f172a]/20 py-3.5 text-sm font-bold text-[#0f172a] hover:bg-[#ea580c] disabled:opacity-50 cursor-pointer"
        >
          Request {selectedRides.length} {selectedRides.length === 1 ? 'date' : 'dates'}
        </button>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title="Send ride request?"
        message={`Request ${selectedRides.length} date(s) with ${match.driver.display_name}.`}
        confirmLabel={strings.matches.sendRequest}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={submitRequest}
      />
    </div>
  );
}
