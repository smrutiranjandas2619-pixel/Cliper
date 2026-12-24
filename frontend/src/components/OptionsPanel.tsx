import { Lock, Scissors, ShieldAlert, Subtitles, Type } from "lucide-react";
import type {
  AspectRatio,
  ClipFormat,
  OverlayPosition,
  OverlaySize,
  OverlayStyle,
  VideoInfoResponse,
} from "../types/clip";
import { useI18n } from "../context/I18nContext";
import { useAuth } from "../context/AuthContext";

interface OptionsPanelProps {
  video: VideoInfoResponse;
  audioLanguage: string;
  setAudioLanguage: (val: string) => void;
  quality: string;
  setQuality: (val: string) => void;
  format: ClipFormat;
  setFormat: (val: ClipFormat) => void;
  aspectRatio: AspectRatio;
  setAspectRatio: (val: AspectRatio) => void;
  overlayText: string;
  setOverlayText: (val: string) => void;
  overlayPosition: OverlayPosition;
  setOverlayPosition: (val: OverlayPosition) => void;
  overlayStyle: OverlayStyle;
  setOverlayStyle: (val: OverlayStyle) => void;
  overlaySize: OverlaySize;
  setOverlaySize: (val: OverlaySize) => void;
  includeSubtitles: boolean;
  setIncludeSubtitles: (val: boolean) => void;
  subtitleLanguage: string;
  setSubtitleLanguage: (val: string) => void;
  confirmedRights: boolean;
  setConfirmedRights: (val: boolean) => void;
  clipCount: number;
  selectedDurationSeconds?: number;
  submitting: boolean;
  onSubmit: () => void;
}

const ASPECT_OPTIONS: { value: AspectRatio; label: string; hint: string }[] = [
  { value: "original", label: "Original", hint: "Keep source frame" },
  { value: "9:16", label: "9:16", hint: "Shorts / Reels" },
  { value: "1:1", label: "1:1", hint: "Square feed" },
  { value: "16:9", label: "16:9", hint: "Widescreen" },
];

export function OptionsPanel({
  video,
  audioLanguage,
  setAudioLanguage,
  quality,
  setQuality,
  format,
  setFormat,
  aspectRatio,
  setAspectRatio,
  overlayText,
  setOverlayText,
  overlayPosition,
  setOverlayPosition,
  overlayStyle,
  setOverlayStyle,
  overlaySize,
  setOverlaySize,
  includeSubtitles,
  setIncludeSubtitles,
  subtitleLanguage,
  setSubtitleLanguage,
  confirmedRights,
  setConfirmedRights,
  clipCount,
  selectedDurationSeconds = 0,
  submitting,
  onSubmit,
}: OptionsPanelProps) {
  const { t } = useI18n();
  const { subscription } = useAuth();
  const isAudioOnly = format === "mp3";
  const hasActivePass = Boolean(subscription?.has_active_plan);

  return (
    <section className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-900/70">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">Export Options</h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            All paid plans include up to 4K, all audio tracks, multi-clip, and zero watermarks.
          </p>
        </div>
        {hasActivePass && subscription && (
          <span className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
            Today&apos;s Fair-Use: {subscription.clips_used_today} / {subscription.daily_clip_limit} clips
          </span>
        )}
      </div>

      <div className="mt-5 grid gap-5 md:grid-cols-2">
        {/* Audio Language */}
        <div>
          <label
            htmlFor="audio-lang-select"
            className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400"
          >
            Audio Language Track
          </label>
          <select
            id="audio-lang-select"
            value={audioLanguage}
            onChange={(e) => setAudioLanguage(e.target.value)}
            className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 text-sm font-medium text-slate-900 outline-none focus:border-violet-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
          >
            {video.audio_tracks.map((track) => (
              <option key={track.id} value={track.language}>
                {track.label}
              </option>
            ))}
          </select>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            Multi-language audio appears only if the creator uploaded dubbed tracks.
          </p>
        </div>

        {/* Format */}
        <div>
          <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
            Output Format
          </span>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { value: "mp4", label: "MP4" },
                { value: "webm", label: "WebM" },
                { value: "mp3", label: "MP3 Audio" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setFormat(opt.value)}
                className={`min-h-[48px] rounded-xl border px-3 text-sm font-bold transition ${
                  format === opt.value
                    ? "border-transparent brand-gradient text-white shadow-sm"
                    : "border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Video Quality (Only available qualities) */}
        <div className={isAudioOnly ? "opacity-50" : ""}>
          <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
            Video Quality {isAudioOnly ? "(N/A for MP3)" : ""}
          </span>
          {video.qualities.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {video.qualities.map((q) => (
                <button
                  key={q.label}
                  type="button"
                  disabled={isAudioOnly}
                  onClick={() => setQuality(q.label)}
                  className={`min-h-[44px] rounded-xl border px-3.5 text-sm font-bold transition ${
                    quality === q.label && !isAudioOnly
                      ? "border-transparent brand-gradient text-white shadow-sm"
                      : "border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
                  }`}
                >
                  {q.label}
                  {q.has_60fps ? <span className="ml-1 text-[10px] opacity-80">60fps</span> : null}
                </button>
              ))}
            </div>
          ) : (
            <p className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950">
              Best available source stream will be used.
            </p>
          )}
        </div>

        {/* Aspect Ratio */}
        <div className={isAudioOnly ? "opacity-50" : ""}>
          <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
            Aspect Ratio (Optional)
          </span>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {ASPECT_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                disabled={isAudioOnly}
                onClick={() => setAspectRatio(opt.value)}
                className={`min-h-[48px] rounded-xl border px-2 py-1.5 text-center transition ${
                  aspectRatio === opt.value && !isAudioOnly
                    ? "border-transparent brand-gradient text-white shadow-sm"
                    : "border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
                }`}
              >
                <div className="text-xs font-bold">{opt.label}</div>
                <div className="text-[10px] opacity-80">{opt.hint}</div>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Optional Custom Text Overlay */}
      <div
        className={`mt-5 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/60 ${
          isAudioOnly ? "opacity-50" : ""
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor="overlay-text-input"
            className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-700 dark:text-slate-300"
          >
            <Type className="h-4 w-4 text-violet-500" />
            <span>Add Text on Clip (Optional) {isAudioOnly ? "— N/A for MP3" : ""}</span>
          </label>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Leave blank for clean video with no text
          </span>
        </div>

        <input
          id="overlay-text-input"
          type="text"
          maxLength={120}
          disabled={isAudioOnly}
          value={overlayText}
          onChange={(e) => setOverlayText(e.target.value)}
          placeholder="Optional text to burn onto your clip (e.g. Part 1, Watch till end...)"
          className="mt-2.5 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 outline-none focus:border-violet-500 disabled:cursor-not-allowed dark:border-slate-700 dark:bg-slate-900 dark:text-white"
        />

        {overlayText.trim() && !isAudioOnly && (
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <div>
              <span className="mb-1 block text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                Position
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {(["top", "center", "bottom"] as const).map((pos) => (
                  <button
                    key={pos}
                    type="button"
                    onClick={() => setOverlayPosition(pos)}
                    className={`min-h-[36px] rounded-lg border text-xs font-semibold capitalize ${
                      overlayPosition === pos
                        ? "border-transparent brand-gradient text-white"
                        : "border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                    }`}
                  >
                    {pos}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="mb-1 block text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                Text Size
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { val: "sm", label: "Small" },
                    { val: "md", label: "Medium" },
                    { val: "lg", label: "Large" },
                  ] as const
                ).map((sz) => (
                  <button
                    key={sz.val}
                    type="button"
                    onClick={() => setOverlaySize(sz.val)}
                    className={`min-h-[36px] rounded-lg border text-xs font-semibold ${
                      overlaySize === sz.val
                        ? "border-transparent brand-gradient text-white"
                        : "border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                    }`}
                  >
                    {sz.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="mb-1 block text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                Style
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { val: "shadow", label: "White" },
                    { val: "box", label: "Dark Box" },
                    { val: "yellow", label: "Yellow" },
                  ] as const
                ).map((st) => (
                  <button
                    key={st.val}
                    type="button"
                    onClick={() => setOverlayStyle(st.val)}
                    className={`min-h-[36px] rounded-lg border text-xs font-semibold ${
                      overlayStyle === st.val
                        ? "border-transparent brand-gradient text-white"
                        : "border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Optional Auto-Caption / Subtitle download */}
      {video.subtitles.length > 0 && (
        <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex min-h-[38px] cursor-pointer items-center gap-2.5 text-sm font-medium text-slate-800 dark:text-slate-200">
              <input
                type="checkbox"
                checked={includeSubtitles}
                onChange={(e) => setIncludeSubtitles(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-violet-600 focus:ring-violet-500"
              />
              <Subtitles className="h-4 w-4 text-violet-500" />
              <span>Include downloadable subtitles / auto-captions (.srt)</span>
            </label>

            {includeSubtitles && (
              <select
                value={subtitleLanguage}
                onChange={(e) => setSubtitleLanguage(e.target.value)}
                aria-label="Subtitle language"
                className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-medium dark:border-slate-700 dark:bg-slate-900"
              >
                {video.subtitles.map((sub) => (
                  <option key={sub.code} value={sub.code}>
                    {sub.label}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>
      )}

      {/* Rights Confirmation + Submit */}
      <div className="mt-5 space-y-4 border-t border-slate-200 pt-5 dark:border-slate-800">
        <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-amber-500/25 bg-amber-500/5 p-3.5 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
          <input
            type="checkbox"
            checked={confirmedRights}
            onChange={(e) => setConfirmedRights(e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-violet-600 focus:ring-violet-500"
          />
          <span className="flex items-start gap-2">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
            <span>{t("rightsConfirm")}</span>
          </span>
        </label>

        <div className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50/70 px-4 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/60">
          {isAudioOnly || (aspectRatio === "original" && !overlayText.trim()) ? (
            <span className="font-semibold text-emerald-700 dark:text-emerald-300">
              ⚡ Fast Mode active — zero video re-encoding when source matches
            </span>
          ) : (
            <span className="font-semibold text-violet-700 dark:text-violet-300">
              🎨 Parallel GPU Encode Mode — applying aspect ratio crop / custom text
            </span>
          )}
        </div>

        {(clipCount > 35 || selectedDurationSeconds > 2400) && (
          <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs leading-relaxed text-amber-800 dark:text-amber-200">
            <strong>Large batch warning:</strong> You selected {clipCount} clips (
            {Math.round(selectedDurationSeconds / 60)} min total
            {!isAudioOnly && (aspectRatio !== "original" || overlayText.trim())
              ? ` + ${aspectRatio} re-encoding`
              : ""}
            ). Exporting more than ~30 min at once can exceed the server&apos;s 512 MB free-tier memory. For best reliability, click{" "}
            <strong>First 20</strong> above or export 10–25 clips per batch.
          </div>
        )}

        <button
          type="button"
          disabled={submitting || clipCount === 0 || !confirmedRights}
          onClick={onSubmit}
          className="flex min-h-[54px] w-full items-center justify-center gap-2.5 rounded-2xl brand-gradient px-6 text-base font-extrabold text-white shadow-lg shadow-violet-600/25 transition hover:opacity-95 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {hasActivePass ? <Scissors className="h-5 w-5" /> : <Lock className="h-5 w-5" />}
          <span>
            {submitting
              ? "Starting Clip Job..."
              : clipCount === 0
              ? "Select at least 1 clip above"
              : clipCount > 1
              ? `${t("createClipBtn")} (${clipCount} clips)`
              : t("createClipBtn")}
          </span>
        </button>
      </div>
    </section>
  );
}
