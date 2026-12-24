import type { ReactNode } from "react";
import { Globe } from "lucide-react";

interface PlatformBadge {
  name: string;
  icon: ReactNode;
}

const PLATFORMS: PlatformBadge[] = [
  {
    name: "YouTube",
    icon: (
      <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
        <rect x="2" y="5" width="20" height="14" rx="4" fill="#FF0000" />
        <polygon points="10,9 16,12 10,15" fill="#FFFFFF" />
      </svg>
    ),
  },
  {
    name: "Twitch",
    icon: (
      <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
        <path
          d="M4 3L2.5 6.8V19h4.8v2.5h2.6l2.4-2.5H16l5.5-5.5V3H4zm15.5 9.6l-3 3h-4.6l-2.4 2.4v-2.4H5.3V4.8h14.2v7.8z"
          fill="#9146FF"
        />
        <rect x="14.2" y="7.2" width="1.8" height="4.6" fill="#9146FF" />
        <rect x="10.2" y="7.2" width="1.8" height="4.6" fill="#9146FF" />
      </svg>
    ),
  },
  {
    name: "Kick",
    icon: (
      <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
        <rect x="2" y="2" width="20" height="20" rx="5" fill="#0B1117" />
        <path
          d="M7 6h3.2v4.6L14.4 6H18l-4.6 5.4L18.2 18h-3.7l-4.3-5.2V18H7V6z"
          fill="#53FC18"
        />
      </svg>
    ),
  },
  {
    name: "Google Drive",
    icon: (
      <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
        <polygon points="8.5,3.5 15.5,3.5 22,14.8 15,14.8" fill="#FBBC05" />
        <polygon points="8.5,3.5 2,14.8 5.5,20.5 12,9.3" fill="#34A853" />
        <polygon points="9,14.8 22,14.8 18.5,20.5 5.5,20.5" fill="#4285F4" />
      </svg>
    ),
  },
  {
    name: "TikTok",
    icon: (
      <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
        <path
          d="M16.6 5.8A4.3 4.3 0 0114.2 3h-2.9v11.7a2.6 2.6 0 11-1.9-2.5V9.2a5.5 5.5 0 104.8 5.5V8.9a7.1 7.1 0 004.2 1.4V7.4a4.3 4.3 0 01-1.8-1.6z"
          fill="#25F4EE"
        />
        <path
          d="M17.2 6.3a4.3 4.3 0 01-2.4-2.8h-2.7v11.7a2.6 2.6 0 11-1.9-2.5V9.7a5.5 5.5 0 104.6 5.5V9.4a7.1 7.1 0 004.2 1.4V7.9a4.3 4.3 0 01-1.8-1.6z"
          fill="#FE2C55"
          fillOpacity="0.85"
        />
      </svg>
    ),
  },
  {
    name: "Instagram",
    icon: (
      <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
        <defs>
          <linearGradient id="cliper-ig" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#F58529" />
            <stop offset="50%" stopColor="#DD2A7B" />
            <stop offset="100%" stopColor="#515BD4" />
          </linearGradient>
        </defs>
        <rect x="3" y="3" width="18" height="18" rx="5" fill="url(#cliper-ig)" />
        <circle cx="12" cy="12" r="4" fill="none" stroke="#FFFFFF" strokeWidth="1.9" />
        <circle cx="17.2" cy="6.8" r="1.1" fill="#FFFFFF" />
      </svg>
    ),
  },
  {
    name: "X",
    icon: (
      <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
        <rect x="2" y="2" width="20" height="20" rx="5" fill="#0F172A" />
        <path
          d="M13.5 11.1L18.2 5.6h-1.1l-4.1 4.7-3.3-4.7H6l4.9 7.1-4.9 5.7h1.1l4.3-5 3.5 5H18.6l-5.1-7.3zm-1.5 1.8l-.5-.7-4-5.7h1.7l3.2 4.6.5.7 4.2 6h-1.7l-3.4-4.9z"
          fill="#FFFFFF"
        />
      </svg>
    ),
  },
  {
    name: "Facebook",
    icon: (
      <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
        <circle cx="12" cy="12" r="10" fill="#1877F2" />
        <path
          d="M15.4 12.7l.4-2.7h-2.6V8.3c0-.7.4-1.4 1.5-1.4h1.2V4.6s-1.1-.2-2.1-.2c-2.2 0-3.6 1.3-3.6 3.7V10H7.8v2.7h2.4v6.7a9.7 9.7 0 003 0v-6.7h2.2z"
          fill="#FFFFFF"
        />
      </svg>
    ),
  },
  {
    name: "Vimeo",
    icon: (
      <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
        <rect x="2" y="2" width="20" height="20" rx="5" fill="#1AB7EA" />
        <path
          d="M18.2 8.7c-.1 1.7-1.3 4-3.7 7-2.4 3.1-4.4 4.6-6.1 4.6-1 0-1.9-.9-2.6-2.8l-1.4-5.2c-.5-1.9-1.1-2.8-1.7-2.8-.1 0-.6.3-1.4.8L.5 9.2c.9-.8 1.8-1.6 2.7-2.4 1.2-1 2.1-1.6 2.7-1.6 1.4-.1 2.3.8 2.6 2.8.4 2.2.7 3.5.8 4.1.4 2 1 3 1.5 3 .4 0 1-.6 1.8-1.9.8-1.3 1.2-2.3 1.3-3 .1-1.1-.3-1.7-1.3-1.7-.5 0-1 .1-1.5.3 1-3.2 2.8-4.7 5.6-4.6 2.1.1 3.1 1.4 2.9 4.5z"
          transform="translate(2.5 0) scale(0.82)"
          fill="#FFFFFF"
        />
      </svg>
    ),
  },
  {
    name: "Reddit",
    icon: (
      <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
        <circle cx="12" cy="12" r="10" fill="#FF4500" />
        <ellipse cx="12" cy="13.5" rx="5.5" ry="3.8" fill="#FFFFFF" />
        <circle cx="9.8" cy="13.2" r="0.9" fill="#FF4500" />
        <circle cx="14.2" cy="13.2" r="0.9" fill="#FF4500" />
        <path d="M12 9.7l1-3.2 2.3.5" fill="none" stroke="#FFFFFF" strokeWidth="1.2" strokeLinecap="round" />
        <circle cx="16" cy="7.2" r="1.1" fill="#FFFFFF" />
      </svg>
    ),
  },
  {
    name: "Dailymotion",
    icon: (
      <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
        <rect x="2" y="2" width="20" height="20" rx="5" fill="#0066DC" />
        <path
          d="M14.5 6.2v4.5a3.5 3.5 0 00-2.6-1.1c-2.2 0-3.9 1.7-3.9 4.1 0 2.4 1.6 4.1 3.9 4.1 1.1 0 2.1-.5 2.7-1.3v1.1h2.4V6.2h-2.5zm-2 9.4c-1.1 0-1.9-.8-1.9-2s.8-2 1.9-2 1.9.8 1.9 2-.8 2-1.9 2z"
          fill="#FFFFFF"
        />
      </svg>
    ),
  },
  {
    name: "Loom",
    icon: (
      <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
        <circle cx="12" cy="12" r="2.2" fill="#625DF5" />
        <path
          d="M12 3v4.2M12 16.8V21M3 12h4.2M16.8 12H21M5.6 5.6l3 3M15.4 15.4l3 3M18.4 5.6l-3 3M8.6 15.4l-3 3"
          stroke="#625DF5"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
      </svg>
    ),
  },
  {
    name: "Rumble",
    icon: (
      <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
        <rect x="2" y="2" width="20" height="20" rx="5" fill="#85C742" />
        <polygon points="10,8 17,12 10,16" fill="#FFFFFF" />
      </svg>
    ),
  },
  {
    name: "Streamable",
    icon: (
      <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
        <circle cx="12" cy="12" r="10" fill="#0F90FA" />
        <polygon points="10,8 16.5,12 10,16" fill="#FFFFFF" />
      </svg>
    ),
  },
];

export function SupportedPlatformsStrip() {
  return (
    <div className="hero-stagger mt-6 border-t border-slate-200/70 pt-5 dark:border-slate-800/80">
      <p className="mb-3 text-[11px] font-bold uppercase tracking-[0.18em] text-slate-400 dark:text-slate-500">
        Supported Platforms
      </p>
      <div className="flex flex-wrap items-center justify-center gap-2">
        {PLATFORMS.map((platform) => (
          <div
            key={platform.name}
            title={`${platform.name} supported`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200/80 bg-slate-50/90 px-2.5 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:-translate-y-0.5 hover:border-violet-500/40 dark:border-slate-700/70 dark:bg-slate-800/70 dark:text-slate-200"
          >
            {platform.icon}
            <span>{platform.name}</span>
          </div>
        ))}
        <div className="inline-flex items-center gap-1.5 rounded-xl border border-violet-500/30 bg-violet-500/10 px-2.5 py-1.5 text-xs font-bold text-violet-700 dark:text-violet-300">
          <Globe className="h-3.5 w-3.5" />
          <span>+ 1,000+ Sites</span>
        </div>
      </div>
    </div>
  );
}
