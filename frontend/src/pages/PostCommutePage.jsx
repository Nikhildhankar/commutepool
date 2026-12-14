import { useEffect, useId, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { apiFetch } from '../api/client.js';
import { CommuteSchema } from '../api/schemas.js';
import ConnectedRouteMap from '../components/ConnectedRouteMap.jsx';
import PlacePicker from '../components/PlacePicker.jsx';
import {
  ErrorBanner,
  RouteCategorySelector,
  SchedulePicker,
  SeatStepper,
  TimeWindowInput,
  weekdayBitForISO,
} from '../components/UiPrimitives.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { localTodayISO } from '../utils/format.js';
import {
  formatRatePerKm,
  formatVehicleBadge,
  getSuggestedAndMaxRatePaise,
  getVehicleExtraOptions,
  isTwoWheeler,
} from '../utils/vehiclePricing.js';

/** S4: Post Commute (Driver) with connected route map and optional round-trip loop */
export default function PostCommutePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const detourId = useId();
  const returnTimeId = useId();
  const rateId = useId();
  const today = localTodayISO();
  const vType = user?.vehicle?.vehicle_type || 'car';
  const vCc = user?.vehicle?.engine_cc ?? null;
  const twoW = isTwoWheeler(vType);
  const { suggested: suggestedRate, maxCap } = getSuggestedAndMaxRatePaise(vType, vCc);
  const maxSeats = twoW ? 1 : user?.vehicle ? Math.max(1, Math.min(6, user.vehicle.seats - 1)) : 6;

  const [from, setFrom] = useState({ label: 'NIT Raipur', lat: 21.2497, lng: 81.605 });
  const [to, setTo] = useState({ label: 'Sector 6, Bhilai', lat: 21.1938, lng: 81.3509 });
  const [departTime, setDepartTime] = useState('08:30');
  const [roundTrip, setRoundTrip] = useState(false);
  const [returnTime, setReturnTime] = useState('18:00');
  const [windowMin, setWindowMin] = useState(10);
  const [daysMask, setDaysMask] = useState(() => weekdayBitForISO(today));
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [seats, setSeats] = useState(() => Math.min(2, maxSeats));
  const [maxDetourMin, setMaxDetourMin] = useState(10);
  const [customRatePaise, setCustomRatePaise] = useState(suggestedRate);
  useEffect(() => {
    setCustomRatePaise(suggestedRate);
  }, [suggestedRate]);
  const [vehicleOptions, setVehicleOptions] = useState([]);
  const [smokingOk, setSmokingOk] = useState(false);
  const [category, setCategory] = useState('general');
  const [showMore, setShowMore] = useState(false);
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
          return_depart_local_time: roundTrip ? `${returnTime}:00` : null,
          window_min: windowMin,
          days_mask: daysMask,
          seats: Math.min(seats, maxSeats),
          max_detour_min: maxDetourMin,
          start_date: startDate,
          end_date: endDate || null,
          smoking_ok: smokingOk,
          category,
          custom_rate_paise_per_km: Math.min(customRatePaise, maxCap),
          vehicle_options: vehicleOptions,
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
    <div className="grid gap-6 md:grid-cols-2 items-start">
      <div className="card-editorial p-5 sm:p-6 space-y-4 order-2 md:order-1">
        <h1 className="text-2xl font-extrabold text-[#0f172a]">Post my commute</h1>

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
          <SchedulePicker
            startDate={startDate}
            endDate={endDate}
            daysMask={daysMask}
            onStartChange={setStartDate}
            onEndChange={setEndDate}
            onDaysMaskChange={setDaysMask}
          />
          <div className="grid grid-cols-2 gap-4 items-center">
            <div>
              <span className="block text-[11px] font-bold uppercase tracking-wide text-[#475569] mb-1">Seats offered</span>
              <SeatStepper value={Math.min(seats, maxSeats)} onChange={setSeats} min={1} max={maxSeats} />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor={detourId} className="text-[11px] font-bold uppercase tracking-wide text-[#475569]">
                  Max detour
                </label>
                <span className="text-xs font-extrabold font-mono text-[#0f172a] tabular-nums">
                  {maxDetourMin} min
                </span>
              </div>
              <input
                id={detourId}
                type="range"
                min={0}
                max={30}
                step={5}
                value={maxDetourMin}
                onChange={(e) => setMaxDetourMin(Number(e.target.value))}
                className="w-full accent-[#047857]"
              />
            </div>
          </div>

          <div className="rounded-xl bg-[#faf6ef] border border-[#0f172a]/10 p-3.5 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor={rateId} className="text-[11px] font-bold uppercase tracking-wide text-[#475569]">
                Cost share per km ({formatVehicleBadge(vType, vCc)})
              </label>
              <span className="text-xs font-extrabold font-mono text-[#047857] tabular-nums">
                {customRatePaise === 0 ? 'Free (₹0/km)' : formatRatePerKm(customRatePaise)}
              </span>
            </div>
            <input
              id={rateId}
              type="range"
              min={0}
              max={maxCap}
              step={50}
              value={Math.min(customRatePaise, maxCap)}
              onChange={(e) => setCustomRatePaise(Number(e.target.value))}
              className="w-full accent-[#047857]"
            />
            <div className="flex justify-between text-[10px] font-mono text-[#475569]">
              <span>₹0/km</span>
              <span>Suggested {formatRatePerKm(suggestedRate)}</span>
              <span>Cap {formatRatePerKm(maxCap)}</span>
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="block text-[11px] font-bold uppercase tracking-wide text-[#475569]">
              Optional vehicle details
            </span>
            <div className="flex flex-wrap gap-2">
              {getVehicleExtraOptions(vType).map((opt) => {
                const active = vehicleOptions.includes(opt.value);
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      setVehicleOptions((prev) =>
                        prev.includes(opt.value)
                          ? prev.filter((x) => x !== opt.value)
                          : [...prev, opt.value]
                      )
                    }
                    className={`px-3 py-1.5 rounded-full text-xs font-bold border cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#047857] text-white border-[#047857]'
                        : 'bg-white text-[#0f172a] border-[#0f172a]/20 hover:bg-[#faf6ef]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowMore((v) => !v)}
            className="text-xs font-bold text-[#047857] hover:underline cursor-pointer"
          >
            {showMore ? 'Hide optional settings' : 'Optional settings (return trip, smoking)'}
          </button>

          {showMore && (
            <div className="space-y-3 rounded-xl bg-[#faf6ef] border border-[#0f172a]/10 p-3.5">
              <div className="space-y-2">
                <label className="flex items-center gap-2 text-xs font-semibold text-[#0f172a]">
                  <input
                    type="checkbox"
                    checked={roundTrip}
                    onChange={(e) => setRoundTrip(e.target.checked)}
                    className="accent-[#047857]"
                  />
                  Also post return trip (round-trip loop)
                </label>
                {roundTrip && (
                  <div>
                    <label htmlFor={returnTimeId} className="block text-xs text-[#475569] mb-1">
                      Return departure time
                    </label>
                    <input
                      id={returnTimeId}
                      type="time"
                      value={returnTime}
                      onChange={(e) => setReturnTime(e.target.value)}
                      className="w-full rounded-xl border border-[#0f172a]/20 bg-white px-3 py-1.5 text-sm"
                    />
                  </div>
                )}
              </div>
              <label className="flex items-center gap-2 text-xs text-[#0f172a]">
                <input
                  type="checkbox"
                  checked={smokingOk}
                  onChange={(e) => setSmokingOk(e.target.checked)}
                  className="accent-[#047857]"
                />
                Smoking allowed
              </label>
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-[#f97316] border border-[#0f172a]/20 py-3.5 text-sm font-bold text-[#0f172a] hover:bg-[#ea580c] disabled:opacity-50 cursor-pointer"
          >
            {busy ? 'Saving…' : roundTrip ? 'Save round-trip commutes' : 'Post commute'}
          </button>
        </form>
      </div>

      <div className="order-1 md:order-2 md:sticky md:top-20">
        <ConnectedRouteMap
          start={from}
          end={to}
          onStartChange={setFrom}
          onEndChange={setTo}
          startLabel="From (A)"
          endLabel="To (B)"
        />
      </div>
    </div>
  );
}
