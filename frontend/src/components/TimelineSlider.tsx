import React, { useEffect, useRef, useState } from "react";
import { Scissors } from "lucide-react";
import { formatDurationHuman, formatHMS, parseHMS } from "../lib/time";

interface TimelineSliderProps {
  duration: number;
  startSeconds: number;
  endSeconds: number;
  onChange: (start: number, end: number) => void;
}

export function TimelineSlider({
  duration,
  startSeconds,
  endSeconds,
  onChange,
}: TimelineSliderProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState<"start" | "end" | null>(null);
  const [startInput, setStartInput] = useState(() => formatHMS(startSeconds));
  const [endInput, setEndInput] = useState(() => formatHMS(endSeconds));
  const [timeError, setTimeError] = useState<string | null>(null);

  useEffect(() => {
    setStartInput(formatHMS(startSeconds));
  }, [startSeconds]);

  useEffect(() => {
    setEndInput(formatHMS(endSeconds));
  }, [endSeconds]);

  const minGap = 1;
  const safeDuration = Math.max(1, duration);
  const startPct = Math.min(100, Math.max(0, (startSeconds / safeDuration) * 100));
  const endPct = Math.min(100, Math.max(0, (endSeconds / safeDuration) * 100));
  const clipLength = Math.max(0, endSeconds - startSeconds);

  const clientXToSeconds = (clientX: number) => {
    const el = trackRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    return Math.round(ratio * safeDuration);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (!dragging) return;
    const sec = clientXToSeconds(e.clientX);
    if (dragging === "start") {
      const nextStart = Math.min(sec, endSeconds - minGap);
      onChange(Math.max(0, nextStart), endSeconds);
    } else {
      const nextEnd = Math.max(sec, startSeconds + minGap);
      onChange(startSeconds, Math.min(safeDuration, nextEnd));
    }
  };

  const commitStartInput = () => {
    const parsed = parseHMS(startInput);
    if (parsed === null || parsed < 0 || parsed >= endSeconds) {
      setTimeError("Start time must be a valid HH:MM:SS earlier than End time.");
      setStartInput(formatHMS(startSeconds));
      return;
    }
    setTimeError(null);
    onChange(parsed, endSeconds);
  };

  const commitEndInput = () => {
    const parsed = parseHMS(endInput);
    if (parsed === null || parsed <= startSeconds || parsed > safeDuration) {
      setTimeError(
        `End time must be between ${formatHMS(startSeconds + 1)} and ${formatHMS(safeDuration)}.`
      );
      setEndInput(formatHMS(endSeconds));
      return;
    }
    setTimeError(null);
    onChange(startSeconds, parsed);
  };

  return (
    <div className="space-y-5">
      {/* Header + Live Clip Length Display */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">Trim Timeline</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Drag the purple & blue handles or enter exact HH:MM:SS timestamps
          </p>
        </div>
        <div className="inline-flex items-center gap-2 rounded-2xl brand-gradient px-4 py-2 text-sm font-bold text-white shadow-sm">
          <Scissors className="h-4 w-4" />
          <span>
            Clip Length: {formatHMS(clipLength)} ({formatDurationHuman(clipLength)})
          </span>
        </div>
      </div>

      {/* Interactive Dual-Handle Timeline */}
      <div className="no-select pt-3 pb-2">
        <div
          ref={trackRef}
          onPointerMove={handlePointerMove}
          onPointerUp={() => setDragging(null)}
          onPointerCancel={() => setDragging(null)}
          className="relative flex h-12 touch-none items-center rounded-2xl bg-slate-100 px-2 dark:bg-slate-800/80"
        >
          {/* Base rail */}
          <div className="relative h-3 w-full rounded-full bg-slate-300 dark:bg-slate-700">
            {/* Selected range bar */}
            <div
              className="absolute top-0 h-full rounded-full brand-gradient"
              style={{
                left: `${startPct}%`,
                width: `${Math.max(0.5, endPct - startPct)}%`,
              }}
            />
          </div>

          {/* Start Handle (Large mobile tap target) */}
          <button
            type="button"
            role="slider"
            aria-label="Clip start time"
            aria-valuemin={0}
            aria-valuemax={endSeconds - minGap}
            aria-valuenow={startSeconds}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              setDragging("start");
            }}
            onPointerMove={handlePointerMove}
            onPointerUp={() => setDragging(null)}
            style={{ left: `calc(${startPct}% - 20px)` }}
            className="absolute top-1/2 flex h-10 w-10 -translate-y-1/2 cursor-ew-resize items-center justify-center rounded-full border-2 border-white bg-violet-600 text-white shadow-lg ring-4 ring-violet-500/20 transition-transform active:scale-110"
          >
            <span className="h-3.5 w-0.5 rounded-full bg-white" />
          </button>

          {/* End Handle (Large mobile tap target) */}
          <button
            type="button"
            role="slider"
            aria-label="Clip end time"
            aria-valuemin={startSeconds + minGap}
            aria-valuemax={safeDuration}
            aria-valuenow={endSeconds}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              setDragging("end");
            }}
            onPointerMove={handlePointerMove}
            onPointerUp={() => setDragging(null)}
            style={{ left: `calc(${endPct}% - 20px)` }}
            className="absolute top-1/2 flex h-10 w-10 -translate-y-1/2 cursor-ew-resize items-center justify-center rounded-full border-2 border-white bg-blue-600 text-white shadow-lg ring-4 ring-blue-500/20 transition-transform active:scale-110"
          >
            <span className="h-3.5 w-0.5 rounded-full bg-white" />
          </button>
        </div>

        <div className="mt-1.5 flex justify-between font-mono text-[11px] text-slate-500 dark:text-slate-400">
          <span>00:00:00</span>
          <span>{formatHMS(Math.floor(safeDuration / 2))}</span>
          <span>{formatHMS(safeDuration)}</span>
        </div>
      </div>

      {/* Manual HH:MM:SS Inputs */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor="clip-start-input"
            className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400"
          >
            Start Time (HH:MM:SS)
          </label>
          <input
            id="clip-start-input"
            type="text"
            value={startInput}
            onChange={(e) => setStartInput(e.target.value)}
            onBlur={commitStartInput}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commitStartInput();
              }
            }}
            className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-slate-50 px-4 font-mono text-base font-semibold text-slate-900 outline-none transition focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
          />
        </div>

        <div>
          <label
            htmlFor="clip-end-input"
            className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400"
          >
            End Time (HH:MM:SS)
          </label>
          <input
            id="clip-end-input"
            type="text"
            value={endInput}
            onChange={(e) => setEndInput(e.target.value)}
            onBlur={commitEndInput}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commitEndInput();
              }
            }}
            className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-slate-50 px-4 font-mono text-base font-semibold text-slate-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
          />
        </div>
      </div>

      {timeError && (
        <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs font-medium text-rose-600 dark:text-rose-400">
          {timeError}
        </p>
      )}
    </div>
  );
}
