import { useState } from "react";
import { Link, NavLink } from "react-router-dom";
import { Crown, Globe, History, LogIn, Menu, Moon, Shield, Sun, X } from "lucide-react";
import { Logo } from "./Logo";
import { useTheme } from "../context/ThemeContext";
import { useI18n, type UILanguage } from "../context/I18nContext";
import { useHistory } from "../context/HistoryContext";
import { useAuth } from "../context/AuthContext";

export function Header({ onOpenHistory }: { onOpenHistory: () => void }) {
  const { theme, toggleTheme } = useTheme();
  const { lang, setLang, t } = useI18n();
  const { history } = useHistory();
  const { user, subscription, openAuthModal, openPaywall } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems = [
    { to: "/", label: t("navHome") },
    { to: "/pricing", label: "Pricing" },
    { to: "/how-it-works", label: t("navHow") },
    { to: "/faq", label: t("navFaq") },
    { to: "/contact", label: t("navContact") },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/85 backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-950/85">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link to="/" className="min-h-[44px] flex items-center" onClick={() => setMobileOpen(false)}>
          <Logo size={34} />
        </Link>

        <nav className="hidden items-center gap-1 md:flex" aria-label="Primary">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `rounded-lg px-3 py-2 text-sm font-medium transition ${
                  isActive
                    ? "bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-white"
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
          {user?.is_admin && (
            <NavLink
              to="/admin"
              className={({ isActive }) =>
                `inline-flex items-center gap-1 rounded-lg px-3 py-2 text-sm font-bold transition ${
                  isActive
                    ? "bg-amber-500/15 text-amber-600 dark:text-amber-300"
                    : "text-amber-600 hover:bg-amber-500/10 dark:text-amber-400"
                }`
              }
            >
              <Shield className="h-3.5 w-3.5" />
              Admin
            </NavLink>
          )}
        </nav>

        <div className="flex items-center gap-2">
          {/* Subscription / Sign In Pill */}
          {user ? (
            subscription?.has_active_plan ? (
              <button
                type="button"
                onClick={() => openPaywall()}
                className="hidden sm:inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 text-xs font-bold text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"
              >
                <Crown className="h-3.5 w-3.5" />
                <span>
                  {subscription.plan_name} • {subscription.days_remaining}d left
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => openPaywall()}
                className="hidden sm:inline-flex min-h-[40px] items-center gap-1.5 rounded-xl brand-gradient px-3.5 text-xs font-extrabold text-white shadow-sm"
              >
                <Crown className="h-3.5 w-3.5" />
                <span>{subscription?.status === "expired" ? "Renew Pass" : "Get Pass"}</span>
              </button>
            )
          ) : (
            <button
              type="button"
              onClick={openAuthModal}
              className="hidden sm:inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-violet-500/40 bg-violet-500/10 px-3.5 text-xs font-bold text-violet-700 hover:bg-violet-500/20 dark:text-violet-300"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span>Sign In</span>
            </button>
          )}

          {/* UI Language Switcher */}
          <label className="relative hidden items-center sm:inline-flex">
            <span className="sr-only">Language</span>
            <Globe className="pointer-events-none absolute left-2.5 h-4 w-4 text-slate-500 dark:text-slate-400" />
            <select
              value={lang}
              onChange={(e) => setLang(e.target.value as UILanguage)}
              aria-label="Website language"
              className="min-h-[42px] rounded-xl border border-slate-200 bg-slate-50 pl-8 pr-2.5 text-xs font-semibold uppercase text-slate-700 outline-none transition focus:border-violet-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
            >
              <option value="en">EN</option>
              <option value="es">ES</option>
              <option value="hi">HI</option>
              <option value="fr">FR</option>
            </select>
          </label>

          {/* Clip History */}
          <button
            type="button"
            onClick={onOpenHistory}
            className="relative inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-medium text-slate-700 transition hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <History className="h-4 w-4 text-violet-500" />
            <span className="hidden lg:inline">{t("historyBtn")}</span>
            {history.length > 0 && (
              <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full brand-gradient px-1 text-[11px] font-bold text-white">
                {history.length}
              </span>
            )}
          </button>

          {/* Theme Toggle */}
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            className="inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 transition hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {theme === "dark" ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4 text-violet-600" />}
          </button>

          {/* Mobile menu button */}
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label="Toggle navigation menu"
            className="inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 md:hidden dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Nav Drawer */}
      {mobileOpen && (
        <div className="border-t border-slate-200 bg-white px-4 py-3 md:hidden dark:border-slate-800 dark:bg-slate-950">
          <div className="flex flex-col gap-1">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  `min-h-[44px] flex items-center rounded-xl px-3 text-sm font-medium ${
                    isActive
                      ? "bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300"
                      : "text-slate-700 dark:text-slate-300"
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
            {user?.is_admin && (
              <NavLink
                to="/admin"
                onClick={() => setMobileOpen(false)}
                className="min-h-[44px] flex items-center rounded-xl px-3 text-sm font-bold text-amber-500"
              >
                Admin Panel
              </NavLink>
            )}
            <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-200 pt-2 dark:border-slate-800">
              {user ? (
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    openPaywall();
                  }}
                  className="min-h-[40px] flex-1 rounded-xl brand-gradient px-3 text-xs font-bold text-white"
                >
                  {subscription?.has_active_plan
                    ? `${subscription.plan_name} (${subscription.days_remaining}d)`
                    : "Activate / Renew Pass"}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    openAuthModal();
                  }}
                  className="min-h-[40px] flex-1 rounded-xl brand-gradient px-3 text-xs font-bold text-white"
                >
                  Sign In / Sign Up
                </button>
              )}
              <select
                value={lang}
                onChange={(e) => setLang(e.target.value as UILanguage)}
                className="min-h-[40px] rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-semibold uppercase dark:border-slate-800 dark:bg-slate-900"
              >
                <option value="en">EN</option>
                <option value="es">ES</option>
                <option value="hi">HI</option>
                <option value="fr">FR</option>
              </select>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
