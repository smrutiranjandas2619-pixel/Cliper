import { useState } from "react";
import {
  Archive,
  Check,
  Clock,
  Download,
  Play,
  PlusCircle,
  Share2,
  ShieldCheck,
  Subtitles,
} from "lucide-react";
import type { JobStatusResponse } from "../types/clip";
import { formatBytes, formatDurationHuman } from "../lib/time";
import { resolveMediaUrl } from "../lib/api";
import { useI18n } from "../context/I18nContext";

interface ResultCardProps {
  job: JobStatusResponse;
  onCreateAnother: () => void;
}

export function ResultCard({ job, onCreateAnother }: ResultCardProps) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  const [openPreviews, setOpenPreviews] = useState<Record<number, boolean>>({ 0: true });

  const shareUrl = `${window.location.origin}/share/${job.job_id}`;

  const handleCopyShare = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // ignore clipboard errors
    }
  };

  const togglePreview = (idx: number) => {
    setOpenPreviews((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  return (
    <section className="space-y-6 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8 dark:border-slate-800 dark:bg-slate-900/75">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5 dark:border-slate-800">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-bold text-emerald-700 dark:text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>{t("noWatermarkTag")}</span>
          </div>
          <h2 className="mt-2 text-2xl font-extrabold text-slate-900 dark:text-white">
            {job.video_title || "Your Clip is Ready"}
          </h2>
          <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <Clock className="h-3.5 w-3.5" />
            <span>
              Temporary files auto-delete at{" "}
              {new Date(job.expires_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          {job.zip_download_url && job.results.length > 1 && (
            <a
              href={resolveMediaUrl(job.zip_download_url)}
              download
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl brand-gradient px-4 text-sm font-extrabold text-white shadow-md shadow-violet-600/25 hover:opacity-95"
            >
              <Archive className="h-4 w-4" />
              <span>Download All ({job.results.length} clips .zip)</span>
            </a>
          )}

          <button
            type="button"
            onClick={handleCopyShare}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {copied ? <Check className="h-4 w-4 text-emerald-500" /> : <Share2 className="h-4 w-4" />}
            <span>{copied ? "Link Copied!" : "Share Clip Link"}</span>
          </button>

          <button
            type="button"
            onClick={onCreateAnother}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-violet-500/40 bg-violet-500/10 px-4 text-sm font-bold text-violet-700 hover:bg-violet-500/20 dark:text-violet-300"
          >
            <PlusCircle className="h-4 w-4" />
            <span>{t("createAnotherBtn")}</span>
          </button>
        </div>
      </div>

      <div className="space-y-4">
        {job.results.map((clip) => {
          const previewSrc = resolveMediaUrl(clip.preview_url);
          const downloadSrc = resolveMediaUrl(clip.download_url);
          const isAudio = job.format === "mp3" || clip.filename.toLowerCase().endsWith(".mp3");
          const showPreview = Boolean(openPreviews[clip.index]);

          return (
            <div
              key={clip.index}
              className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-950/70"
            >
              <div className="grid gap-5 lg:grid-cols-12 lg:items-center">
                <div className="lg:col-span-7">
                  {!showPreview ? (
                    <button
                      type="button"
                      onClick={() => togglePreview(clip.index)}
                      className="flex min-h-[120px] w-full flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-slate-300 bg-white/70 p-4 text-sm font-semibold text-slate-700 transition hover:border-violet-500 hover:text-violet-600 dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-300 dark:hover:text-violet-300"
                    >
                      <span className="flex h-11 w-11 items-center justify-center rounded-full brand-gradient text-white shadow">
                        <Play className="h-5 w-5" />
                      </span>
                      <span>Load Preview for {clip.label}</span>
                    </button>
                  ) : isAudio ? (
                    <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                      <p className="mb-3 text-sm font-bold text-slate-900 dark:text-white">
                        Audio Preview — {clip.label}
                      </p>
                      <audio controls src={previewSrc} className="w-full" />
                    </div>
                  ) : (
                    <video
                      controls
                      preload="metadata"
                      src={previewSrc}
                      className="aspect-video w-full rounded-2xl bg-black object-contain shadow-inner"
                    />
                  )}
                </div>

                <div className="space-y-4 lg:col-span-5">
                  <div>
                    <span className="text-xs font-bold uppercase tracking-wider text-violet-600 dark:text-violet-400">
                      {clip.label}
                    </span>
                    <h3 className="mt-1 break-all text-base font-bold text-slate-900 dark:text-white">
                      {clip.filename}
                    </h3>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
                      <span className="block text-slate-500 dark:text-slate-400">File Size</span>
                      <strong className="mt-0.5 block text-sm text-slate-900 dark:text-white">
                        {formatBytes(clip.file_size_bytes)}
                      </strong>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
                      <span className="block text-slate-500 dark:text-slate-400">Duration</span>
                      <strong className="mt-0.5 block text-sm text-slate-900 dark:text-white">
                        {formatDurationHuman(clip.duration_seconds)}
                      </strong>
                    </div>
                  </div>

                  <div className="flex flex-col gap-2.5">
                    <a
                      href={downloadSrc}
                      download={clip.filename}
                      className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl brand-gradient px-5 text-base font-extrabold text-white shadow-lg shadow-violet-600/25 transition hover:opacity-95"
                    >
                      <Download className="h-5 w-5" />
                      <span>
                        {t("downloadBtn")} ({t("noWatermarkTag")})
                      </span>
                    </a>

                    {clip.subtitle_url && (
                      <a
                        href={resolveMediaUrl(clip.subtitle_url)}
                        download
                        className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <Subtitles className="h-4 w-4 text-violet-500" />
                        <span>Download Subtitles (.srt)</span>
                      </a>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
