import { useRef } from "react";
import { Clock, Play, UserCheck } from "lucide-react";
import type { VideoInfoResponse } from "../types/clip";
import { formatDurationHuman, formatHMS } from "../lib/time";

interface VideoPreviewProps {
  video: VideoInfoResponse;
  activeStart: number;
  activeEnd: number;
}

export function VideoPreview({ video, activeStart, activeEnd }: VideoPreviewProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const sendPlayerCommand = (func: string, args: unknown[] = []) => {
    iframeRef.current?.contentWindow?.postMessage(
      JSON.stringify({ event: "command", func, args }),
      "*"
    );
  };

  const handleSeekTo = (seconds: number) => {
    sendPlayerCommand("seekTo", [Math.floor(seconds), true]);
    sendPlayerCommand("playVideo", []);
  };

  const embedUrl = `https://www.youtube-nocookie.com/embed/${video.video_id}?enablejsapi=1&rel=0&modestbranding=1`;

  return (
    <section className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-900/70">
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Embedded Player Preview */}
        <div className="lg:col-span-7">
          <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-slate-950 shadow-inner">
            <iframe
              ref={iframeRef}
              src={embedUrl}
              title={video.title}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              className="h-full w-full border-0"
            />
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleSeekTo(activeStart)}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Play className="h-3.5 w-3.5 text-violet-500" />
              Preview from Start ({formatHMS(activeStart)})
            </button>
            <button
              type="button"
              onClick={() => handleSeekTo(Math.max(activeStart, activeEnd - 4))}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Play className="h-3.5 w-3.5 text-blue-500" />
              Preview Ending ({formatHMS(activeEnd)})
            </button>
          </div>
        </div>

        {/* Metadata & Thumbnail Card */}
        <div className="flex flex-col justify-between gap-4 lg:col-span-5">
          <div className="space-y-3">
            <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800">
              <img
                src={video.thumbnail}
                alt={video.title}
                className="aspect-video w-full object-cover"
              />
            </div>
            <h2 className="text-lg font-bold leading-snug text-slate-900 dark:text-white">
              {video.title}
            </h2>
            <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-slate-600 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1.5 dark:bg-slate-800">
                <UserCheck className="h-3.5 w-3.5 text-violet-500" />
                {video.uploader}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1.5 dark:bg-slate-800">
                <Clock className="h-3.5 w-3.5 text-blue-500" />
                {formatHMS(video.duration)} ({formatDurationHuman(video.duration)})
              </span>
            </div>
          </div>

          <div className="rounded-2xl border border-violet-500/20 bg-violet-500/5 p-3.5 text-xs text-slate-600 dark:text-slate-300">
            Detected{" "}
            <strong className="text-slate-900 dark:text-white">
              {video.qualities.length || 1} video quality
              {video.qualities.length === 1 ? "" : " options"}
            </strong>{" "}
            and{" "}
            <strong className="text-slate-900 dark:text-white">
              {video.audio_tracks.length} audio track
              {video.audio_tracks.length === 1 ? "" : "s"}
            </strong>{" "}
            for this video.
          </div>
        </div>
      </div>
    </section>
  );
}
