import { BadgeCheck, Car } from 'lucide-react';
import { strings } from '../strings/en.js';
import { formatDaysMask, formatPaiseINR } from '../utils/format.js';

/** C7: MatchCard displaying explainable score, meeting option, seats, and actions. */
export default function MatchCard({ match, onDetails, onRequest }) {
  const vehicle = [match.driver.vehicle_colour, match.driver.vehicle_make].filter(Boolean).join(' ');
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs hover:border-emerald-300 transition-colors">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-1.5 flex-wrap">
            <h3 className="text-sm font-semibold text-slate-900">{match.driver.display_name}</h3>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800">
              <BadgeCheck className="w-3 h-3" />
              Verified
            </span>
            {match.category && (
              <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 capitalize">
                {match.category}
              </span>
            )}
          </div>
          {vehicle && (
            <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
              <Car className="w-3.5 h-3.5" />
              {vehicle}
            </p>
          )}
        </div>
        <div className="text-right shrink-0">
          <span className="inline-flex items-center rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white">
            Score {match.score}
          </span>
        </div>
      </div>

      <p className="mt-2.5 text-sm font-medium text-emerald-800">{match.reason}</p>

      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
        <span>Leaves {match.depart_local_time.slice(0, 5)}</span>
        <span>·</span>
        <span>{match.seats_left_min} seat{match.seats_left_min === 1 ? '' : 's'} left</span>
        <span>·</span>
        <span>{formatDaysMask(match.days_mask)}</span>
        <span>·</span>
        <span>Est. {formatPaiseINR(match.estimated_cost_share_paise)}</span>
      </div>

      <div className="mt-3 flex items-center gap-2">
        <button
          type="button"
          onClick={() => onDetails(match)}
          className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
        >
          {strings.matches.details}
        </button>
        <button
          type="button"
          onClick={() => onRequest(match)}
          className="flex-1 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-medium text-white hover:bg-emerald-800 cursor-pointer whitespace-nowrap"
        >
          {strings.matches.request}
        </button>
      </div>
    </article>
  );
}
