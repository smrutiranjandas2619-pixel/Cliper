import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Crown, ExternalLink, Lock, LogIn, LogOut, Trash2, User, X } from "lucide-react";
import { useHistory } from "../context/HistoryContext";
import { useAuth } from "../context/AuthContext";
import { formatBytes, formatDurationHuman } from "../lib/time";
import { resolveMediaUrl } from "../lib/api";

export function HistoryDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { history, clearHistory } = useHistory();
  const { user, subscription, openAuthModal, openPaywall, handleLogout } = useAuth();
  const [confirmLogout, setConfirmLogout] = useState(false);

  useEffect(() => {
    if (!open || !user) {
      setConfirmLogout(false);
    }
  }, [open, user]);

  if (!open) return null;

  const canDownload = Boolean(subscription?.has_active_plan);

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/60 backdrop-blur-sm">
      <div className="flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-950">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">Account & Clip History</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {user
                ? subscription?.has_active_plan
                  ? `${subscription.plan_name} • ${subscription.days_remaining} day(s) remaining`
                  : subscription?.status === "expired"
                  ? "Plan expired — renew to download"
                  : "No active pass yet"
                : "Sign in to view your paid account & history"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close history"
            className="inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Account & Subscription Bar */}
        <div className="border-b border-slate-200 bg-slate-50 px-5 py-3.5 dark:border-slate-800 dark:bg-slate-900/60">
          {user ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full brand-gradient text-white">
                    <User className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">{user.name}</p>
                    <p className="truncate text-xs text-slate-500 dark:text-slate-400">{user.email}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setConfirmLogout(true)}
                  aria-label="Sign out"
                  aria-expanded={confirmLogout}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-600 hover:bg-slate-200/60 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign out
                </button>
              </div>

              {confirmLogout && (
                <div
                  role="alertdialog"
                  aria-label="Confirm sign out"
                  className="space-y-3 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3"
                >
                  <p className="text-xs font-normal leading-relaxed text-rose-600 dark:text-rose-400">
                    Signing out immediately invalidates your session token on this device and requires signing in again to clip or download.
                  </p>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmLogout(false)}
                      aria-label="Cancel sign out"
                      className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        setConfirmLogout(false);
                        await handleLogout();
                      }}
                      aria-label="Confirm sign out"
                      className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-rose-600 px-3 text-xs font-semibold text-white hover:bg-rose-700"
                    >
                      Confirm Sign Out
                    </button>
                  </div>
                </div>
              )}

              {!canDownload && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    openPaywall(subscription?.plan_id ?? undefined);
                  }}
                  className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl brand-gradient text-xs font-extrabold text-white"
                >
                  <Crown className="h-3.5 w-3.5" />
                  <span>{subscription?.status === "expired" ? "Renew Plan to Unlock Downloads" : "Choose a Plan"}</span>
                </button>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                onClose();
                openAuthModal();
              }}
              className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl brand-gradient px-3 text-xs font-extrabold text-white"
            >
              <LogIn className="h-3.5 w-3.5" />
              Sign In / Sign Up (Email or Google)
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {history.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 p-8 text-center dark:border-slate-800">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">No clips yet</p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Your generated clips will stay listed here even after your pass expires.
              </p>
            </div>
          ) : (
            history.map((item) => {
              const expiredFile = new Date(item.expiresAt).getTime() < Date.now();
              return (
                <div
                  key={item.jobId}
                  className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-900/60"
                >
                  <div className="flex gap-3">
                    <img
                      src={item.thumbnail}
                      alt={item.videoTitle}
                      className="h-14 w-24 shrink-0 rounded-lg object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 text-sm font-semibold text-slate-900 dark:text-white">
                        {item.videoTitle}
                      </p>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        {item.format.toUpperCase()} • {item.quality} • {item.results.length} clip
                        {item.results.length === 1 ? "" : "s"}
                      </p>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 pt-2.5 dark:border-slate-800">
                    {!canDownload ? (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          openPaywall(subscription?.plan_id ?? undefined);
                        }}
                        className="inline-flex items-center gap-1 text-xs font-bold text-amber-600 hover:underline dark:text-amber-400"
                      >
                        <Lock className="h-3.5 w-3.5" />
                        <span>Renew plan to download</span>
                      </button>
                    ) : expiredFile ? (
                      <span className="text-xs font-medium text-amber-600 dark:text-amber-400">
                        Temp file expired
                      </span>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {item.results[0] && (
                          <a
                            href={resolveMediaUrl(item.results[0].download_url)}
                            download={item.results[0].filename}
                            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg brand-gradient px-3 text-xs font-semibold text-white"
                          >
                            Download ({formatBytes(item.results[0].file_size_bytes)} •{" "}
                            {formatDurationHuman(item.results[0].duration_seconds)})
                          </a>
                        )}
                        <Link
                          to={`/share/${item.jobId}`}
                          onClick={onClose}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          Open
                        </Link>
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {history.length > 0 && !user && (
          <div className="border-t border-slate-200 p-4 dark:border-slate-800">
            <button
              type="button"
              onClick={clearHistory}
              className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50 text-xs font-semibold text-rose-600 hover:bg-rose-100 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-400"
            >
              <Trash2 className="h-4 w-4" />
              Clear Local History
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
