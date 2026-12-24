import React, { createContext, useContext, useState } from "react";

export type UILanguage = "en" | "es" | "hi" | "fr";

const TRANSLATIONS: Record<UILanguage, Record<string, string>> = {
  en: {
    navHome: "Home",
    navHow: "How it works",
    navFaq: "FAQ",
    navTerms: "Terms & Privacy",
    navContact: "Contact",
    historyBtn: "History",
    heroBadge: "Zero Watermarks • Fast Trim • Creator Safe",
    heroTitle: "Cut Clean Video Clips in Seconds",
    heroSubtitle:
      "Trim exact moments from YouTube, Twitch, Kick, Google Drive & 1,000+ video links you own or have permission to use — with zero watermarks.",
    inputPlaceholder: "Paste link (YouTube, Twitch, Kick, Google Drive, Vimeo...)",
    fetchBtn: "Fetch Video",
    fetchingBtn: "Fetching...",
    legalNotice:
      "Important: Only clip and download videos you own, created yourself, or have explicit permission / Creative Commons license to use.",
    rightsConfirm: "I confirm I own this content or have permission / license to clip it.",
    createClipBtn: "Create Clip",
    createAnotherBtn: "Create another clip",
    downloadBtn: "Download",
    noWatermarkTag: "No Watermark",
    madeWith: "Made with Cliper",
  },
  es: {
    navHome: "Inicio",
    navHow: "Cómo funciona",
    navFaq: "Preguntas",
    navTerms: "Términos y Privacidad",
    navContact: "Contacto",
    historyBtn: "Historial",
    heroBadge: "Sin marcas de agua • Corte preciso",
    heroTitle: "Corta clips limpios de cualquier video en segundos",
    heroSubtitle:
      "Recorta momentos exactos de YouTube, Twitch, Kick, Google Drive y más de 1,000 sitios propios o autorizados, sin marca de agua.",
    inputPlaceholder: "Pega el enlace (YouTube, Twitch, Kick, Google Drive...)",
    fetchBtn: "Obtener video",
    fetchingBtn: "Cargando...",
    legalNotice:
      "Importante: Solo recorta y descarga videos de tu propiedad o con permiso explícito / licencia Creative Commons.",
    rightsConfirm: "Confirmo que soy titular del contenido o tengo permiso para recortarlo.",
    createClipBtn: "Crear clip",
    createAnotherBtn: "Crear otro clip",
    downloadBtn: "Descargar",
    noWatermarkTag: "Sin marca de agua",
    madeWith: "Hecho con Cliper",
  },
  hi: {
    navHome: "होम",
    navHow: "कैसे काम करता है",
    navFaq: "सवाल-जवाब",
    navTerms: "नियम और गोपनीयता",
    navContact: "संपर्क",
    historyBtn: "इतिहास",
    heroBadge: "बिना वॉटरमार्क • तेज़ ट्रिम",
    heroTitle: "सेकंडों में साफ वीडियो क्लिप्स काटें",
    heroSubtitle:
      "YouTube, Twitch, Kick, Google Drive और 1,000+ वेबसाइटों के अपने या अनुमति वाले वीडियो से सटीक हिस्से काटें — बिना किसी वॉटरमार्क के।",
    inputPlaceholder: "वीडियो लिंक पेस्ट करें (YouTube, Twitch, Kick, Google Drive...)",
    fetchBtn: "वीडियो लाएं",
    fetchingBtn: "लोड हो रहा है...",
    legalNotice:
      "महत्वपूर्ण: केवल वही वीडियो डाउनलोड या क्लिप करें जिनके मालिक आप हैं या जिनके उपयोग की स्पष्ट अनुमति / Creative Commons लाइसेंस है।",
    rightsConfirm: "मैं पुष्टि करता/करती हूँ कि मेरे पास इस सामग्री को क्लिप करने का अधिकार या अनुमति है।",
    createClipBtn: "क्लिप बनाएं",
    createAnotherBtn: "एक और क्लिप बनाएं",
    downloadBtn: "डाउनलोड करें",
    noWatermarkTag: "कोई वॉटरमार्क नहीं",
    madeWith: "Cliper द्वारा निर्मित",
  },
  fr: {
    navHome: "Accueil",
    navHow: "Fonctionnement",
    navFaq: "FAQ",
    navTerms: "Conditions",
    navContact: "Contact",
    historyBtn: "Historique",
    heroBadge: "Sans filigrane • Découpe rapide",
    heroTitle: "Découpez des clips vidéo propres en quelques secondes",
    heroSubtitle:
      "Extrayez des moments précis depuis YouTube, Twitch, Kick, Google Drive et plus de 1 000 sites autorisés — sans aucun filigrane.",
    inputPlaceholder: "Collez un lien (YouTube, Twitch, Kick, Google Drive...)",
    fetchBtn: "Analyser la vidéo",
    fetchingBtn: "Chargement...",
    legalNotice:
      "Important : Ne téléchargez que les vidéos dont vous détenez les droits ou une autorisation / licence Creative Commons.",
    rightsConfirm: "Je confirme détenir les droits ou l'autorisation de découper ce contenu.",
    createClipBtn: "Créer le clip",
    createAnotherBtn: "Créer un autre clip",
    downloadBtn: "Télécharger",
    noWatermarkTag: "Sans filigrane",
    madeWith: "Fait avec Cliper",
  },
};

interface I18nContextValue {
  lang: UILanguage;
  setLang: (lang: UILanguage) => void;
  t: (key: string) => string;
}

const I18nContext = createContext<I18nContextValue | undefined>(undefined);

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<UILanguage>(() => {
    const saved = localStorage.getItem("cliper_ui_lang") as UILanguage | null;
    return saved && saved in TRANSLATIONS ? saved : "en";
  });

  const setLang = (next: UILanguage) => {
    setLangState(next);
    localStorage.setItem("cliper_ui_lang", next);
  };

  const t = (key: string) => TRANSLATIONS[lang][key] ?? TRANSLATIONS.en[key] ?? key;

  return <I18nContext.Provider value={{ lang, setLang, t }}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n must be used within I18nProvider");
  return ctx;
}
