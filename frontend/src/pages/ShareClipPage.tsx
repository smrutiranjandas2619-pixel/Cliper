import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { AlertCircle, Crown, Loader2 } from "lucide-react";
import { ApiError, fetchJobStatus } from "../lib/api";
import type { JobStatusResponse } from "../types/clip";
import { ResultCard } from "../components/ResultCard";
import { ProgressCard } from "../components/ProgressCard";
import { useAuth } from "../context/AuthContext";

export function ShareClipPage() {
  const { jobId } = useParams<{ jobId: string }>();
  const { openPaywall } = useAuth();
  const [job, setJob] = useState<JobStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [needsSub, setNeedsSub] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!jobId) return;
    let active = true;

    const load = async () => {
      try {
        const res = await fetchJobStatus(jobId);
        if (active) setJob(res);
      } catch (err) {
        if (active) {
          if (err instanceof ApiError && err.status === 402) {
            setNeedsSub(true);
          }
          setError(err instanceof Error ? err.message : "Shared clip not found or expired.");
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    load();
    return () => {
      active = false;
    };
  }, [jobId]);

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      {loading && (
        <div className="flex items-center justify-center gap-2 py-20 text-sm font-semibold text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin text-violet-500" />
          <span>Loading clip...</span>
        </div>
      )}

      {error && (
        <div className="rounded-3xl border border-rose-500/30 bg-rose-500/10 p-8 text-center">
          <AlertCircle className="mx-auto h-10 w-10 text-rose-500" />
          <h1 className="mt-3 text-xl font-bold text-slate-900 dark:text-white">
            {needsSub ? "Active Pass Required" : "Clip Unavailable"}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{error}</p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            {needsSub && (
              <button
                type="button"
                onClick={() => openPaywall()}
                className="inline-flex min-h-[46px] items-center gap-2 rounded-2xl brand-gradient px-6 text-sm font-bold text-white"
              >
                <Crown className="h-4 w-4" />
                <span>Choose a Plan</span>
              </button>
            )}
            <Link
              to="/"
              className="inline-flex min-h-[46px] items-center justify-center rounded-2xl border border-slate-300 bg-white px-6 text-sm font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              Back to Home
            </Link>
          </div>
        </div>
      )}

      {job && job.status === "completed" && (
        <ResultCard job={job} onCreateAnother={() => (window.location.href = "/")} />
      )}

      {job && job.status !== "completed" && (
        <ProgressCard job={job} onReset={() => (window.location.href = "/")} />
      )}
    </div>
  );
}
