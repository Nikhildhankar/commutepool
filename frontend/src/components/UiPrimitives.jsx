import { AlertCircle, CheckCircle2, Clock, Info, Minus, Plus, XCircle } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import {
  DAY_LABELS,
  cn,
  formatShortDate,
  localTodayISO,
  localTomorrowISO,
} from '../utils/format.js';

export function weekdayBitForISO(iso) {
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return 1;
  const monBased = (d.getDay() + 6) % 7;
  return 1 << monBased;
}

const ALLOWED_WINDOWS = [5, 10, 15, 20, 30];

function timeToMinutes(hhmm) {
  const [h, m] = (hhmm || '08:30').split(':').map(Number);
  return (Number.isFinite(h) ? h : 8) * 60 + (Number.isFinite(m) ? m : 30);
}

function minutesToTime(totalMins) {
  const clamped = Math.max(0, Math.min(1439, totalMins));
  const h = String(Math.floor(clamped / 60)).padStart(2, '0');
  const m = String(clamped % 60).padStart(2, '0');
  return `${h}:${m}`;
}

function snapWindow(halfSpan) {
  let best = ALLOWED_WINDOWS[0];
  let bestDiff = Math.abs(halfSpan - best);
  for (const w of ALLOWED_WINDOWS) {
    const diff = Math.abs(halfSpan - w);
    if (diff < bestDiff) {
      best = w;
      bestDiff = diff;
    }
  }
  return best;
}

const DAY_PRESETS = [
  { label: 'Weekdays', mask: 31 },
  { label: 'Mon–Sat', mask: 63 },
  { label: 'Every day', mask: 127 },
];

/** C2: DayChips (Mon-Sun 7-bit mask with 1-tap presets) */
export function DayChips({ mask, onChange }) {
  const toggle = (idx) => {
    const next = mask ^ (1 << idx);
    if (next !== 0) onChange(next);
  };
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {DAY_PRESETS.map((p) => (
          <button
            key={p.label}
            type="button"
            onClick={() => onChange(p.mask)}
            className={cn(
              'px-2.5 py-1 rounded-full text-[11px] font-bold border transition-colors cursor-pointer',
              mask === p.mask
                ? 'bg-[#047857] text-white border-[#047857]'
                : 'bg-[#faf6ef] text-[#475569] border-[#0f172a]/15 hover:text-[#0f172a]'
            )}
          >
            {p.label}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1.5" role="group" aria-label="Days of the week">
        {DAY_LABELS.map((label, idx) => {
          const active = (mask & (1 << idx)) !== 0;
          return (
            <button
              key={label}
              type="button"
              onClick={() => toggle(idx)}
              aria-pressed={active}
              title={label}
              className={cn(
                'h-9 rounded-xl text-[11px] font-bold border transition-colors cursor-pointer flex items-center justify-center',
                active
                  ? 'bg-[#0f172a] text-white border-[#0f172a]'
                  : 'bg-white text-[#0f172a] border-[#0f172a]/20 hover:bg-[#faf6ef]'
              )}
            >
              {label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const ROUTE_CATEGORIES = [
  { value: 'office', label: 'Office' },
  { value: 'college', label: 'College' },
  { value: 'general', label: 'General' },
];

/** Route category selector (Office / College / General) */
export function RouteCategorySelector({ value, onChange }) {
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Route type">
      {ROUTE_CATEGORIES.map((cat) => {
        const active = value === cat.value;
        return (
          <button
            key={cat.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(cat.value)}
            className={cn(
              'px-4 py-2 rounded-full text-xs font-bold border transition-colors cursor-pointer',
              active
                ? 'bg-[#047857] text-white border-[#047857]'
                : 'bg-white text-[#0f172a] border-[#0f172a]/20 hover:bg-[#faf6ef]'
            )}
          >
            {cat.label}
          </button>
        );
      })}
    </div>
  );
}

/** C3: TimeWindowInput (supports exact time ± min OR specific From–To time period) */
export function TimeWindowInput({ time, windowMin, onTimeChange, onWindowChange, label }) {
  const timeId = useId();
  const fromId = useId();
  const toId = useId();
  const [inputMode, setInputMode] = useState('exact');

  const midM = timeToMinutes(time);
  const fromTime = minutesToTime(midM - windowMin);
  const toTime = minutesToTime(midM + windowMin);

  const handleRangeChange = (nextFrom, nextTo) => {
    const fM = timeToMinutes(nextFrom);
    let tM = timeToMinutes(nextTo);
    if (tM <= fM) {
      tM = Math.min(1439, fM + 10);
    }
    const newMid = Math.round((fM + tM) / 2);
    const snapped = snapWindow(Math.round((tM - fM) / 2));
    onTimeChange(minutesToTime(newMid));
    onWindowChange(snapped);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wide text-[#475569]">
          {label}
        </span>
        <div
          className="inline-flex rounded-lg border border-[#0f172a]/15 bg-[#faf6ef] p-0.5"
          role="group"
          aria-label="Time selection mode"
        >
          {[
            { id: 'exact', text: 'Around time' },
            { id: 'range', text: 'Time period' },
          ].map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setInputMode(m.id)}
              className={cn(
                'px-2.5 py-0.5 rounded-md text-[11px] font-bold cursor-pointer transition-colors',
                inputMode === m.id ? 'bg-[#0f172a] text-white' : 'text-[#475569]'
              )}
            >
              {m.text}
            </button>
          ))}
        </div>
      </div>

      {inputMode === 'exact' ? (
        <div className="grid gap-3 sm:grid-cols-[0.85fr_1.15fr]">
          <div>
            <label htmlFor={timeId} className="sr-only">
              {label}
            </label>
            <input
              id={timeId}
              type="time"
              value={time}
              onChange={(e) => onTimeChange(e.target.value)}
              className="w-full rounded-xl border border-[#0f172a]/20 px-3 py-2 text-sm font-semibold tabular-nums bg-white focus:outline-none focus:ring-2 focus:ring-[#047857]"
            />
          </div>
          <div>
            <div
              className="grid grid-cols-5 rounded-xl border border-[#0f172a]/20 bg-white p-0.5"
              role="group"
              aria-label="Flexibility"
            >
              {ALLOWED_WINDOWS.map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={windowMin === m}
                  onClick={() => onWindowChange(m)}
                  className={cn(
                    'py-1.5 rounded-[10px] text-xs font-bold tabular-nums transition-colors cursor-pointer',
                    windowMin === m ? 'bg-[#0f172a] text-white' : 'text-[#0f172a]/75 hover:bg-[#faf6ef]'
                  )}
                >
                  ±{m}
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-1.5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor={fromId} className="block text-[10px] font-bold uppercase text-[#475569] mb-1">
                From
              </label>
              <input
                id={fromId}
                type="time"
                value={fromTime}
                onChange={(e) => handleRangeChange(e.target.value, toTime)}
                className="w-full rounded-xl border border-[#0f172a]/20 px-3 py-2 text-sm font-semibold tabular-nums bg-white"
              />
            </div>
            <div>
              <label htmlFor={toId} className="block text-[10px] font-bold uppercase text-[#475569] mb-1">
                To
              </label>
              <input
                id={toId}
                type="time"
                value={toTime}
                onChange={(e) => handleRangeChange(fromTime, e.target.value)}
                className="w-full rounded-xl border border-[#0f172a]/20 px-3 py-2 text-sm font-semibold tabular-nums bg-white"
              />
            </div>
          </div>
          <p className="text-[11px] text-[#475569] font-mono tabular-nums">
            Matching {fromTime} – {toTime} (±{windowMin} min around {time})
          </p>
        </div>
      )}
    </div>
  );
}

/** SchedulePicker: Today | Specific day | Recurring (optional days & range) */
export function SchedulePicker({
  startDate,
  endDate,
  daysMask,
  onStartChange,
  onEndChange,
  onDaysMaskChange,
}) {
  const today = localTodayISO();
  const specificId = useId();
  const [schedMode, setSchedMode] = useState('today');

  const selectMode = (next) => {
    setSchedMode(next);
    if (next === 'today') {
      onStartChange(today);
      onEndChange(today);
      onDaysMaskChange(weekdayBitForISO(today));
    } else if (next === 'specific') {
      const target = startDate >= today ? startDate : today;
      onStartChange(target);
      onEndChange(target);
      onDaysMaskChange(weekdayBitForISO(target));
    } else {
      onEndChange('');
      if ((daysMask & (daysMask - 1)) === 0) {
        onDaysMaskChange(31);
      }
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wide text-[#475569]">
          When
        </span>
        {schedMode === 'today' && (
          <span className="text-[11px] font-semibold text-[#047857]">
            {formatShortDate(today)}
          </span>
        )}
      </div>

      <div
        className="grid grid-cols-3 rounded-xl border border-[#0f172a]/20 bg-white p-0.5"
        role="group"
        aria-label="Schedule type"
      >
        {[
          { id: 'today', label: 'Today' },
          { id: 'specific', label: 'Specific day' },
          { id: 'recurring', label: 'Recurring' },
        ].map((opt) => (
          <button
            key={opt.id}
            type="button"
            aria-pressed={schedMode === opt.id}
            onClick={() => selectMode(opt.id)}
            className={cn(
              'py-2 rounded-[10px] text-xs font-bold cursor-pointer transition-colors',
              schedMode === opt.id ? 'bg-[#0f172a] text-white' : 'text-[#475569] hover:text-[#0f172a]'
            )}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {schedMode === 'specific' && (
        <div>
          <label htmlFor={specificId} className="block text-[11px] font-bold uppercase text-[#475569] mb-1">
            Pick date
          </label>
          <input
            id={specificId}
            type="date"
            min={today}
            value={startDate}
            onChange={(e) => {
              const val = e.target.value || today;
              onStartChange(val);
              onEndChange(val);
              onDaysMaskChange(weekdayBitForISO(val));
            }}
            className="w-full rounded-xl border border-[#0f172a]/20 px-3 py-2 text-sm font-semibold bg-white"
          />
        </div>
      )}

      {schedMode === 'recurring' && (
        <div className="space-y-3 rounded-xl bg-[#faf6ef] border border-[#0f172a]/10 p-3.5">
          <div>
            <span className="block text-[11px] font-bold uppercase tracking-wide text-[#475569] mb-1.5">
              Days (optional)
            </span>
            <DayChips mask={daysMask} onChange={onDaysMaskChange} />
          </div>
          <DateRangeInput
            startDate={startDate}
            endDate={endDate}
            onStartChange={(val) => {
              onStartChange(val);
              if (endDate && val > endDate) onEndChange(val);
            }}
            onEndChange={onEndChange}
          />
        </div>
      )}
    </div>
  );
}

/** C4: DateRangeInput */
export function DateRangeInput({ startDate, endDate, onStartChange, onEndChange }) {
  const today = localTodayISO();
  const tomorrow = localTomorrowISO();
  const startId = useId();
  const endId = useId();
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => onStartChange(today)}
          className={cn(
            'px-2.5 py-1 rounded-full text-[11px] font-bold border cursor-pointer',
            startDate === today
              ? 'bg-[#0f172a] text-white border-[#0f172a]'
              : 'bg-white text-[#475569] border-[#0f172a]/15'
          )}
        >
          Today
        </button>
        <button
          type="button"
          onClick={() => onStartChange(tomorrow)}
          className={cn(
            'px-2.5 py-1 rounded-full text-[11px] font-bold border cursor-pointer',
            startDate === tomorrow
              ? 'bg-[#0f172a] text-white border-[#0f172a]'
              : 'bg-white text-[#475569] border-[#0f172a]/15'
          )}
        >
          Tomorrow
        </button>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor={startId} className="block text-[11px] font-bold uppercase tracking-wide text-[#475569] mb-1">
            Start date
          </label>
          <input
            id={startId}
            type="date"
            min={today}
            value={startDate}
            onChange={(e) => onStartChange(e.target.value)}
            className="w-full rounded-xl border border-[#0f172a]/20 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#047857]"
          />
        </div>
        <div>
          <label htmlFor={endId} className="block text-[11px] font-bold uppercase tracking-wide text-[#475569] mb-1">
            End date (optional)
          </label>
          <input
            id={endId}
            type="date"
            min={startDate || today}
            value={endDate}
            onChange={(e) => onEndChange(e.target.value)}
            className="w-full rounded-xl border border-[#0f172a]/20 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#047857]"
          />
        </div>
      </div>
    </div>
  );
}

/** C5: SeatStepper */
export function SeatStepper({ value, onChange, min = 1, max = 6 }) {
  return (
    <div className="inline-flex items-center gap-3 rounded-lg border border-slate-300 bg-white px-2 py-1">
      <button
        type="button"
        aria-label="Decrease seats"
        onClick={() => onChange(Math.max(min, value - 1))}
        disabled={value <= min}
        className="p-1.5 rounded-md text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
      >
        <Minus className="w-4 h-4" />
      </button>
      <span className="text-sm font-semibold w-6 text-center">{value}</span>
      <button
        type="button"
        aria-label="Increase seats"
        onClick={() => onChange(Math.min(max, value + 1))}
        disabled={value >= max}
        className="p-1.5 rounded-md text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
      >
        <Plus className="w-4 h-4" />
      </button>
    </div>
  );
}

/** C6: StatusChip (icon + text, never colour alone) */
const STATUS_META = {
  pending: { label: 'Pending', Icon: Clock, cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  accepted: {
    label: 'Accepted',
    Icon: CheckCircle2,
    cls: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  declined: { label: 'Declined', Icon: XCircle, cls: 'bg-rose-50 text-rose-800 border-rose-200' },
  expired: { label: 'Expired', Icon: Clock, cls: 'bg-slate-100 text-slate-700 border-slate-200' },
  cancelled_by_rider: {
    label: 'Cancelled by rider',
    Icon: XCircle,
    cls: 'bg-slate-100 text-slate-700 border-slate-200',
  },
  cancelled_by_driver: {
    label: 'Cancelled by driver',
    Icon: XCircle,
    cls: 'bg-rose-50 text-rose-800 border-rose-200',
  },
};

export function StatusChip({ status }) {
  const meta = STATUS_META[status] || {
    label: status,
    Icon: Info,
    cls: 'bg-slate-100 text-slate-700 border-slate-200',
  };
  const { Icon } = meta;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap',
        meta.cls
      )}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" />
      {meta.label}
    </span>
  );
}

/** C10: ConfirmDialog with ARIA dialog semantics and Escape support */
export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  onCancel,
  onConfirm,
  danger = false,
}) {
  const titleId = useId();
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onCancel]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl border border-slate-200">
        <h3 id={titleId} className="text-base font-semibold text-slate-900">
          {title}
        </h3>
        <p className="mt-2 text-sm text-slate-600">{message}</p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={cn(
              'px-4 py-2 rounded-lg text-sm font-medium text-white cursor-pointer',
              danger ? 'bg-rose-700 hover:bg-rose-800' : 'bg-emerald-700 hover:bg-emerald-800'
            )}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

/** C11: EmptyState */
export function EmptyState({ icon: Icon, message, actionLabel, onAction }) {
  return (
    <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
      {Icon && <Icon className="w-8 h-8 text-slate-400 mx-auto mb-3" />}
      <p className="text-sm text-slate-600 max-w-xs mx-auto">{message}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 inline-flex items-center justify-center rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 cursor-pointer whitespace-nowrap"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

/** C12: InlineError & ErrorBanner */
export function InlineError({ message }) {
  if (!message) return null;
  return (
    <p className="mt-1 flex items-center gap-1 text-xs text-rose-700">
      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
      <span>{message}</span>
    </p>
  );
}

export function ErrorBanner({ message, onRetry }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900 flex items-center justify-between gap-3"
    >
      <div className="flex items-center gap-2">
        <AlertCircle className="w-4 h-4 shrink-0" />
        <span>{message}</span>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="px-3 py-1 rounded-md bg-white border border-rose-300 text-xs font-medium text-rose-800 hover:bg-rose-100 cursor-pointer whitespace-nowrap"
        >
          Retry
        </button>
      )}
    </div>
  );
}
