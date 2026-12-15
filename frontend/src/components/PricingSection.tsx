import { Link } from "react-router-dom";
import { CheckCircle2, ShieldCheck, Sparkles, Zap } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import type { Plan } from "../types/clip";

function formatPrice(plan: Plan, currency: "INR" | "USD"): string {
  return currency === "INR" ? `₹${plan.price_inr}` : `$${plan.price_usd.toFixed(2)}`;
}

function formatPerDay(plan: Plan, currency: "INR" | "USD"): string {
  if (currency === "INR") {
    const val = plan.per_day_inr;
    return Number.isInteger(val) ? `₹${val}` : `~₹${val.toFixed(1)}`;
  }
  return `~$${plan.per_day_usd.toFixed(2)}`;
}

export function PricingSection({
  onSelectPlan,
  compact = false,
}: {
  onSelectPlan?: (planId: string) => void;
  compact?: boolean;
}) {
  const { plans, currency, setCurrency, openPaywall, subscription } = useAuth();

  const handleChoose = (planId: string) => {
    if (onSelectPlan) {
      onSelectPlan(planId);
    } else {
      openPaywall(planId);
    }
  };

  return (
    <section
      id="pricing"
      className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-10 dark:border-slate-800 dark:bg-slate-900/70"
    >
      <div className="flex flex-col items-center justify-between gap-4 text-center sm:flex-row sm:text-left">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-violet-500/10 px-3 py-1 text-xs font-bold text-violet-700 dark:text-violet-300">
            <Sparkles className="h-3.5 w-3.5" />
            <span>Simple Paid Passes • Every Plan Unlocks All Features</span>
          </span>
          <h2 className="mt-2 text-2xl font-extrabold text-slate-900 sm:text-3xl dark:text-white">
            Choose Your Cliper Pass
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Start with the ₹49 1-Day Pass or save up to 95%/day on longer plans.{" "}
            {currency === "INR" ? "Prices inclusive of GST." : "International USD pricing."}
          </p>
        </div>

        {/* INR / USD Switcher */}
        <div className="inline-flex rounded-2xl border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-slate-950">
          {(["INR", "USD"] as const).map((curr) => (
            <button
              key={curr}
              type="button"
              onClick={() => setCurrency(curr)}
              className={`min-h-[38px] rounded-xl px-4 text-xs font-bold transition ${
                currency === curr
                  ? "brand-gradient text-white shadow-sm"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
              }`}
            >
              {curr === "INR" ? "INR (₹)" : "USD ($)"}
            </button>
          ))}
        </div>
      </div>

      {/* Plan Cards */}
      <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {plans.map((plan) => {
          const isPopular = plan.badge.toLowerCase().includes("popular");
          const isBest = plan.badge.toLowerCase().includes("best");
          const isTrialEntry = plan.duration_days === 1;

          return (
            <div
              key={plan.id}
              className={`relative flex flex-col justify-between rounded-2xl border p-4 transition ${
                isPopular
                  ? "border-violet-500 bg-violet-500/5 ring-2 ring-violet-500/25"
                  : isBest
                  ? "border-blue-500 bg-blue-500/5 ring-2 ring-blue-500/20"
                  : "border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/60"
              }`}
            >
              <div>
                <div className="min-h-[24px]">
                  {plan.badge ? (
                    <span
                      className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide ${
                        isPopular || isBest
                          ? "brand-gradient text-white"
                          : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                      }`}
                    >
                      {plan.badge}
                    </span>
                  ) : null}
                </div>

                <h3 className="mt-2 text-lg font-extrabold text-slate-900 dark:text-white">
                  {plan.name}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {plan.duration_days} {plan.duration_days === 1 ? "day" : "days"} full access
                </p>

                <div className="mt-4 flex items-baseline gap-1">
                  <span className="text-3xl font-extrabold text-slate-900 dark:text-white">
                    {formatPrice(plan, currency)}
                  </span>
                </div>
                <p className="mt-1 text-xs font-semibold text-slate-600 dark:text-slate-400">
                  {formatPerDay(plan, currency)} / day
                  {plan.savings_percent > 0 && (
                    <span className="ml-1.5 text-emerald-600 dark:text-emerald-400">
                      • Save {plan.savings_percent}%
                    </span>
                  )}
                </p>
              </div>

              <button
                type="button"
                onClick={() => handleChoose(plan.id)}
                className={`mt-5 min-h-[44px] w-full rounded-xl px-3 text-xs font-extrabold transition ${
                  isPopular || isBest || isTrialEntry
                    ? "brand-gradient text-white shadow-sm hover:opacity-95"
                    : "border border-slate-300 bg-white text-slate-900 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:hover:bg-slate-800"
                }`}
              >
                {subscription?.has_active_plan ? `Extend +${plan.duration_days}d` : `Get ${plan.name}`}
              </button>
            </div>
          );
        })}
      </div>

      {/* Included features strip */}
      <div className="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 rounded-2xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-xs font-semibold text-slate-700 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
        {[
          "Up to 4K Ultra HD",
          "All Audio Languages",
          "Multi-Clip Auto-Split",
          "Zero Watermarks",
          "Priority GPU Queue",
          `Fair-use: ${subscription?.daily_clip_limit ?? 100} clips/day`,
        ].map((feat) => (
          <span key={feat} className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
            <span>{feat}</span>
          </span>
        ))}
      </div>

      {/* Paid Durations Comparison Table (Replaces Free vs Paid) */}
      {!compact && plans.length > 0 && (
        <div className="mt-8 overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-100/80 text-xs font-bold uppercase text-slate-600 dark:bg-slate-950 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3">Plan</th>
                <th className="px-4 py-3">Duration</th>
                <th className="px-4 py-3">INR (incl. GST)</th>
                <th className="px-4 py-3">USD</th>
                <th className="px-4 py-3">Per-Day ({currency})</th>
                <th className="px-4 py-3">Savings vs 1-Day</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {plans.map((plan) => (
                <tr key={plan.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/30">
                  <td className="px-4 py-3 font-bold text-slate-900 dark:text-white">
                    {plan.name}
                    {plan.badge ? (
                      <span className="ml-2 rounded-full bg-violet-500/15 px-2 py-0.5 text-[10px] font-bold text-violet-600 dark:text-violet-300">
                        {plan.badge}
                      </span>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                    {plan.duration_days} {plan.duration_days === 1 ? "day" : "days"}
                  </td>
                  <td className="px-4 py-3 font-semibold">₹{plan.price_inr}</td>
                  <td className="px-4 py-3 font-semibold">${plan.price_usd.toFixed(2)}</td>
                  <td className="px-4 py-3 font-mono text-xs">{formatPerDay(plan, currency)}/day</td>
                  <td className="px-4 py-3">
                    {plan.savings_percent > 0 ? (
                      <span className="rounded-lg bg-emerald-500/15 px-2 py-1 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                        Save {plan.savings_percent}%
                      </span>
                    ) : (
                      <span className="text-xs text-slate-500">Entry pass</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Trust & 24h Refund Policy bar */}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-500/25 bg-emerald-500/5 px-4 py-3 text-xs text-slate-700 dark:text-slate-300">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-500" />
          <span>
            <strong>24-Hour Refund Guarantee:</strong> Full refund within 24 hours if no clip was downloaded.
            Buying a new pass while active automatically extends your end date.
          </span>
        </div>
        <Link
          to="/refund-policy"
          className="inline-flex items-center gap-1 font-bold text-violet-600 hover:underline dark:text-violet-400"
        >
          <Zap className="h-3.5 w-3.5" />
          Read Refund Policy
        </Link>
      </div>
    </section>
  );
}
