import { useId, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { apiFetch } from '../api/client.js';
import { CommuteSchema } from '../api/schemas.js';
import PlacePicker from '../components/PlacePicker.jsx';
import {
  DateRangeInput,
  DayChips,
  ErrorBanner,
  RouteCategorySelector,
  SeatStepper,
  TimeWindowInput,
} from '../components/UiPrimitives.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { localTodayISO } from '../utils/format.js';

/** S4: Post Commute (Driver) */
export default function PostCommutePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const detourId = useId();
  const today = localTodayISO();
  const maxSeats = user?.vehicle ? Math.max(1, Math.min(6, user.vehicle.seats - 1)) : 6;

  const [from, setFrom] = useState({ label: 'NIT Raipur', lat: 21.2497, lng: 81.605 });
  const [to, setTo] = useState({ label: 'Sector 6, Bhilai', lat: 21.1938, lng: 81.3509 });
  const [departTime, setDepartTime] = useState('08:30');
  const [windowMin, setWindowMin] = useState(10);
  const [daysMask, setDaysMask] = useState(31);
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState('');
  const [seats, setSeats] = useState(() => Math.min(2, maxSeats));
  const [maxDetourMin, setMaxDetourMin] = useState(10);
  const [smokingOk, setSmokingOk] = useState(false);
  const [category, setCategory] = useState('general');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await apiFetch('/commutes', {
        method: 'POST',
        schema: CommuteSchema,
        body: {
          origin_lat: from.lat,
          origin_lng: from.lng,
          dest_lat: to.lat,
          dest_lng: to.lng,
          origin_label: from.label,
          dest_label: to.label,
          depart_local_time: `${departTime}:00`,
          window_min: windowMin,
          days_mask: daysMask,
          seats: Math.min(seats, maxSeats),
          max_detour_min: maxDetourMin,
          start_date: startDate,
          end_date: endDate || null,
          smoking_ok: smokingOk,
          category,
        },
      });
      navigate('/');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-xl mx-auto rounded-2xl bg-white p-5 border border-slate-200 space-y-4">
      <h1 className="text-lg font-bold text-slate-900">Post my commute</h1>

      {!user?.vehicle && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900">
          Add your vehicle in{' '}
          <Link to="/profile" className="font-semibold underline">
            Profile
          </Link>{' '}
          before posting a commute.
        </div>
      )}

      <ErrorBanner message={error} />

      <form onSubmit={onSubmit} className="space-y-4">
        <div>
          <span className="block text-xs font-medium text-slate-700 mb-1.5">Route type</span>
          <RouteCategorySelector value={category} onChange={setCategory} />
        </div>
        <PlacePicker label="From" value={from} onChange={setFrom} />
        <PlacePicker label="To" value={to} onChange={setTo} />
        <TimeWindowInput
          label="Departure time"
          time={departTime}
          windowMin={windowMin}
          onTimeChange={setDepartTime}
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
        <div className="grid grid-cols-2 gap-4 items-center">
          <div>
            <span className="block text-xs font-medium text-slate-700 mb-1">Seats offered</span>
            <SeatStepper value={Math.min(seats, maxSeats)} onChange={setSeats} min={1} max={maxSeats} />
          </div>
          <div>
            <label htmlFor={detourId} className="block text-xs font-medium text-slate-700 mb-1">
              Max detour: {maxDetourMin} min
            </label>
            <input
              id={detourId}
              type="range"
              min={0}
              max={30}
              step={5}
              value={maxDetourMin}
              onChange={(e) => setMaxDetourMin(Number(e.target.value))}
              className="w-full accent-emerald-700"
            />
          </div>
        </div>
        <label className="flex items-center gap-2 text-xs text-slate-700">
          <input
            type="checkbox"
            checked={smokingOk}
            onChange={(e) => setSmokingOk(e.target.checked)}
            className="rounded border-slate-300 accent-emerald-700"
          />
          Smoking allowed
        </label>
        <button
          type="submit"
          disabled={busy}
          className="w-full rounded-lg bg-emerald-700 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 cursor-pointer"
        >
          {busy ? 'Saving…' : 'Save commute'}
        </button>
      </form>
    </div>
  );
}
