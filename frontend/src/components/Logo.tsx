export function Logo({ size = 36 }: { size?: number }) {
  return (
    <div className="inline-flex items-center gap-2.5">
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0 drop-shadow-sm"
      >
        <defs>
          <linearGradient id="cliperLogoGrad" x1="6" y1="8" x2="58" y2="56" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#7C3AED" />
            <stop offset="100%" stopColor="#2563EB" />
          </linearGradient>
        </defs>
        <rect width="64" height="64" rx="16" fill="url(#cliperLogoGrad)" />
        <circle cx="20" cy="22" r="6" stroke="#FFFFFF" strokeWidth="3.5" />
        <circle cx="20" cy="42" r="6" stroke="#FFFFFF" strokeWidth="3.5" />
        <path d="M25 25L48 42" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" />
        <path d="M25 39L48 22" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" />
      </svg>
      <span className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
        Cliper
      </span>
    </div>
  );
}
