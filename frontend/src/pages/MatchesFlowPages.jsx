import { useQuery } from '@tanstack/react-query';
import { Compass } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import { apiFetch } from '../api/client.js';
import { MatchListSchema, RequestGroupSchema, RequestSchema } from '../api/schemas.js';
import ConnectedRouteMap from '../components/ConnectedRouteMap.jsx';
import MapView from '../components/MapView.jsx';
import MatchCard from '../components/MatchCard.jsx';
import PlacePicker from '../components/PlacePicker.jsx';
import {
  ConfirmDialog,
  DateRangeInput,
  DayChips,
  EmptyState,
  ErrorBanner,
  RouteCategorySelector,
  TimeWindowInput,
} from '../components/UiPrimitives.jsx';
import { strings } from '../strings/en.js';
import { DAY_LABELS, formatDistance, formatPaiseINR, localTodayISO } from '../utils/format.js';

/** S5: Post Rider Request */
export function PostRequestPage() {
  const navigate = useNavigate();
  const walkId = useId();
  const today = localTodayISO();

  const [pickup, setPickup] = useState({ label: 'Telibandha, Raipur', lat: 21.2408, lng: 81.6626 });
  const [dropoff, setDropoff] = useState({ label: 'Sector 6, Bhilai', lat: 21.1938, lng: 81.3509 });
  const [windowTime, setWindowTime] = useState('08:30');
  const [windowMin, setWindowMin] = useState(15);
  const [daysMask, setDaysMask] = useState(31);
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState('');
  const [maxWalkM, setMaxWalkM] = useState(800);
  const [notifyOnMatch, setNotifyOnMatch] = useState(true);
  const [nonSmokingOnly, setNonSmokingOnly] = useState(true);
  const [category, setCategory] = useState('general');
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
    <div className="grid gap-5 md:grid-cols-2 items-start">
      <div className="rounded-2xl bg-white p-5 border border-slate-200 space-y-4 order-2 md:order-1">
        <h1 className="text-lg font-bold text-slate-900">Find a ride</h1>
        <ErrorBanner message={error} />
        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <span className="block text-xs font-medium text-slate-700 mb-1.5">Route type</span>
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
          <div>
            <span className="block text-xs font-medium text-slate-700 mb-1.5">Days</span>
            <DayChips mask={daysMask} onChange={setDaysMask} />
          </div>
          <DateRangeInput
            startDate={startDate}
            endDate={endDate}
            onStartChange={setStartDate}
            onEndChange={setEndDate}
          />
          <div>
            <label htmlFor={walkId} className="block text-xs font-medium text-slate-700 mb-1">
              Walking limit: {formatDistance(maxWalkM)}
            </label>
            <input
              id={walkId}
              type="range"
              min={200}
              max={1500}
              step={100}
              value={maxWalkM}
              onChange={(e) => setMaxWalkM(Number(e.target.value))}
              className="w-full accent-emerald-700"
            />
          </div>
          <div className="flex flex-col gap-2 text-xs text-slate-700">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={notifyOnMatch}
                onChange={(e) => setNotifyOnMatch(e.target.checked)}
                className="accent-emerald-700"
              />
              Notify me when a driver matches
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={nonSmokingOnly}
                onChange={(e) => setNonSmokingOnly(e.target.checked)}
                className="accent-emerald-700"
              />
              Non-smoking rides only
            </label>
          </div>
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-lg bg-emerald-700 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
          >
            {busy ? 'Searching…' : 'Save and find matches'}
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
  const [sort, setSort] = useState('best');
  const [day, setDay] = useState('');
  const [category, setCategory] = useState('');
  const [selected, setSelected] = useState(null);

  const matchesQ = useQuery({
    queryKey: ['matches', requestId, sort, day, category],
    queryFn: () => {
      const qs = new URLSearchParams({ sort });
      if (day !== '') qs.set('day', day);
      if (category !== '') qs.set('category', category);
      return apiFetch(`/requests/${requestId}/matches?${qs.toString()}`, {
        schema: MatchListSchema,
      });
    },
  });

  const matches = useMemo(() => matchesQ.data?.matches || [], [matchesQ.data]);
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
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-lg font-bold text-slate-900">{strings.matches.title}</h1>
        <div className="flex items-center gap-2">
          <select
            aria-label="Sort matches"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
          >
            <option value="best">{strings.matches.sortBest}</option>
            <option value="earliest">{strings.matches.sortEarliest}</option>
            <option value="least_walk">{strings.matches.sortLeastWalk}</option>
          </select>
          <select
            aria-label="Filter by route type"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
          >
            <option value="all">All routes</option>
            <option value="college">College</option>
            <option value="office">Office</option>
            <option value="general">General</option>
          </select>
          <select
            aria-label="Filter by day"
            value={day}
            onChange={(e) => setDay(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
          >
            <option value="">{strings.matches.allDays}</option>
            {DAY_LABELS.map((d, idx) => (
              <option key={d} value={String(idx)}>
                {d}
              </option>
            ))}
          </select>
        </div>
      </div>

      {matchesQ.error && (
        <ErrorBanner message={matchesQ.error.message} onRetry={() => matchesQ.refetch()} />
      )}

      {matchesQ.isLoading ? (
        <p className="text-sm text-slate-500">Searching matches…</p>
      ) : !matchesQ.error && matches.length === 0 ? (
        <EmptyState icon={Compass} message={strings.matches.empty} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 items-start">
          <div className="space-y-3 order-2 md:order-1">
            {matches.map((m) => (
              <div key={m.commute_id} onMouseEnter={() => setSelected(m)}>
                <MatchCard match={m} onDetails={openDetail} onRequest={openDetail} />
              </div>
            ))}
          </div>
          <div className="order-1 md:order-2 md:sticky md:top-20">
            <MapView routeCoords={activeMatch?.trimmed_route || []} markers={markers} />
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

  const matchesQ = useQuery({
    queryKey: ['matches', requestId, 'best', ''],
    queryFn: () => apiFetch(`/requests/${requestId}/matches`, { schema: MatchListSchema }),
    enabled: !state?.match,
  });

  const match =
    state?.match || matchesQ.data?.matches.find((m) => String(m.commute_id) === String(commuteId));

  const [selectedRides, setSelectedRides] = useState(() =>
    match ? match.available_dates.slice(0, 5).map((d) => d.ride_id) : []
  );
  const initializedRef = useRef(Boolean(match));
  const [message, setMessage] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Sync default dates once when match loads via direct URL / refresh
  useEffect(() => {
    if (match && !initializedRef.current) {
      initializedRef.current = true;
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
          meeting_mode: match.meeting_mode,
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

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      <div className="rounded-2xl bg-white p-5 border border-slate-200 space-y-3">
        <div className="flex items-center justify-between">
          <h1 className="text-lg font-bold text-slate-900">{match.driver.display_name}</h1>
          <span className="rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white">
            Score {match.score}
          </span>
        </div>
        <p className="text-sm font-medium text-emerald-800">{match.reason}</p>
        <p className="text-xs text-slate-600">
          Suggested share: <strong>{formatPaiseINR(match.estimated_cost_share_paise)}</strong> ·{' '}
          {strings.costDisclaimer}
        </p>
        <MapView
          routeCoords={match.trimmed_route}
          className="h-52 w-full rounded-xl overflow-hidden border border-slate-200"
        />
      </div>

      <div className="rounded-2xl bg-white p-5 border border-slate-200 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Choose dates</h2>
          <button
            type="button"
            onClick={() => setSelectedRides(match.available_dates.map((d) => d.ride_id))}
            className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
          >
            Select all
          </button>
        </div>

        <ErrorBanner message={error} />

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {match.available_dates.map((d) => {
            const checked = selectedRides.includes(d.ride_id);
            return (
              <label
                key={d.ride_id}
                className="flex items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-2 text-xs cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleRide(d.ride_id)}
                  className="accent-emerald-700"
                />
                <span>
                  {d.ride_date} ({d.seats_left} left)
                </span>
              </label>
            );
          })}
        </div>

        <textarea
          aria-label="Message to driver"
          maxLength={200}
          rows={2}
          placeholder="Optional note to driver (max 200 chars)…"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          className="w-full rounded-lg border border-slate-300 p-2.5 text-sm"
        />

        <button
          type="button"
          disabled={busy || selectedRides.length === 0}
          onClick={() => setConfirmOpen(true)}
          className="w-full rounded-lg bg-emerald-700 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
        >
          {strings.matches.sendRequest} ({selectedRides.length})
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
