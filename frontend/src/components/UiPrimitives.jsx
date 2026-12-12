import { AlertCircle, CheckCircle2, Clock, Info, Minus, Plus, XCircle } from 'lucide-react';
import { useEffect, useId } from 'react';
import { DAY_LABELS, cn, localTodayISO } from '../utils/format.js';

/** C2: DayChips (Mon-Sun 7-bit mask) */
export function DayChips({ mask, onChange }) {
  const toggle = (idx) => {
    const next = mask ^ (1 << idx);
    if (next !== 0) onChange(next);
  };
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Days of the week">
      {DAY_LABELS.map((label, idx) => {
        const active = (mask & (1 << idx)) !== 0;
        return (
          <button
            key={label}
            type="button"
            onClick={() => toggle(idx)}
            aria-pressed={active}
            className={cn(
              'px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer',
              active
                ? 'bg-emerald-700 text-white border-emerald-700'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            )}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}

const ROUTE_CATEGORIES = [
  { value: 'college', label: 'College' },
  { value: 'office', label: 'Office' },
  { value: 'general', label: 'General' },
];

/** Route category selector (College / Office / General) */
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
              'px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer',
              active
                ? 'bg-emerald-700 text-white border-emerald-700'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            )}
          >
            {cat.label}
          </button>
        );
      })}
    </div>
  );
}

/** C3: TimeWindowInput */
export function TimeWindowInput({ time, windowMin, onTimeChange, onWindowChange, label }) {
  const timeId = useId();
  const winId = useId();
  return (
    <div className="grid grid-cols-2 gap-3">
      <div>
        <label htmlFor={timeId} className="block text-xs font-medium text-slate-700 mb-1">
          {label}
        </label>
        <input
          id={timeId}
          type="time"
          value={time}
          onChange={(e) => onTimeChange(e.target.value)}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
        />
      </div>
      <div>
        <label htmlFor={winId} className="block text-xs font-medium text-slate-700 mb-1">
          Flexibility
        </label>
        <select
          id={winId}
          value={windowMin}
          onChange={(e) => onWindowChange(Number(e.target.value))}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
        >
          {[5, 10, 15, 20, 30].map((m) => (
            <option key={m} value={m}>
              ± {m} min
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

/** C4: DateRangeInput */
export function DateRangeInput({ startDate, endDate, onStartChange, onEndChange }) {
  const today = localTodayISO();
  const startId = useId();
  const endId = useId();
  return (
    <div className="grid grid-cols-2 gap-3">
      <div>
        <label htmlFor={startId} className="block text-xs font-medium text-slate-700 mb-1">
          Start date
        </label>
        <input
          id={startId}
          type="date"
          min={today}
          value={startDate}
          onChange={(e) => onStartChange(e.target.value)}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
        />
      </div>
      <div>
        <label htmlFor={endId} className="block text-xs font-medium text-slate-700 mb-1">
          End date (optional)
        </label>
        <input
          id={endId}
          type="date"
          min={startDate || today}
          value={endDate}
          onChange={(e) => onEndChange(e.target.value)}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
        />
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
