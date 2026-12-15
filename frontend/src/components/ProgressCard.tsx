import { CheckCircle2, Loader2, XCircle } from "lucide-react";
import type { JobStatusResponse } from "../types/clip";

const STAGES = [
  { key: "fetching", label: "Fetching" },
  { key: "trimming", label: "Trimming" },
  { key: "encoding", label: "Encoding" },
] as const;

const STAGE_ORDER: Record<string, number> = {
  queued: 0,
  fetching: 1,
  trimming: 2,
  encoding: 3,
  completed: 4,
  failed: -1,
};

export function ProgressCard({ job, onReset }: { job: JobStatusResponse; onReset: () => void }) {
  const currentIdx = STAGE_ORDER[job.status] ?? 0;

  return (
    <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 dark:border-slate-800 dark:bg-slate-900/75">
      <div className="mx-auto max-w-xl space-y-6 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl brand-gradient text-white shadow-lg shadow-violet-600/20">
          {job.status === "failed" ? (
            <XCircle className="h-7 w-7" />
          ) : (
            <Loader2 className="h-7 w-7 animate-spin" />
          )}
        </div>

        <div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
            {job.status === "failed" ? "Clip Processing Failed" : "Crafting Your Clean Clip"}
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{job.message}</p>
        </div>

        {/* Progress Bar */}
        <div className="space-y-2 text-left">
          <div className="flex justify-between text-xs font-bold text-slate-600 dark:text-slate-400">
            <span className="uppercase tracking-wide">{job.status}</span>
            <span>{job.progress}%</span>
          </div>
          <div className="h-3.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                job.status === "failed" ? "bg-rose-500" : "brand-gradient"
              }`}
              style={{ width: `${job.progress}%` }}
            />
          </div>
        </div>

        {/* 3-Stage Stepper */}
        <div className="grid grid-cols-3 gap-3 pt-2">
          {STAGES.map((stage, idx) => {
            const stageNum = idx + 1;
            const done = currentIdx > stageNum;
            const active = currentIdx === stageNum;
            return (
              <div
                key={stage.key}
                className={`flex flex-col items-center gap-1.5 rounded-2xl border p-3 text-xs font-semibold ${
                  active
                    ? "border-violet-500 bg-violet-500/10 text-violet-700 dark:text-violet-300"
                    : done
                    ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                    : "border-slate-200 bg-slate-50 text-slate-400 dark:border-slate-800 dark:bg-slate-950/60"
                }`}
              >
                {done ? (
                  <CheckCircle2 className="h-4 w-4" />
                ) : active ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <span className="h-4 w-4 rounded-full border border-current opacity-50" />
                )}
                <span>{stage.label}</span>
              </div>
            );
          })}
        </div>

        {job.status === "failed" && (
          <div className="pt-2">
            <button
              type="button"
              onClick={onReset}
              className="min-h-[48px] rounded-xl brand-gradient px-6 text-sm font-bold text-white"
            >
              Try Again
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
