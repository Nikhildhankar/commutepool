/** Custom CommutePool geometric route-pool mark + wordmark. */
export default function BrandLogo({ compact = false }) {
  return (
    <div className="inline-flex items-center gap-2.5">
      <svg
        width="32"
        height="32"
        viewBox="0 0 36 36"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="36" height="36" rx="10" fill="#047857" />
        <path
          d="M10 24C10 17.5 14 12 20 12H25"
          stroke="#ffffff"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
        <path
          d="M22.5 9L26 12L22.5 15"
          stroke="#ffffff"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="10" cy="24" r="3" fill="#34D399" />
        <circle cx="17.5" cy="18" r="2.6" fill="#ffffff" />
      </svg>
      {!compact && (
        <span className="text-lg font-bold tracking-tight text-slate-900">
          Commute<span className="text-emerald-700">Pool</span>
        </span>
      )}
    </div>
  );
}
