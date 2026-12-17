import { useCallback, useState } from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { ThemeProvider } from "./context/ThemeContext";
import { I18nProvider } from "./context/I18nContext";
import { AuthProvider } from "./context/AuthContext";
import { HistoryProvider } from "./context/HistoryContext";
import { Header } from "./components/Header";
import { Footer } from "./components/Footer";
import { HistoryDrawer } from "./components/HistoryDrawer";
import { PaywallModal } from "./components/PaywallModal";
import { RenewBanner } from "./components/RenewBanner";
import { CliperIntroSplash } from "./components/CliperIntroSplash";
import { HomePage } from "./pages/HomePage";
import { PricingPage } from "./pages/PricingPage";
import { HowItWorksPage } from "./pages/HowItWorksPage";
import { FaqPage } from "./pages/FaqPage";
import { TermsPage } from "./pages/TermsPage";
import { ContactPage } from "./pages/ContactPage";
import { ShareClipPage } from "./pages/ShareClipPage";
import { AdminPage } from "./pages/AdminPage";
import { RefundPolicyPage } from "./pages/RefundPolicyPage";

const INTRO_SEEN_KEY = "cliper_intro_seen";

export function App() {
  const [historyOpen, setHistoryOpen] = useState(false);
  const [introOpen, setIntroOpen] = useState<boolean>(() => {
    try {
      const path = window.location.pathname;
      if (path !== "/" && path !== "") return false;
      return sessionStorage.getItem(INTRO_SEEN_KEY) !== "1";
    } catch {
      return true;
    }
  });

  const handleIntroComplete = useCallback(() => {
    try {
      sessionStorage.setItem(INTRO_SEEN_KEY, "1");
    } catch {
      // Ignore storage failures
    }
    setIntroOpen(false);
  }, []);

  return (
    <ThemeProvider>
      <I18nProvider>
        <AuthProvider>
          <HistoryProvider>
            <BrowserRouter>
              <CliperIntroSplash open={introOpen} onComplete={handleIntroComplete} />
              <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
                <Header onOpenHistory={() => setHistoryOpen(true)} />
                <RenewBanner />
                <main className="flex-1">
                  <Routes>
                    <Route path="/" element={<HomePage onReplayIntro={() => setIntroOpen(true)} />} />
                    <Route path="/pricing" element={<PricingPage />} />
                    <Route path="/how-it-works" element={<HowItWorksPage />} />
                    <Route path="/faq" element={<FaqPage />} />
                    <Route path="/refund-policy" element={<RefundPolicyPage />} />
                    <Route path="/terms" element={<TermsPage />} />
                    <Route path="/privacy" element={<TermsPage />} />
                    <Route path="/contact" element={<ContactPage />} />
                    <Route path="/share/:jobId" element={<ShareClipPage />} />
                    <Route path="/admin" element={<AdminPage />} />
                  </Routes>
                </main>
                <Footer />
                <HistoryDrawer open={historyOpen} onClose={() => setHistoryOpen(false)} />
                <PaywallModal />
              </div>
            </BrowserRouter>
          </HistoryProvider>
        </AuthProvider>
      </I18nProvider>
    </ThemeProvider>
  );
}

export default App;
