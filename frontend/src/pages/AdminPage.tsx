import React, { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Save, Shield, Users } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { fetchAdminOverview, updateAdminPlan, updateAdminSettings } from "../lib/api";
import type { AdminOverview, Plan } from "../types/clip";

export function AdminPage() {
  const { user, openAuthModal, refreshPlans, refreshSession } = useAuth();
  const [data, setData] = useState<AdminOverview | null>(null);
  const [plansDraft, setPlansDraft] = useState<Plan[]>([]);
  const [dailyLimit, setDailyLimit] = useState(100);
  const [maxDuration, setMaxDuration] = useState(600);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!user?.is_admin) {
      setLoading(false);
      return;
    }
    let active = true;
    const load = async () => {
      try {
        const res = await fetchAdminOverview();
        if (!active) return;
        setData(res);
        setPlansDraft(res.plans);
        setDailyLimit(res.fair_use.daily_clip_limit);
        setMaxDuration(res.fair_use.max_clip_duration_seconds);
      } catch (err) {
        if (active) setErrorMsg(err instanceof Error ? err.message : "Failed to load admin overview.");
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [user]);

  if (!user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <Shield className="mx-auto h-12 w-12 text-violet-500" />
        <h1 className="mt-3 text-2xl font-extrabold text-slate-900 dark:text-white">Admin Sign In Required</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Log in with your admin credentials to edit plan prices and fair-use limits.
        </p>
        <button
          type="button"
          onClick={openAuthModal}
          className="mt-5 min-h-[46px] rounded-xl brand-gradient px-6 text-sm font-bold text-white"
        >
          Sign In
        </button>
      </div>
    );
  }

  if (!user.is_admin) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <AlertCircle className="mx-auto h-12 w-12 text-rose-500" />
        <h1 className="mt-3 text-2xl font-extrabold text-slate-900 dark:text-white">Access Denied</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Your account ({user.email}) does not have admin privileges.
        </p>
      </div>
    );
  }

  const handlePlanField = (id: string, field: keyof Plan, value: string | number | boolean) => {
    setPlansDraft((prev) => prev.map((p) => (p.id === id ? { ...p, [field]: value } : p)));
  };

  const handleSavePlan = async (plan: Plan) => {
    setSavingId(plan.id);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      await updateAdminPlan(plan.id, {
        name: plan.name,
        duration_days: Number(plan.duration_days),
        price_inr: Number(plan.price_inr),
        price_usd: Number(plan.price_usd),
        badge: plan.badge,
        is_active: Boolean(plan.is_active),
      });
      await refreshPlans();
      setStatusMsg(`Saved pricing for ${plan.name}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to save plan.");
    } finally {
      setSavingId(null);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingId("settings");
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      await updateAdminSettings({
        daily_clip_limit: Number(dailyLimit),
        max_clip_duration_seconds: Number(maxDuration),
      });
      await refreshSession();
      setStatusMsg("Updated fair-use limits.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to save fair-use settings.");
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold text-slate-900 dark:text-white">Cliper Admin Panel</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Edit INR/USD plan prices, badges, and daily fair-use limits.
          </p>
        </div>
        {data && (
          <div className="flex gap-3">
            <div className="rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-900">
              <span className="text-slate-500">Total Users</span>
              <strong className="mt-0.5 flex items-center gap-1.5 text-lg text-slate-900 dark:text-white">
                <Users className="h-4 w-4 text-violet-500" />
                {data.stats.total_users}
              </strong>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-900">
              <span className="text-slate-500">Paid Orders</span>
              <strong className="mt-0.5 block text-lg text-emerald-600 dark:text-emerald-400">
                {data.stats.paid_orders}
              </strong>
            </div>
          </div>
        )}
      </div>

      {statusMsg && (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-sm font-semibold text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4" />
          <span>{statusMsg}</span>
        </div>
      )}
      {errorMsg && (
        <div className="flex items-center gap-2 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-sm font-semibold text-rose-600 dark:text-rose-400">
          <AlertCircle className="h-4 w-4" />
          <span>{errorMsg}</span>
        </div>
      )}

      {loading ? (
        <p className="text-sm text-slate-500">Loading admin configuration...</p>
      ) : (
        <>
          {/* Editable Plans Table */}
          <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900/70">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">Paid Plans & Pricing</h2>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs font-bold uppercase text-slate-500 dark:border-slate-800">
                  <tr>
                    <th className="py-2.5 pr-3">Name</th>
                    <th className="py-2.5 pr-3">Days</th>
                    <th className="py-2.5 pr-3">INR (₹)</th>
                    <th className="py-2.5 pr-3">USD ($)</th>
                    <th className="py-2.5 pr-3">Badge</th>
                    <th className="py-2.5 pr-3">Active</th>
                    <th className="py-2.5">Save</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {plansDraft.map((plan) => (
                    <tr key={plan.id}>
                      <td className="py-3 pr-3">
                        <input
                          type="text"
                          value={plan.name}
                          onChange={(e) => handlePlanField(plan.id, "name", e.target.value)}
                          className="min-h-[38px] w-32 rounded-lg border border-slate-300 bg-slate-50 px-2.5 text-xs font-bold dark:border-slate-700 dark:bg-slate-950"
                        />
                      </td>
                      <td className="py-3 pr-3">
                        <input
                          type="number"
                          min={1}
                          value={plan.duration_days}
                          onChange={(e) => handlePlanField(plan.id, "duration_days", Number(e.target.value))}
                          className="min-h-[38px] w-20 rounded-lg border border-slate-300 bg-slate-50 px-2.5 text-xs font-mono dark:border-slate-700 dark:bg-slate-950"
                        />
                      </td>
                      <td className="py-3 pr-3">
                        <input
                          type="number"
                          step="1"
                          min={1}
                          value={plan.price_inr}
                          onChange={(e) => handlePlanField(plan.id, "price_inr", Number(e.target.value))}
                          className="min-h-[38px] w-24 rounded-lg border border-slate-300 bg-slate-50 px-2.5 text-xs font-mono dark:border-slate-700 dark:bg-slate-950"
                        />
                      </td>
                      <td className="py-3 pr-3">
                        <input
                          type="number"
                          step="0.01"
                          min={0.1}
                          value={plan.price_usd}
                          onChange={(e) => handlePlanField(plan.id, "price_usd", Number(e.target.value))}
                          className="min-h-[38px] w-24 rounded-lg border border-slate-300 bg-slate-50 px-2.5 text-xs font-mono dark:border-slate-700 dark:bg-slate-950"
                        />
                      </td>
                      <td className="py-3 pr-3">
                        <input
                          type="text"
                          value={plan.badge}
                          onChange={(e) => handlePlanField(plan.id, "badge", e.target.value)}
                          className="min-h-[38px] w-32 rounded-lg border border-slate-300 bg-slate-50 px-2.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                        />
                      </td>
                      <td className="py-3 pr-3">
                        <input
                          type="checkbox"
                          checked={Boolean(plan.is_active)}
                          onChange={(e) => handlePlanField(plan.id, "is_active", e.target.checked)}
                          className="h-4 w-4 rounded border-slate-300 text-violet-600"
                        />
                      </td>
                      <td className="py-3">
                        <button
                          type="button"
                          disabled={savingId === plan.id}
                          onClick={() => handleSavePlan(plan)}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg brand-gradient px-3 text-xs font-bold text-white"
                        >
                          <Save className="h-3.5 w-3.5" />
                          {savingId === plan.id ? "..." : "Save"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Fair-Use Policy Settings */}
          <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900/70">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">Fair-Use Limits</h2>
            <p className="mt-1 text-xs text-slate-500">
              Protect server encoding capacity across all active paid accounts.
            </p>
            <form onSubmit={handleSaveSettings} className="mt-4 grid gap-4 sm:grid-cols-3 sm:items-end">
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase text-slate-500">
                  Daily Clips Limit / User
                </label>
                <input
                  type="number"
                  min={1}
                  max={10000}
                  value={dailyLimit}
                  onChange={(e) => setDailyLimit(Number(e.target.value))}
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase text-slate-500">
                  Max Single Clip Duration (sec)
                </label>
                <input
                  type="number"
                  min={10}
                  max={3600}
                  value={maxDuration}
                  onChange={(e) => setMaxDuration(Number(e.target.value))}
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <button
                type="submit"
                disabled={savingId === "settings"}
                className="min-h-[44px] rounded-xl brand-gradient px-6 text-sm font-bold text-white"
              >
                {savingId === "settings" ? "Saving..." : "Update Fair-Use Limits"}
              </button>
            </form>
          </section>
        </>
      )}
    </div>
  );
}
