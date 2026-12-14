import { formatDaysMask, formatPaiseINR } from '../utils/format.js';
import {
  formatRatePerKm,
  formatVehicleBadge,
  formatVehicleOptionLabel,
  isTwoWheeler,
} from '../utils/vehiclePricing.js';

/** C7: MatchCard displaying explainable score ring, vertical route timeline, seats, and ₹/km share. */
export default function MatchCard({ match, onDetails }) {
  const vehicle = [match.driver.vehicle_colour, match.driver.vehicle_make].filter(Boolean).join(' ');
  const isRoute = match.meeting_mode === 'route';
  const twoW = isTwoWheeler(match.driver.vehicle_type);

  return (
    <article className="card-editorial p-4 sm:p-5 hover:border-[#0f172a]/35 transition-colors">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {/* Circular match score ring */}
          <div className="w-12 h-12 rounded-full border-2 border-[#047857] bg-emerald-50/60 flex flex-col items-center justify-center shrink-0">
            <span className="sr-only">Score {match.score}</span>
            <span className="text-sm font-extrabold text-[#0f172a] leading-none tabular-nums">
              {match.score}
            </span>
            <span className="text-[9px] font-bold tracking-wider text-[#047857] mt-0.5">
              MATCH
            </span>
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <h3 className="text-base font-extrabold text-[#0f172a] truncate">
                {match.driver.display_name}
              </h3>
              {match.driver.vehicle_type && (
                <span className="inline-flex items-center rounded-full bg-emerald-50 border border-[#047857]/25 px-2 py-0.5 text-[10px] font-bold text-[#047857]">
                  {formatVehicleBadge(match.driver.vehicle_type, match.driver.engine_cc)}
                </span>
              )}
              {twoW && (
                <span className="inline-flex items-center rounded-full bg-amber-50 border border-amber-300 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                  Helmet required
                </span>
              )}
              {(match.vehicle_options || []).map((opt) => (
                <span
                  key={opt}
                  className="inline-flex items-center rounded-full bg-[#faf6ef] border border-[#0f172a]/15 px-2 py-0.5 text-[10px] font-semibold text-[#0f172a]"
                >
                  {formatVehicleOptionLabel(opt)}
                </span>
              ))}
              {match.category && (
                <span className="inline-flex items-center rounded-full bg-[#faf6ef] border border-[#0f172a]/15 px-2 py-0.5 text-[10px] font-bold text-[#475569] capitalize">
                  {match.category}
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-[#475569] truncate">
              {[vehicle, match.driver.smoking_ok === false ? 'no smoking' : null]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
        </div>

        <div className="text-right shrink-0">
          <span className="block text-lg font-extrabold text-[#0f172a] tabular-nums leading-tight">
            {formatPaiseINR(match.estimated_cost_share_paise)}
          </span>
          <span className="block text-[10px] font-mono text-[#475569] tabular-nums">
            {formatRatePerKm(match.rate_paise_per_km)}
          </span>
        </div>
      </div>

      {/* Vertical route timeline */}
      <div className="mt-4 space-y-2 text-xs">
        {isRoute ? (
          <>
            <div className="flex items-start gap-2.5">
              <span className="mt-1 w-2.5 h-2.5 rounded-full border-2 border-[#0f172a] bg-white shrink-0" />
              <div>
                <p className="font-bold text-[#0f172a]">You</p>
                <p className="text-[#475569]">Walk {match.walk_m} m</p>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <span className="mt-1 w-2.5 h-2.5 rotate-45 bg-[#047857] shrink-0" />
              <div>
                <p className="font-bold text-[#0f172a]">Pickup on route</p>
                <p className="text-[#475569]">Approx. area</p>
              </div>
            </div>
          </>
        ) : (
          <div className="flex items-start gap-2.5">
            <span className="mt-1 w-2.5 h-2.5 rounded-full border-2 border-[#0f172a] bg-white shrink-0" />
            <div>
              <p className="font-bold text-[#0f172a]">Door pickup</p>
              <p className="text-[#475569]">Detour {match.detour_min} min</p>
            </div>
          </div>
        )}
        <div className="flex items-start gap-2.5">
          <span className="mt-1 w-2.5 h-2.5 rounded-[2px] bg-[#0f172a] shrink-0" />
          <div>
            <p className="font-bold text-[#0f172a]">Drop-off</p>
            <p className="text-[#475569]">Approx. area</p>
          </div>
        </div>
      </div>

      <p className="mt-3 text-xs font-medium text-[#0f172a]/85 leading-relaxed">
        {match.reason}
      </p>

      <div className="mt-4 pt-3 border-t border-[#0f172a]/10 flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[#475569] tabular-nums">
          {formatDaysMask(match.days_mask)} · {match.depart_local_time.slice(0, 5)} ·{' '}
          {match.seats_left_min} seat{match.seats_left_min === 1 ? '' : 's'}
        </span>
        <button
          type="button"
          onClick={() => onDetails(match)}
          className="rounded-xl border border-[#0f172a]/25 bg-white px-4 py-1.5 text-xs font-bold text-[#0f172a] hover:bg-[#faf6ef] cursor-pointer whitespace-nowrap"
        >
          View
        </button>
      </div>
    </article>
  );
}
