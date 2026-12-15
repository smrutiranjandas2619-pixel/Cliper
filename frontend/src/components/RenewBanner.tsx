import { AlertTriangle, RefreshCw } from "lucide-react";
import { useAuth } from "../context/AuthContext";

export function RenewBanner() {
  const { user, subscription, openPaywall } = useAuth();

  if (!user || !subscription || subscription.status !== "expired") {
    return null;
  }

  return (
    <div className="mx-auto max-w-6xl px-4 pt-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-5 py-4 text-sm">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" />
          <div>
            <p className="font-bold text-slate-900 dark:text-white">
              Your {subscription.plan_name || "Cliper"} plan has expired
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Your account and clip history are safe, but creating or downloading clips is paused until you renew.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => openPaywall(subscription.plan_id ?? undefined)}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-xl brand-gradient px-5 text-xs font-extrabold text-white shadow-sm hover:opacity-95"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Renew Plan</span>
        </button>
      </div>
    </div>
  );
}
