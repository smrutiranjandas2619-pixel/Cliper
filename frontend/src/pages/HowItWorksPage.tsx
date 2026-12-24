import { Link } from "react-router-dom";
import { Download, Link2, Scissors, Sliders } from "lucide-react";

const STEPS = [
  {
    icon: Link2,
    title: "1. Paste an Authorized Link",
    desc: "Paste a link from YouTube, Twitch, Kick, Google Drive, Vimeo, or 1,000+ supported sites that you own or have permission to clip.",
  },
  {
    icon: Scissors,
    title: "2. Set Exact Start & End Times",
    desc: "Drag the timeline handles or enter HH:MM:SS timestamps. You can queue up to 5 separate clips from one video.",
  },
  {
    icon: Sliders,
    title: "3. Pick Audio, Quality & Ratio",
    desc: "Select from the video's real available qualities (360p–4K), available audio languages, format (MP4/WebM/MP3), and 9:16 or 1:1 framing.",
  },
  {
    icon: Download,
    title: "4. Preview & Download Cleanly",
    desc: "Preview your trimmed clip right in the browser and download it with zero watermarks. Temporary files auto-delete in 45 minutes.",
  },
];

export function HowItWorksPage() {
  return (
    <div className="mx-auto max-w-5xl space-y-10 px-4 py-10 sm:px-6">
      <div className="text-center">
        <h1 className="text-3xl font-extrabold text-slate-900 sm:text-4xl dark:text-white">
          How <span className="brand-gradient-text">Cliper</span> Works
        </h1>
        <p className="mx-auto mt-3 max-w-2xl text-sm text-slate-600 sm:text-base dark:text-slate-400">
          Fast, frame-accurate server-side trimming powered by yt-dlp and FFmpeg — designed for creators repurposing their own videos.
        </p>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        {STEPS.map((step) => {
          const Icon = step.icon;
          return (
            <div
              key={step.title}
              className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900/70"
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl brand-gradient text-white">
                <Icon className="h-6 w-6" />
              </div>
              <h2 className="mt-4 text-lg font-bold text-slate-900 dark:text-white">{step.title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">{step.desc}</p>
            </div>
          );
        })}
      </div>

      <div className="rounded-3xl border border-violet-500/25 bg-violet-500/5 p-6 text-center">
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">Ready to cut your first clip?</h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Head back to the clip studio and paste your video link.
        </p>
        <Link
          to="/"
          className="mt-4 inline-flex min-h-[48px] items-center justify-center rounded-2xl brand-gradient px-6 text-sm font-bold text-white"
        >
          Open Cliper Studio
        </Link>
      </div>
    </div>
  );
}
