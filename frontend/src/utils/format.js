import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs) {
  return twMerge(clsx(inputs));
}

/** Format integer paise as Indian Rupees (e.g. 6000 -> "₹60"). */
export function formatPaiseINR(paise) {
  const rupees = Math.round((paise || 0) / 100);
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(rupees);
}

/** Format metres cleanly ("320 m" or "14.2 km"). */
export function formatDistance(metres) {
  if (metres < 1000) return `${Math.round(metres)} m`;
  return `${(metres / 1000).toFixed(1)} km`;
}

const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function formatDaysMask(mask) {
  return DAY_LABELS.filter((_, i) => (mask & (1 << i)) !== 0).join(' · ');
}

/** Return today's date in Asia/Kolkata (IST) as YYYY-MM-DD, independent of device clock. */
export function localTodayISO() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
}

/** Return IST date YYYY-MM-DD offset by `days` from today. */
export function istDatePlusDays(days) {
  const [y, m, d] = localTodayISO().split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d + days));
  return utc.toISOString().slice(0, 10);
}

/** Return tomorrow's IST date as YYYY-MM-DD. */
export function localTomorrowISO() {
  return istDatePlusDays(1);
}

/** Title-case the first word of a user's name ("dhankar" -> "Dhankar"). */
export function titleCaseFirstName(name) {
  const first = (name || 'there').trim().split(/\s+/)[0] || 'there';
  return first.charAt(0).toUpperCase() + first.slice(1);
}

/** Format YYYY-MM-DD as "Today · 12 Dec", "Tomorrow · 13 Dec", or "Mon 14 Dec". */
export function formatShortDate(iso) {
  if (!iso) return '';
  const today = localTodayISO();
  const tomorrow = localTomorrowISO();
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  const dayMonth = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  if (iso === today) return `Today · ${dayMonth}`;
  if (iso === tomorrow) return `Tomorrow · ${dayMonth}`;
  return d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
}

/** Format ISO timestamp as "12 Dec, 14:30". */
export function formatTimestampShort(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 16);
  return d.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export { DAY_LABELS };
