import { useState } from "react";
import { CheckSquare, Plus, RotateCcw, Scissors, Square, Trash2 } from "lucide-react";
import type { ClipSegment } from "../types/clip";
import { formatDurationHuman, formatHMS } from "../lib/time";

interface ClipSegmentListProps {
  segments: ClipSegment[];
  activeId: string;
  videoDuration: number;
  maxClips?: number;
  onSelect: (id: string) => void;
  onAdd: () => void;
  onRemove: (id: string) => void;
  onRename: (id: string, label: string) => void;
  onToggleSelected: (id: string) => void;
  onSelectAll: (selected: boolean) => void;
  onSelectFirstN?: (count: number) => void;
  onSplitByDuration: (seconds: number) => void;
  onResetSingle: () => void;
}

const DURATION_PRESETS = [15, 30, 45, 60, 90, 120];
const DISPLAY_PAGE_SIZE = 150;

export function ClipSegmentList({
  segments,
  activeId,
  videoDuration,
  maxClips = Number.POSITIVE_INFINITY,
  onSelect,
  onAdd,
  onRemove,
  onRename,
  onToggleSelected,
  onSelectAll,
  onSelectFirstN,
  onSplitByDuration,
  onResetSingle,
}: ClipSegmentListProps) {
  const [splitSeconds, setSplitSeconds] = useState<number>(30);
  const [visibleCount, setVisibleCount] = useState<number>(DISPLAY_PAGE_SIZE);
  const selectedCount = segments.filter((s) => s.selected !== false).length;
  const rawEstimated = Math.max(1, Math.ceil(videoDuration / Math.max(5, splitSeconds)));
  const estimatedCount = Number.isFinite(maxClips) ? Math.min(maxClips, rawEstimated) : rawEstimated;
  const activeIndex = segments.findIndex((s) => s.id === activeId);
  const effectiveVisibleCount = Math.min(
    segments.length,
    Math.max(visibleCount, activeIndex >= 0 ? activeIndex + 1 : 0)
  );
  const displayedSegments = segments.slice(0, effectiveVisibleCount);
  const remainingCount = segments.length - displayedSegments.length;

  return (
    <div className="space-y-4 border-t border-slate-200 pt-5 dark:border-slate-800">
      {/* Auto-Split Full Video by Duration */}
      <div className="rounded-2xl border border-violet-500/25 bg-violet-500/5 p-4 dark:bg-violet-500/10">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold text-slate-900 dark:text-white">
              Auto-Split Entire Video into Clips
            </h4>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Choose a clip duration to generate Clip 1, Clip 2, Clip 3… from start (00:00:00) to end ({formatHMS(videoDuration)})
            </p>
          </div>
          {segments.length > 1 && (
            <button
              type="button"
              onClick={onResetSingle}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset to 1 Clip
            </button>
          )}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          {DURATION_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => {
                setSplitSeconds(preset);
                onSplitByDuration(preset);
              }}
              className={`min-h-[40px] rounded-xl border px-3 text-xs font-bold transition ${
                splitSeconds === preset && segments.length > 1
                  ? "border-transparent brand-gradient text-white shadow-sm"
                  : "border-slate-300 bg-white text-slate-700 hover:border-violet-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
              }`}
            >
              {preset >= 60 && preset % 60 === 0 ? `${preset / 60}m` : `${preset}s`}
            </button>
          ))}

          <div className="flex items-center gap-2">
            <input
              type="number"
              min={5}
              max={600}
              value={splitSeconds}
              onChange={(e) => setSplitSeconds(Math.max(5, Math.min(600, Number(e.target.value) || 30)))}
              aria-label="Custom split duration in seconds"
              className="min-h-[40px] w-20 rounded-xl border border-slate-300 bg-white px-2.5 font-mono text-xs font-bold text-slate-900 outline-none focus:border-violet-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">sec</span>
          </div>

          <button
            type="button"
            onClick={() => onSplitByDuration(splitSeconds)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl brand-gradient px-4 text-xs font-extrabold text-white shadow-sm hover:opacity-95"
          >
            <Scissors className="h-3.5 w-3.5" />
            <span>Split All ({estimatedCount} clips)</span>
          </button>
        </div>
      </div>

      {/* Header & Batch Selection Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-bold text-slate-900 dark:text-white">
            Clips from this video ({selectedCount} selected of {segments.length})
          </h4>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Click a clip to adjust its handles on the timeline, or check the clips you want to export
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {segments.length > 1 && (
            <>
              <button
                type="button"
                onClick={() => onSelectAll(true)}
                className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <CheckSquare className="h-3.5 w-3.5 text-violet-500" />
                Select All
              </button>
              <button
                type="button"
                onClick={() => onSelectAll(false)}
                className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <Square className="h-3.5 w-3.5" />
                None
              </button>
              {segments.length > 20 && onSelectFirstN && (
                <button
                  type="button"
                  onClick={() => onSelectFirstN(20)}
                  className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 text-xs font-semibold text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"
                >
                  First 20
                </button>
              )}
            </>
          )}

          <button
            type="button"
            onClick={onAdd}
            disabled={Number.isFinite(maxClips) && segments.length >= maxClips}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-violet-500/40 bg-violet-500/10 px-3.5 text-xs font-bold text-violet-700 transition hover:bg-violet-500/20 disabled:cursor-not-allowed disabled:opacity-45 dark:text-violet-300"
          >
            <Plus className="h-4 w-4" />
            Add another clip
          </button>
        </div>
      </div>

      {/* Scrollable Clips Grid */}
      <div className="max-h-96 overflow-y-auto pr-1">
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {displayedSegments.map((seg) => {
            const isActive = seg.id === activeId;
            const isSelected = seg.selected !== false;
            const dur = Math.max(0, seg.end_seconds - seg.start_seconds);
            return (
              <div
                key={seg.id}
                onClick={() => onSelect(seg.id)}
                className={`cursor-pointer rounded-2xl border p-3 transition ${
                  isActive
                    ? "border-violet-500 bg-violet-50/70 ring-2 ring-violet-500/20 dark:bg-violet-500/10"
                    : isSelected
                    ? "border-slate-200 bg-slate-50/70 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950/60 dark:hover:border-slate-700"
                    : "border-slate-200/60 bg-slate-50/30 opacity-60 hover:opacity-90 dark:border-slate-800/60 dark:bg-slate-950/30"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onClick={(e) => e.stopPropagation()}
                    onChange={() => onToggleSelected(seg.id)}
                    aria-label={`Include ${seg.label}`}
                    className="h-4 w-4 shrink-0 rounded border-slate-300 text-violet-600 focus:ring-violet-500"
                  />
                  <input
                    type="text"
                    value={seg.label}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => onRename(seg.id, e.target.value)}
                    maxLength={40}
                    aria-label="Clip name"
                    className="min-w-0 flex-1 bg-transparent text-sm font-bold text-slate-900 outline-none focus:underline dark:text-white"
                  />
                  {segments.length > 1 && (
                    <button
                      type="button"
                      aria-label={`Remove ${seg.label}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemove(seg.id);
                      }}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-500/10 hover:text-rose-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                <p className="mt-1 pl-6 font-mono text-xs text-slate-600 dark:text-slate-400">
                  {formatHMS(seg.start_seconds)} → {formatHMS(seg.end_seconds)} ({formatDurationHuman(dur)})
                </p>
              </div>
            );
          })}
        </div>

        {remainingCount > 0 && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/70">
            <span className="text-slate-600 dark:text-slate-400">
              Showing {displayedSegments.length} of {segments.length} clips (all {selectedCount} selected will still export)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setVisibleCount(effectiveVisibleCount + DISPLAY_PAGE_SIZE)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                Show +{Math.min(DISPLAY_PAGE_SIZE, remainingCount)} more
              </button>
              <button
                type="button"
                onClick={() => setVisibleCount(segments.length)}
                className="rounded-lg border border-violet-500/40 bg-violet-500/10 px-2.5 py-1 font-semibold text-violet-700 hover:bg-violet-500/20 dark:text-violet-300"
              >
                Show all ({segments.length})
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
