import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import {
  AlertCircle,
  Download,
  Film,
  Link2,
  Loader2,
  Play,
  Scissors,
  ShieldCheck,
  Sliders,
  Sparkles,
} from "lucide-react";
import { ApiError, createClipJob, fetchJobStatus, fetchMe, fetchVideoInfo } from "../lib/api";
import type {
  AspectRatio,
  ClipFormat,
  ClipSegment,
  JobStatusResponse,
  OverlayPosition,
  OverlaySize,
  OverlayStyle,
  VideoInfoResponse,
} from "../types/clip";
import { useI18n } from "../context/I18nContext";
import { useHistory } from "../context/HistoryContext";
import { useAuth } from "../context/AuthContext";
import { Hero3DBackdrop } from "../components/Hero3DBackdrop";
import { SupportedPlatformsStrip } from "../components/SupportedPlatformsStrip";
import { VideoPreview } from "../components/VideoPreview";
import { TimelineSlider } from "../components/TimelineSlider";
import { ClipSegmentList } from "../components/ClipSegmentList";
import { OptionsPanel } from "../components/OptionsPanel";
import { ProgressCard } from "../components/ProgressCard";
import { ResultCard } from "../components/ResultCard";
import { PricingSection } from "../components/PricingSection";

const DRAFT_KEY = "cliper_pending_draft";

function makeSegment(index: number, start: number, end: number): ClipSegment {
  return {
    id: `${Date.now()}_${index}_${Math.random().toString(36).slice(2, 6)}`,
    label: `Clip ${index}`,
    start_seconds: start,
    end_seconds: end,
    selected: true,
  };
}

interface HomePageProps {
  onReplayIntro?: () => void;
}

export function HomePage({ onReplayIntro }: HomePageProps) {
  const heroContainerRef = useRef<HTMLDivElement | null>(null);
  const { t } = useI18n();
  const { addHistoryEntry } = useHistory();
  const {
    subscription,
    openPaywall,
    openAuthModal,
    registerPendingClipCallback,
    refreshSession,
    clearAuthSession,
  } = useAuth();

  useGSAP(
    () => {
      const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      if (reduced) return;
      gsap.from(".hero-stagger", {
        y: 18,
        opacity: 0,
        duration: 0.65,
        stagger: 0.08,
        ease: "power3.out",
        clearProps: "transform",
      });
    },
    { scope: heroContainerRef }
  );

  const [urlInput, setUrlInput] = useState("");
  const [fetchingInfo, setFetchingInfo] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [videoInfo, setVideoInfo] = useState<VideoInfoResponse | null>(null);

  // Clip segments state
  const [segments, setSegments] = useState<ClipSegment[]>([]);
  const [activeSegmentId, setActiveSegmentId] = useState<string>("");

  // Export options state
  const [audioLanguage, setAudioLanguage] = useState("original");
  const [quality, setQuality] = useState("1080p");
  const [format, setFormat] = useState<ClipFormat>("mp4");
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>("original");
  const [overlayText, setOverlayText] = useState("");
  const [overlayPosition, setOverlayPosition] = useState<OverlayPosition>("bottom");
  const [overlayStyle, setOverlayStyle] = useState<OverlayStyle>("shadow");
  const [overlaySize, setOverlaySize] = useState<OverlaySize>("md");
  const [includeSubtitles, setIncludeSubtitles] = useState(false);
  const [subtitleLanguage, setSubtitleLanguage] = useState("en");
  const [confirmedRights, setConfirmedRights] = useState(false);

  // Job state
  const [submitting, setSubmitting] = useState(false);
  const [activeJob, setActiveJob] = useState<JobStatusResponse | null>(null);

  // Restore any saved draft if user navigated away/returned from checkout
  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return;
      const draft = JSON.parse(raw);
      if (draft.videoInfo && draft.segments?.length) {
        setUrlInput(draft.urlInput || draft.videoInfo.webpage_url || "");
        setVideoInfo(draft.videoInfo);
        setSegments(draft.segments);
        setActiveSegmentId(draft.segments[0].id);
        if (draft.audioLanguage) setAudioLanguage(draft.audioLanguage);
        if (draft.quality) setQuality(draft.quality);
        if (draft.format) setFormat(draft.format);
        if (draft.aspectRatio) setAspectRatio(draft.aspectRatio);
        if (draft.overlayText) setOverlayText(draft.overlayText);
        if (draft.overlayPosition) setOverlayPosition(draft.overlayPosition);
        if (draft.overlayStyle) setOverlayStyle(draft.overlayStyle);
        if (draft.overlaySize) setOverlaySize(draft.overlaySize);
        if (typeof draft.includeSubtitles === "boolean") setIncludeSubtitles(draft.includeSubtitles);
        if (draft.subtitleLanguage) setSubtitleLanguage(draft.subtitleLanguage);
        if (typeof draft.confirmedRights === "boolean") setConfirmedRights(draft.confirmedRights);
      }
    } catch {
      // ignore invalid draft
    }
  }, []);

  const handlePaymentRequired = useCallback(
    async (planId?: string) => {
      try {
        await fetchMe();
        openPaywall(planId);
      } catch (meErr) {
        if (meErr instanceof ApiError && meErr.status === 401) {
          clearAuthSession();
          setErrorMsg("Your session has expired. Please sign in again.");
          openAuthModal();
        } else {
          openPaywall(planId);
        }
      }
    },
    [clearAuthSession, openAuthModal, openPaywall]
  );

  // Poll job status while processing (keyed on job_id and status to prevent interval churn)
  const activeJobId = activeJob?.job_id ?? null;
  const activeJobStatus = activeJob?.status ?? null;
  useEffect(() => {
    if (!activeJobId) return;
    if (activeJobStatus === "completed" || activeJobStatus === "failed") {
      return;
    }

    let cancelled = false;
    let consecutive5xx = 0;
    const timer = window.setInterval(async () => {
      if (cancelled) return;
      try {
        const updated = await fetchJobStatus(activeJobId);
        if (cancelled) return;
        consecutive5xx = 0;
        setErrorMsg(null);
        setActiveJob(updated);
        if (updated.status === "completed" && videoInfo) {
          addHistoryEntry({
            jobId: updated.job_id,
            videoTitle: updated.video_title || videoInfo.title,
            videoId: videoInfo.video_id,
            thumbnail: videoInfo.thumbnail,
            format: (updated.format as ClipFormat) || format,
            quality: updated.quality || quality,
            createdAt: updated.created_at,
            expiresAt: updated.expires_at,
            results: updated.results,
            zipDownloadUrl: updated.zip_download_url,
          });
          refreshSession();
        }
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 401) {
          cancelled = true;
          window.clearInterval(timer);
          clearAuthSession();
          setErrorMsg(err.message || "Your session has expired. Please sign in again.");
          openAuthModal();
        } else if (err instanceof ApiError && err.status === 402) {
          cancelled = true;
          window.clearInterval(timer);
          await handlePaymentRequired();
        } else if (err instanceof ApiError && err.status === 404) {
          cancelled = true;
          window.clearInterval(timer);
          const restartMsg =
            "Clip job stopped because the server restarted (free-tier 512 MB memory limit exceeded). Export fewer clips at once (e.g. 10–25 clips), use 360p/480p, or keep Original aspect ratio.";
          setErrorMsg(restartMsg);
          setActiveJob((prev) =>
            prev
              ? {
                  ...prev,
                  status: "failed",
                  progress: 100,
                  error: restartMsg,
                  message: restartMsg,
                }
              : null
          );
        } else if (err instanceof ApiError && err.status >= 500) {
          consecutive5xx += 1;
          if (consecutive5xx >= 4) {
            cancelled = true;
            window.clearInterval(timer);
            const interruptMsg = `Server connection interrupted (${err.status}). Large or re-encoded multi-clip exports can exceed free-tier 512 MB memory—try 10–25 clips at a time, 360p/480p, or Original aspect ratio.`;
            setErrorMsg(interruptMsg);
            setActiveJob((prev) =>
              prev
                ? {
                    ...prev,
                    status: "failed",
                    progress: 100,
                    error: interruptMsg,
                    message: interruptMsg,
                  }
                : null
            );
          }
        } else {
          setErrorMsg(err instanceof Error ? err.message : "Failed to check clip progress.");
        }
      }
    }, 1200);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [
    activeJobId,
    activeJobStatus,
    videoInfo,
    format,
    quality,
    addHistoryEntry,
    handlePaymentRequired,
    openAuthModal,
    refreshSession,
    clearAuthSession,
  ]);

  const activeSegment = useMemo(
    () => segments.find((s) => s.id === activeSegmentId) ?? segments[0] ?? null,
    [segments, activeSegmentId]
  );

  const selectedSegments = useMemo(
    () => segments.filter((s) => s.selected !== false),
    [segments]
  );

  const selectedDurationSeconds = useMemo(
    () =>
      selectedSegments.reduce(
        (acc, seg) => acc + Math.max(0, seg.end_seconds - seg.start_seconds),
        0
      ),
    [selectedSegments]
  );

  const handleFetchVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim()) {
      setErrorMsg("Please paste a valid video link first.");
      return;
    }

    setErrorMsg(null);
    setFetchingInfo(true);
    setActiveJob(null);

    try {
      const info = await fetchVideoInfo(urlInput.trim());
      setVideoInfo(info);

      const defaultEnd = Math.min(info.duration, Math.max(5, Math.min(30, info.duration)));
      const firstSeg = makeSegment(1, 0, defaultEnd);
      setSegments([firstSeg]);
      setActiveSegmentId(firstSeg.id);

      const origTrack = info.audio_tracks.find((tr) => tr.is_original) ?? info.audio_tracks[0];
      setAudioLanguage(origTrack ? origTrack.language : "original");

      if (info.qualities.length > 0) {
        const preferred =
          info.duration > 3600
            ? info.qualities.find((q) => q.label === "720p") ??
              info.qualities.find((q) => q.label === "1080p") ??
              info.qualities[info.qualities.length - 1]
            : info.qualities.find((q) => q.label === "1080p") ??
              info.qualities.find((q) => q.label === "720p") ??
              info.qualities[info.qualities.length - 1];
        setQuality(preferred.label);
      }

      if (info.subtitles.length > 0) {
        setSubtitleLanguage(info.subtitles[0].code);
      }
      setIncludeSubtitles(false);
    } catch (err) {
      setVideoInfo(null);
      setErrorMsg(err instanceof Error ? err.message : "Could not fetch video info.");
    } finally {
      setFetchingInfo(false);
    }
  };

  const handleUpdateActiveRange = (start: number, end: number) => {
    if (!activeSegment) return;
    setSegments((prev) =>
      prev.map((seg) =>
        seg.id === activeSegment.id ? { ...seg, start_seconds: start, end_seconds: end } : seg
      )
    );
  };

  const handleAddSegment = () => {
    if (!videoInfo) return;
    const last = segments[segments.length - 1];
    const nextStart = last && last.end_seconds + 15 <= videoInfo.duration ? last.end_seconds : 0;
    const nextEnd = Math.min(videoInfo.duration, nextStart + 30);
    const created = makeSegment(segments.length + 1, nextStart, Math.max(nextStart + 1, nextEnd));
    setSegments((prev) => [...prev, created]);
    setActiveSegmentId(created.id);
  };

  const handleSplitByDuration = (chunkSeconds: number) => {
    if (!videoInfo) return;
    const step = Math.max(5, Math.min(600, Math.round(chunkSeconds)));
    const generated: ClipSegment[] = [];
    let cursor = 0;
    let idx = 1;
    while (cursor < videoInfo.duration) {
      const end = Math.min(videoInfo.duration, cursor + step);
      if (end > cursor) {
        generated.push(makeSegment(idx, cursor, end));
        idx += 1;
      }
      cursor = end;
    }
    if (generated.length > 0) {
      setSegments(generated);
      setActiveSegmentId(generated[0].id);
    }
  };

  const handleResetSingle = () => {
    if (!videoInfo) return;
    const defaultEnd = Math.min(videoInfo.duration, Math.max(5, Math.min(30, videoInfo.duration)));
    const firstSeg = makeSegment(1, 0, defaultEnd);
    setSegments([firstSeg]);
    setActiveSegmentId(firstSeg.id);
  };

  const handleToggleSelected = (id: string) => {
    setSegments((prev) =>
      prev.map((s) => (s.id === id ? { ...s, selected: s.selected === false } : s))
    );
  };

  const handleSelectAll = (selected: boolean) => {
    setSegments((prev) => prev.map((s) => ({ ...s, selected })));
  };

  const handleSelectFirstN = (count: number) => {
    setSegments((prev) => prev.map((s, index) => ({ ...s, selected: index < count })));
  };

  const handleRemoveSegment = (id: string) => {
    setSegments((prev) => {
      const next = prev.filter((s) => s.id !== id);
      if (id === activeSegmentId && next[0]) {
        setActiveSegmentId(next[0].id);
      }
      return next;
    });
  };

  const handleRenameSegment = (id: string, label: string) => {
    setSegments((prev) => prev.map((s) => (s.id === id ? { ...s, label } : s)));
  };

  const submitClipJobNow = useCallback(async () => {
    if (!videoInfo || selectedSegments.length === 0) return;
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const job = await createClipJob({
        url: videoInfo.webpage_url,
        segments: selectedSegments.map(({ label, start_seconds, end_seconds }) => ({
          label,
          start_seconds,
          end_seconds,
        })),
        audio_language: audioLanguage,
        quality,
        format,
        aspect_ratio: format === "mp3" ? "original" : aspectRatio,
        overlay_text: format === "mp3" || !overlayText.trim() ? null : overlayText.trim(),
        overlay_position: overlayPosition,
        overlay_style: overlayStyle,
        overlay_size: overlaySize,
        include_subtitles: includeSubtitles,
        subtitle_language: includeSubtitles ? subtitleLanguage : null,
        confirmed_rights: confirmedRights,
      });
      localStorage.removeItem(DRAFT_KEY);
      setActiveJob(job);
      refreshSession();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        clearAuthSession();
        setErrorMsg(err.message || "Your session has expired. Please sign in again.");
        openAuthModal();
      } else if (err instanceof ApiError && err.status === 402) {
        await handlePaymentRequired(subscription?.plan_id ?? undefined);
      } else {
        setErrorMsg(err instanceof Error ? err.message : "Failed to start clip job.");
      }
    } finally {
      setSubmitting(false);
    }
  }, [
    videoInfo,
    selectedSegments,
    audioLanguage,
    quality,
    format,
    aspectRatio,
    overlayText,
    overlayPosition,
    overlayStyle,
    overlaySize,
    includeSubtitles,
    subtitleLanguage,
    confirmedRights,
    handlePaymentRequired,
    openAuthModal,
    subscription,
    refreshSession,
    clearAuthSession,
  ]);

  const submitRef = useRef(submitClipJobNow);
  submitRef.current = submitClipJobNow;

  const handleCreateClipClick = async () => {
    if (!videoInfo || selectedSegments.length === 0) return;
    // Save pasted link & clip settings before paywall/checkout
    try {
      localStorage.setItem(
        DRAFT_KEY,
        JSON.stringify({
          urlInput,
          videoInfo,
          segments,
          audioLanguage,
          quality,
          format,
          aspectRatio,
          overlayText,
          overlayPosition,
          overlayStyle,
          overlaySize,
          includeSubtitles,
          subtitleLanguage,
          confirmedRights,
        })
      );
    } catch {
      // ignore storage errors
    }

    if (!subscription?.has_active_plan) {
      registerPendingClipCallback(async () => {
        await submitRef.current();
      });
      openPaywall(subscription?.plan_id ?? undefined);
      return;
    }

    await submitClipJobNow();
  };

  const handleCreateAnother = () => {
    setActiveJob(null);
    setErrorMsg(null);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-10 px-4 py-8 sm:px-6 sm:py-12">
      {/* Hero & URL Input */}
      <section
        ref={heroContainerRef}
        className="relative overflow-hidden rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-10 dark:border-slate-800 dark:bg-slate-900/70"
      >
        <Hero3DBackdrop />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 right-0 h-64 w-64 rounded-full bg-violet-600/15 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 left-0 h-64 w-64 rounded-full bg-blue-600/15 blur-3xl"
        />

        <div className="relative z-10 mx-auto max-w-3xl text-center">
          <div className="hero-stagger flex flex-wrap items-center justify-center gap-2">
            <div className="inline-flex items-center gap-2 rounded-full border border-violet-500/30 bg-violet-500/10 px-4 py-1.5 text-xs font-bold text-violet-700 dark:text-violet-300">
              <Sparkles className="h-3.5 w-3.5" />
              <span>4K Ready • Zero Watermarks • Passes from ₹49</span>
            </div>
            {onReplayIntro && (
              <button
                type="button"
                onClick={onReplayIntro}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-slate-300/80 bg-white/80 px-3.5 py-1.5 text-xs font-semibold text-slate-700 backdrop-blur-sm transition hover:border-violet-500/40 hover:text-violet-600 active:scale-95 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-violet-400/50 dark:hover:text-violet-300"
              >
                <Play className="h-3 w-3 fill-current text-violet-500" />
                <span>Replay 3D Intro</span>
              </button>
            )}
          </div>

          <h1 className="hero-stagger mt-4 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-5xl dark:text-white">
            <span className="brand-gradient-text">{t("heroTitle")}</span>
          </h1>

          <p className="hero-stagger mx-auto mt-3 max-w-2xl text-sm leading-relaxed text-slate-600 sm:text-base dark:text-slate-300">
            {t("heroSubtitle")}
          </p>

          <form onSubmit={handleFetchVideo} className="hero-stagger mt-7 flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Link2 className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
              <input
                type="url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder={t("inputPlaceholder")}
                aria-label="Paste video link"
                className="min-h-[56px] w-full rounded-2xl border border-slate-300 bg-slate-50 pl-12 pr-4 text-base text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-violet-500 focus:ring-4 focus:ring-violet-500/15 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>

            <button
              type="submit"
              disabled={fetchingInfo}
              className="inline-flex min-h-[56px] items-center justify-center gap-2 rounded-2xl brand-gradient px-7 text-base font-extrabold text-white shadow-lg shadow-violet-600/25 transition hover:opacity-95 active:scale-[0.99] disabled:opacity-60"
            >
              {fetchingInfo ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" />
                  <span>{t("fetchingBtn")}</span>
                </>
              ) : (
                <>
                  <Scissors className="h-5 w-5" />
                  <span>{t("fetchBtn")}</span>
                </>
              )}
            </button>
          </form>

          <p className="mt-4 inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-500" />
            <span>{t("legalNotice")}</span>
          </p>

          <SupportedPlatformsStrip />
        </div>
      </section>

      {/* Clear Error Alert */}
      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm font-medium text-rose-700 dark:text-rose-300"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="flex-1">{errorMsg}</div>
        </div>
      )}

      {/* Stage: Result Screen */}
      {activeJob && activeJob.status === "completed" && (
        <ResultCard job={activeJob} onCreateAnother={handleCreateAnother} />
      )}

      {/* Stage: Progress Bar */}
      {activeJob && activeJob.status !== "completed" && (
        <ProgressCard job={activeJob} onReset={handleCreateAnother} />
      )}

      {/* Stage: Editor Workspace */}
      {videoInfo && !activeJob && activeSegment && (
        <div className="space-y-6">
          <VideoPreview
            video={videoInfo}
            activeStart={activeSegment.start_seconds}
            activeEnd={activeSegment.end_seconds}
          />

          <section className="space-y-6 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-900/70">
            <TimelineSlider
              duration={videoInfo.duration}
              startSeconds={activeSegment.start_seconds}
              endSeconds={activeSegment.end_seconds}
              onChange={handleUpdateActiveRange}
            />

            <ClipSegmentList
              segments={segments}
              activeId={activeSegment.id}
              videoDuration={videoInfo.duration}
              onSelect={setActiveSegmentId}
              onAdd={handleAddSegment}
              onRemove={handleRemoveSegment}
              onRename={handleRenameSegment}
              onToggleSelected={handleToggleSelected}
              onSelectAll={handleSelectAll}
              onSelectFirstN={handleSelectFirstN}
              onSplitByDuration={handleSplitByDuration}
              onResetSingle={handleResetSingle}
            />
          </section>

          <OptionsPanel
            video={videoInfo}
            audioLanguage={audioLanguage}
            setAudioLanguage={setAudioLanguage}
            quality={quality}
            setQuality={setQuality}
            format={format}
            setFormat={setFormat}
            aspectRatio={aspectRatio}
            setAspectRatio={setAspectRatio}
            overlayText={overlayText}
            setOverlayText={setOverlayText}
            overlayPosition={overlayPosition}
            setOverlayPosition={setOverlayPosition}
            overlayStyle={overlayStyle}
            setOverlayStyle={setOverlayStyle}
            overlaySize={overlaySize}
            setOverlaySize={setOverlaySize}
            includeSubtitles={includeSubtitles}
            setIncludeSubtitles={setIncludeSubtitles}
            subtitleLanguage={subtitleLanguage}
            setSubtitleLanguage={setSubtitleLanguage}
            confirmedRights={confirmedRights}
            setConfirmedRights={setConfirmedRights}
            clipCount={selectedSegments.length}
            selectedDurationSeconds={selectedDurationSeconds}
            submitting={submitting}
            onSubmit={handleCreateClipClick}
          />
        </div>
      )}

      {/* Sample Outputs Showcase + How It Works + Pricing (Landing Page Sections) */}
      {!activeJob && (
        <>
          {/* Sample Outputs Showcase for Conversion Trust */}
          <section className="space-y-5">
            <div className="text-center">
              <h2 className="text-2xl font-extrabold text-slate-900 dark:text-white">
                Clean Studio-Grade Output Samples
              </h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                Preview what every paid Cliper pass delivers — crisp framing, exact audio tracks, zero watermarks.
              </p>
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              {[
                {
                  badge: "1080p / 4K MP4",
                  title: "Zero-Watermark Widescreen Cut",
                  meta: "Stream-copy speed • 00:01:15 – 00:02:00 • 14.8 MB",
                  desc: "Original resolution & crisp AAC audio preserved with frame-accurate start and end handles.",
                },
                {
                  badge: "9:16 Shorts & Reels",
                  title: "Vertical Auto-Crop + Caption Hook",
                  meta: "GPU accelerated • Custom top/bottom text • 18.2 MB",
                  desc: "Center-cropped to 9:16 portrait with optional custom text overlay and downloadable .srt subtitles.",
                },
                {
                  badge: "Multi-Clip Batch .ZIP",
                  title: "Full-Video Auto-Split",
                  meta: "45s segments • Clip 1 to Clip 60 • 1-Click ZIP",
                  desc: "Split a full podcast or tutorial into sequential 30s/45s/60s clips and download all in one ZIP.",
                },
              ].map((sample) => (
                <div
                  key={sample.title}
                  className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900/70"
                >
                  <div className="flex items-center justify-between">
                    <span className="rounded-full brand-gradient px-3 py-1 text-[11px] font-extrabold text-white">
                      {sample.badge}
                    </span>
                    <Film className="h-4 w-4 text-violet-500" />
                  </div>
                  <h3 className="mt-3 text-base font-bold text-slate-900 dark:text-white">
                    {sample.title}
                  </h3>
                  <p className="mt-1 font-mono text-[11px] text-violet-600 dark:text-violet-400">
                    {sample.meta}
                  </p>
                  <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {sample.desc}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* How It Works */}
          <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 dark:border-slate-800 dark:bg-slate-900/70">
            <h2 className="text-center text-2xl font-extrabold text-slate-900 dark:text-white">
              How Cliper Works
            </h2>
            <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[
                {
                  icon: Link2,
                  title: "1. Paste Link & Preview",
                  desc: "Paste any authorized YouTube, Twitch, Kick, Google Drive, or web video link to preview before paying.",
                },
                {
                  icon: Scissors,
                  title: "2. Trim or Auto-Split",
                  desc: "Drag handles, enter HH:MM:SS timestamps, or split the entire video into 30s/45s/60s clips.",
                },
                {
                  icon: Sliders,
                  title: "3. Activate a Pass",
                  desc: "Pick any pass starting at ₹49 ($0.99), sign in via email or Google, and unlock instant processing.",
                },
                {
                  icon: Download,
                  title: "4. Download Clean Clips",
                  desc: "Download individual MP4/WebM/MP3 clips or a single .ZIP archive with zero watermarks.",
                },
              ].map((step) => {
                const Icon = step.icon;
                return (
                  <div
                    key={step.title}
                    className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/60"
                  >
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl brand-gradient text-white">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="mt-3 text-sm font-bold text-slate-900 dark:text-white">
                      {step.title}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      {step.desc}
                    </p>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Pricing Section */}
          <PricingSection />
        </>
      )}
    </div>
  );
}
