import { Link } from "react-router-dom";
import { ShieldCheck } from "lucide-react";
import { Logo } from "./Logo";
import { useI18n } from "../context/I18nContext";

export function Footer() {
  const { t } = useI18n();

  return (
    <footer className="mt-16 border-t border-slate-200 bg-white/70 dark:border-slate-800/80 dark:bg-slate-950/70">
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <div className="flex flex-col justify-between gap-8 md:flex-row md:items-center">
          <div className="space-y-3">
            <Logo size={30} />
            <p className="max-w-md text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              {t("legalNotice")}
            </p>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-100 px-3 py-1 text-[11px] font-medium text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
              <ShieldCheck className="h-3.5 w-3.5 text-violet-500" />
              <span>{t("madeWith")} • Zero clip watermarks • Paid Pro Studio</span>
            </div>
          </div>

          <div className="flex flex-wrap gap-x-6 gap-y-3 text-sm font-medium text-slate-600 dark:text-slate-400">
            <Link to="/" className="hover:text-violet-600 dark:hover:text-violet-400">
              {t("navHome")}
            </Link>
            <Link to="/pricing" className="hover:text-violet-600 dark:hover:text-violet-400">
              Pricing
            </Link>
            <Link to="/how-it-works" className="hover:text-violet-600 dark:hover:text-violet-400">
              {t("navHow")}
            </Link>
            <Link to="/faq" className="hover:text-violet-600 dark:hover:text-violet-400">
              {t("navFaq")}
            </Link>
            <Link to="/refund-policy" className="hover:text-violet-600 dark:hover:text-violet-400">
              Refund Policy
            </Link>
            <Link to="/terms" className="hover:text-violet-600 dark:hover:text-violet-400">
              {t("navTerms")}
            </Link>
            <Link to="/contact" className="hover:text-violet-600 dark:hover:text-violet-400">
              DMCA & Contact
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
