import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import {
  ApiError,
  fetchMe,
  fetchPlans,
  getStoredToken,
  loginWithEmail,
  loginWithGoogle,
  logoutAccount,
  setStoredToken,
  signupWithEmail,
} from "../lib/api";
import type { AuthResponse, AuthUser, Currency, Plan, SubscriptionSummary } from "../types/clip";

interface AuthContextValue {
  user: AuthUser | null;
  subscription: SubscriptionSummary | null;
  plans: Plan[];
  currency: Currency;
  setCurrency: (c: Currency) => void;
  loadingAuth: boolean;
  paywallOpen: boolean;
  preselectedPlanId: string | null;
  authOnlyMode: boolean;
  openPaywall: (planId?: string) => void;
  openAuthModal: () => void;
  closePaywall: () => void;
  refreshSession: () => Promise<void>;
  refreshPlans: () => Promise<void>;
  clearAuthSession: () => void;
  handleEmailLogin: (email: string, password: string) => Promise<AuthResponse>;
  handleEmailSignup: (email: string, password: string, name: string) => Promise<AuthResponse>;
  handleGoogleLogin: (idToken: string) => Promise<AuthResponse>;
  handleLogout: () => Promise<void>;
  applySubscription: (sub: SubscriptionSummary) => void;
  registerPendingClipCallback: (cb: (() => Promise<void>) | null) => void;
  runPendingClipAfterPayment: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function detectDefaultCurrency(): Currency {
  const saved = localStorage.getItem("cliper_currency") as Currency | null;
  if (saved === "INR" || saved === "USD") return saved;
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    const lang = navigator.language || "";
    if (tz.includes("Kolkata") || tz.includes("Calcutta") || lang.endsWith("-IN")) {
      return "INR";
    }
  } catch {
    // ignore
  }
  return "INR";
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [subscription, setSubscription] = useState<SubscriptionSummary | null>(null);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [currency, setCurrencyState] = useState<Currency>(detectDefaultCurrency);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [paywallOpen, setPaywallOpen] = useState(false);
  const [preselectedPlanId, setPreselectedPlanId] = useState<string | null>(null);
  const [authOnlyMode, setAuthOnlyMode] = useState(false);
  const [pendingClipCb, setPendingClipCb] = useState<(() => Promise<void>) | null>(null);

  const setCurrency = (c: Currency) => {
    setCurrencyState(c);
    localStorage.setItem("cliper_currency", c);
  };

  const refreshPlans = useCallback(async () => {
    try {
      const data = await fetchPlans();
      setPlans(data.plans);
    } catch {
      // ignore if backend temporarily unreachable
    }
  }, []);

  const clearAuthSession = useCallback(() => {
    setStoredToken(null);
    setUser(null);
    setSubscription(null);
  }, []);

  const refreshSession = useCallback(async () => {
    if (!getStoredToken()) {
      setUser(null);
      setSubscription(null);
      setLoadingAuth(false);
      return;
    }
    try {
      const me = await fetchMe();
      setUser(me.user);
      setSubscription(me.subscription);
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        clearAuthSession();
      }
    } finally {
      setLoadingAuth(false);
    }
  }, [clearAuthSession]);

  useEffect(() => {
    refreshPlans();
    refreshSession();
  }, [refreshPlans, refreshSession]);

  const applyAuth = (res: AuthResponse) => {
    if (res.access_token) {
      setStoredToken(res.access_token);
    }
    setUser(res.user);
    setSubscription(res.subscription);
  };

  const handleEmailLogin = async (email: string, password: string) => {
    const res = await loginWithEmail({ email, password });
    applyAuth(res);
    return res;
  };

  const handleEmailSignup = async (email: string, password: string, name: string) => {
    const res = await signupWithEmail({ email, password, name });
    applyAuth(res);
    return res;
  };

  const handleGoogleLogin = async (idToken: string) => {
    const res = await loginWithGoogle({ id_token: idToken });
    applyAuth(res);
    return res;
  };

  const handleLogout = async () => {
    try {
      await logoutAccount();
    } catch {
      // ignore
    }
    clearAuthSession();
  };

  const openPaywall = (planId?: string) => {
    setAuthOnlyMode(false);
    setPreselectedPlanId(planId ?? null);
    setPaywallOpen(true);
  };

  const openAuthModal = () => {
    setAuthOnlyMode(true);
    setPreselectedPlanId(null);
    setPaywallOpen(true);
  };

  const closePaywall = () => {
    setPaywallOpen(false);
    setAuthOnlyMode(false);
  };

  const applySubscription = (sub: SubscriptionSummary) => {
    setSubscription(sub);
  };

  const registerPendingClipCallback = useCallback((cb: (() => Promise<void>) | null) => {
    setPendingClipCb(() => cb);
  }, []);

  const runPendingClipAfterPayment = async () => {
    if (pendingClipCb) {
      const fn = pendingClipCb;
      setPendingClipCb(null);
      await fn();
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        subscription,
        plans,
        currency,
        setCurrency,
        loadingAuth,
        paywallOpen,
        preselectedPlanId,
        authOnlyMode,
        openPaywall,
        openAuthModal,
        closePaywall,
        refreshSession,
        refreshPlans,
        clearAuthSession,
        handleEmailLogin,
        handleEmailSignup,
        handleGoogleLogin,
        handleLogout,
        applySubscription,
        registerPendingClipCallback,
        runPendingClipAfterPayment,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
