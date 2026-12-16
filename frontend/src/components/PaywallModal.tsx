import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  CreditCard,
  Lock,
  ShieldCheck,
  X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import {
  ApiError,
  createCheckoutOrder,
  fetchAuthConfig,
  simulatePaymentWebhook,
} from "../lib/api";
import { loadGoogleGisScript, type GsiCredentialResponse } from "../lib/googleGis";
import type { CheckoutOrderResponse } from "../types/clip";

type ModalStep = "plans" | "auth" | "checkout";

let cachedGoogleClientId: string | null = null;

export function PaywallModal() {
  const {
    user,
    subscription,
    plans,
    currency,
    setCurrency,
    paywallOpen,
    preselectedPlanId,
    authOnlyMode,
    closePaywall,
    handleEmailLogin,
    handleEmailSignup,
    handleGoogleLogin,
    clearAuthSession,
    applySubscription,
    runPendingClipAfterPayment,
  } = useAuth();
  const { theme } = useTheme();

  const [step, setStep] = useState<ModalStep>("plans");
  const [selectedPlanId, setSelectedPlanId] = useState<string>("monthly");
  const [authTab, setAuthTab] = useState<"signup" | "login">("signup");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");

  const [googleClientId, setGoogleClientId] = useState<string>(
    () => cachedGoogleClientId ?? (import.meta.env.VITE_GOOGLE_CLIENT_ID || "").trim()
  );
  const [loadingGoogleConfig, setLoadingGoogleConfig] = useState(false);
  const [gisReady, setGisReady] = useState(false);
  const [gisLoadError, setGisLoadError] = useState<string | null>(null);

  const [gateway, setGateway] = useState<"razorpay" | "stripe">("razorpay");
  const [order, setOrder] = useState<CheckoutOrderResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const wasOpenRef = useRef(false);
  const configLoadedRef = useRef(cachedGoogleClientId !== null);
  const busyRef = useRef(false);
  busyRef.current = busy;
  const gisContainerRef = useRef<HTMLDivElement | null>(null);
  const initializedClientIdRef = useRef<string | null>(null);
  const onCredentialRef = useRef<(response: GsiCredentialResponse) => Promise<void>>(
    async () => {}
  );

  useEffect(() => {
    if (!paywallOpen) {
      wasOpenRef.current = false;
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;

    setError(null);
    setOrder(null);
    if (authOnlyMode) {
      setStep("auth");
      return;
    }
    const defaultPlan =
      preselectedPlanId ||
      plans.find((p) => p.slug === "monthly")?.id ||
      plans[0]?.id ||
      "monthly";
    setSelectedPlanId(defaultPlan);

    if (preselectedPlanId) {
      if (user) {
        setStep("checkout");
      } else {
        setStep("auth");
      }
    } else {
      setStep("plans");
    }
  }, [paywallOpen, preselectedPlanId, authOnlyMode, user, plans]);

  useEffect(() => {
    if (!paywallOpen || configLoadedRef.current) return;
    let active = true;
    const fallbackClientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID || "").trim();
    setLoadingGoogleConfig(true);
    setGisLoadError(null);

    fetchAuthConfig()
      .then((cfg) => {
        if (!active) return;
        const resolved = (cfg.google_client_id || "").trim() || fallbackClientId;
        cachedGoogleClientId = resolved;
        configLoadedRef.current = true;
        setGoogleClientId(resolved);
      })
      .catch(() => {
        if (!active) return;
        setGoogleClientId(fallbackClientId);
      })
      .finally(() => {
        if (active) setLoadingGoogleConfig(false);
      });

    return () => {
      active = false;
    };
  }, [paywallOpen]);

  useEffect(() => {
    if (!paywallOpen || step !== "auth" || loadingGoogleConfig || !googleClientId) {
      if (!paywallOpen || step !== "auth") {
        setGisReady(false);
      }
      return;
    }
    let active = true;
    setGisLoadError(null);

    loadGoogleGisScript()
      .then(() => {
        if (!active) return;
        const googleId = window.google?.accounts?.id;
        const container = gisContainerRef.current;
        if (!googleId || !container) {
          setGisReady(false);
          setGisLoadError(
            "Google Sign-In could not load in this browser. Use your email and password below to continue."
          );
          return;
        }
        if (initializedClientIdRef.current !== googleClientId) {
          googleId.initialize({
            client_id: googleClientId,
            callback: (resp: GsiCredentialResponse) => {
              void onCredentialRef.current(resp);
            },
          });
          initializedClientIdRef.current = googleClientId;
        }
        container.innerHTML = "";
        const buttonWidth = Math.min(320, Math.max(200, Math.floor(container.clientWidth || 320)));
        googleId.renderButton(container, {
          type: "standard",
          theme: theme === "dark" ? "filled_black" : "outline",
          size: "large",
          text: "continue_with",
          shape: "rectangular",
          logo_alignment: "left",
          width: buttonWidth,
        });
        setGisReady(true);
      })
      .catch(() => {
        if (!active) return;
        setGisReady(false);
        setGisLoadError(
          "Google Sign-In could not load in this browser. Use your email and password below to continue."
        );
      });

    return () => {
      active = false;
    };
  }, [paywallOpen, step, loadingGoogleConfig, googleClientId, theme]);

  // Automatically prepare checkout order when entering checkout step
  useEffect(() => {
    if (!paywallOpen || step !== "checkout" || !user || !selectedPlanId) return;
    let active = true;
    const initOrder = async () => {
      setBusy(true);
      setError(null);
      try {
        const res = await createCheckoutOrder({
          plan_id: selectedPlanId,
          currency,
          gateway,
        });
        if (active) setOrder(res);
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          clearAuthSession();
          setStep("auth");
          setError("Your session has expired. Please sign in again.");
        } else {
          setError(err instanceof Error ? err.message : "Could not create checkout order.");
        }
      } finally {
        if (active) setBusy(false);
      }
    };
    initOrder();
    return () => {
      active = false;
    };
  }, [paywallOpen, step, user, selectedPlanId, currency, gateway, clearAuthSession]);

  if (!paywallOpen) return null;

  const selectedPlan = plans.find((p) => p.id === selectedPlanId) ?? plans[0];

  const handlePlanPicked = (planId: string) => {
    setSelectedPlanId(planId);
    setError(null);
    if (!user) {
      setStep("auth");
    } else {
      setStep("checkout");
    }
  };

  const onAfterAuthSuccess = async (hasActivePlan: boolean) => {
    if (authOnlyMode) {
      closePaywall();
      if (hasActivePlan) {
        await runPendingClipAfterPayment();
      }
      return;
    }
    if (hasActivePlan && !preselectedPlanId) {
      closePaywall();
      await runPendingClipAfterPayment();
      return;
    }
    setStep("checkout");
  };

  onCredentialRef.current = async (response: GsiCredentialResponse) => {
    if (busyRef.current || !response?.credential) return;
    setBusy(true);
    setError(null);
    try {
      const res = await handleGoogleLogin(response.credential);
      await onAfterAuthSuccess(res.subscription.has_active_plan);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError(
          "Google sign-in could not be verified. Try again or sign in with your email and password below."
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res =
        authTab === "signup"
          ? await handleEmailSignup(email, password, name)
          : await handleEmailLogin(email, password);
      await onAfterAuthSuccess(res.subscription.has_active_plan);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleCompletePayment = async () => {
    if (!order) return;
    setError(null);
    setBusy(true);
    try {
      if (order.mode === "live" && order.checkout_url) {
        window.location.href = order.checkout_url;
        return;
      }
      const res = await simulatePaymentWebhook(order.order_id);
      applySubscription(res.subscription);
      closePaywall();
      await runPendingClipAfterPayment();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        clearAuthSession();
        setStep("auth");
        setError("Your session has expired. Please sign in again.");
      } else {
        setError(err instanceof Error ? err.message : "Payment verification failed.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
      <div className="relative max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-950">
        {/* Top bar */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            {step !== "plans" && !authOnlyMode && (
              <button
                type="button"
                aria-label="Back"
                onClick={() => setStep(step === "checkout" && !user ? "auth" : "plans")}
                className="inline-flex h-11 w-11 min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-900"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            )}
            <div>
              <h2 className="text-xl font-semibold text-slate-900 dark:text-white">
                {step === "plans"
                  ? "Choose a plan to continue"
                  : step === "auth"
                  ? "Sign up or log in to continue"
                  : "Complete Checkout"}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {step === "plans"
                  ? "Cliper is a paid-only studio. Your pasted link & clip settings are saved."
                  : step === "auth"
                  ? "We'll take you straight to checkout and resume your clip right after payment."
                  : "Instant activation via payment webhook — your clip will start immediately."}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={closePaywall}
            aria-label="Close modal"
            className="inline-flex h-11 w-11 min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-100 dark:border-slate-800 dark:hover:bg-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {error && (
          <div className="mt-4 flex items-start gap-2 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-3 text-sm font-normal text-rose-600 dark:text-rose-400">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="break-words">{error}</span>
          </div>
        )}

        {/* STEP 1: Plan Selection */}
        {step === "plans" && (
          <div className="mt-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                <ShieldCheck className="h-4 w-4" />
                <span>24-hour full refund if no clip is downloaded</span>
              </div>

              <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-slate-900">
                {(["INR", "USD"] as const).map((curr) => (
                  <button
                    key={curr}
                    type="button"
                    onClick={() => setCurrency(curr)}
                    className={`rounded-lg px-3 py-1 text-xs font-bold ${
                      currency === curr ? "brand-gradient text-white" : "text-slate-500"
                    }`}
                  >
                    {curr}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {plans.map((plan) => {
                const isPopular = plan.badge.toLowerCase().includes("popular");
                const isBest = plan.badge.toLowerCase().includes("best");
                return (
                  <button
                    key={plan.id}
                    type="button"
                    onClick={() => handlePlanPicked(plan.id)}
                    className={`flex flex-col justify-between rounded-2xl border p-4 text-left transition hover:border-violet-500 ${
                      isPopular
                        ? "border-violet-500 bg-violet-500/5 ring-2 ring-violet-500/20"
                        : isBest
                        ? "border-blue-500 bg-blue-500/5"
                        : "border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900/60"
                    }`}
                  >
                    <div>
                      {plan.badge && (
                        <span className="inline-block rounded-full brand-gradient px-2.5 py-0.5 text-[10px] font-bold uppercase text-white">
                          {plan.badge}
                        </span>
                      )}
                      <h3 className="mt-2 text-base font-extrabold text-slate-900 dark:text-white">
                        {plan.name}
                      </h3>
                      <p className="text-xs text-slate-500">
                        {plan.duration_days} {plan.duration_days === 1 ? "day" : "days"}
                      </p>
                      <p className="mt-3 text-2xl font-extrabold text-slate-900 dark:text-white">
                        {currency === "INR" ? `₹${plan.price_inr}` : `$${plan.price_usd.toFixed(2)}`}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {currency === "INR" ? `~₹${plan.per_day_inr}/day` : `~$${plan.per_day_usd}/day`}
                        {plan.savings_percent > 0 ? ` • Save ${plan.savings_percent}%` : ""}
                      </p>
                    </div>
                    <span className="mt-4 inline-flex min-h-[38px] w-full items-center justify-center rounded-xl brand-gradient text-xs font-bold text-white">
                      {subscription?.has_active_plan ? `Extend +${plan.duration_days}d` : "Select Plan"}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* STEP 2: Email + Google Auth */}
        {step === "auth" && (
          <div className="mt-6 space-y-6">
            {!authOnlyMode && selectedPlan && (
              <div className="flex items-center justify-between rounded-2xl border border-violet-500/25 bg-violet-500/5 px-4 py-3 text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  Selected: <span className="font-semibold">{selectedPlan.name}</span> ({selectedPlan.duration_days}d)
                </span>
                <span className="font-semibold text-violet-600 dark:text-violet-300">
                  {currency === "INR" ? `₹${selectedPlan.price_inr}` : `$${selectedPlan.price_usd.toFixed(2)}`}
                </span>
              </div>
            )}

            {/* Official Google Identity Services */}
            {loadingGoogleConfig ? (
              <div className="flex min-h-[44px] w-full items-center justify-center rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm font-normal text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                Loading Google Sign-In...
              </div>
            ) : !googleClientId ? (
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-900">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Google Sign-In unavailable
                </h3>
                <p className="mt-1 text-sm font-normal text-slate-600 dark:text-slate-300">
                  Google Sign-In is not configured on this server. Create an account or log in with your email and password below.
                </p>
              </div>
            ) : gisLoadError ? (
              <div className="flex items-start gap-2 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-3 text-sm font-normal text-rose-600 dark:text-rose-400">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span className="break-words">{gisLoadError}</span>
              </div>
            ) : (
              <div className="relative min-h-[44px] w-full">
                {!gisReady && (
                  <div className="flex min-h-[44px] w-full items-center justify-center rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm font-normal text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                    Loading Google Sign-In...
                  </div>
                )}
                <div
                  ref={gisContainerRef}
                  aria-disabled={busy}
                  className={`flex min-h-[44px] w-full items-center justify-center ${
                    gisReady
                      ? busy
                        ? "pointer-events-none opacity-60"
                        : ""
                      : "pointer-events-none absolute inset-0 opacity-0"
                  }`}
                />
              </div>
            )}

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
              <span className="mx-3 text-xs font-semibold uppercase text-slate-400">or with email</span>
              <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
            </div>

            <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => setAuthTab("signup")}
                className={`min-h-[44px] rounded-lg text-xs font-semibold ${
                  authTab === "signup" ? "bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white" : "text-slate-500"
                }`}
              >
                Create Account
              </button>
              <button
                type="button"
                onClick={() => setAuthTab("login")}
                className={`min-h-[44px] rounded-lg text-xs font-semibold ${
                  authTab === "login" ? "bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white" : "text-slate-500"
                }`}
              >
                Log In
              </button>
            </div>

            <form onSubmit={handleAuthSubmit} className="space-y-4">
              {authTab === "signup" && (
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your name"
                  className="min-h-[48px] w-full break-words rounded-xl border border-slate-300 bg-slate-50 px-3.5 text-sm font-normal dark:border-slate-700 dark:bg-slate-900"
                />
              )}
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email address"
                className="min-h-[48px] w-full break-words rounded-xl border border-slate-300 bg-slate-50 px-3.5 text-sm font-normal dark:border-slate-700 dark:bg-slate-900"
              />
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password (min 6 characters)"
                className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 text-sm font-normal dark:border-slate-700 dark:bg-slate-900"
              />
              <button
                type="submit"
                disabled={busy}
                className="min-h-[48px] w-full rounded-2xl brand-gradient text-sm font-semibold text-white shadow-md disabled:opacity-60"
              >
                {busy
                  ? "Please wait..."
                  : authTab === "signup"
                  ? "Create Account & Continue"
                  : "Log In & Continue"}
              </button>
            </form>
          </div>
        )}

        {/* STEP 3: Checkout & Webhook Activation */}
        {step === "checkout" && selectedPlan && (
          <div className="mt-5 space-y-5">
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-900/60">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="text-xs font-bold uppercase text-violet-600 dark:text-violet-400">
                    Order Summary
                  </span>
                  <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">
                    Cliper {selectedPlan.name} Pass ({selectedPlan.duration_days}{" "}
                    {selectedPlan.duration_days === 1 ? "day" : "days"})
                  </h3>
                  {subscription?.has_active_plan && subscription.expires_at && (
                    <p className="mt-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                      Active plan detected — purchasing now will extend your expiry date by +{selectedPlan.duration_days} days!
                    </p>
                  )}
                </div>

                <div className="text-right">
                  <div className="text-2xl font-extrabold text-slate-900 dark:text-white">
                    {currency === "INR" ? `₹${selectedPlan.price_inr}` : `$${selectedPlan.price_usd.toFixed(2)}`}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {currency === "INR" ? "Inclusive of GST" : "USD"}
                  </div>
                </div>
              </div>
            </div>

            <div>
              <span className="mb-2 block text-xs font-bold uppercase text-slate-500">
                Payment Method
              </span>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setGateway("razorpay");
                    setCurrency("INR");
                  }}
                  className={`flex min-h-[48px] items-center justify-center gap-2 rounded-xl border text-sm font-bold ${
                    gateway === "razorpay"
                      ? "border-transparent brand-gradient text-white"
                      : "border-slate-300 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  }`}
                >
                  <CreditCard className="h-4 w-4" />
                  <span>Razorpay (UPI / Cards ₹)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setGateway("stripe");
                    setCurrency("USD");
                  }}
                  className={`flex min-h-[48px] items-center justify-center gap-2 rounded-xl border text-sm font-bold ${
                    gateway === "stripe"
                      ? "border-transparent brand-gradient text-white"
                      : "border-slate-300 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  }`}
                >
                  <CreditCard className="h-4 w-4" />
                  <span>Stripe (Intl Cards $)</span>
                </button>
              </div>
            </div>

            <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/5 p-3.5 text-xs text-slate-600 dark:text-slate-300">
              <div className="flex items-center gap-2 font-semibold text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4" />
                <span>24-Hour Refund Guarantee • Instant Webhook Activation</span>
              </div>
              <p className="mt-1">
                After payment is verified by webhook, your pass activates immediately and your clip job continues automatically.
              </p>
            </div>

            <button
              type="button"
              disabled={busy || !order}
              onClick={handleCompletePayment}
              className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl brand-gradient px-6 text-base font-extrabold text-white shadow-lg shadow-violet-600/25 hover:opacity-95 disabled:opacity-50"
            >
              <Lock className="h-4 w-4" />
              <span>
                {busy
                  ? "Verifying Payment & Activating..."
                  : order?.mode === "live"
                  ? `Proceed to ${gateway === "razorpay" ? "Razorpay" : "Stripe"}`
                  : `Pay ${currency === "INR" ? `₹${selectedPlan.price_inr}` : `$${selectedPlan.price_usd.toFixed(2)}`} & Activate Pass`}
              </span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
