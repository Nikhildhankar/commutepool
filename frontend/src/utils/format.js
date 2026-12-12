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

/** Return today's local date as YYYY-MM-DD (avoids UTC midnight drift in IST). */
export function localTodayISO() {
  return new Date().toLocaleDateString('en-CA');
}

export { DAY_LABELS };
