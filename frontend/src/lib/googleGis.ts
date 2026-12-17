export interface GsiCredentialResponse {
  credential: string;
  select_by?: string;
}

export interface GsiButtonConfiguration {
  type?: "standard" | "icon";
  theme?: "outline" | "filled_blue" | "filled_black";
  size?: "large" | "medium" | "small";
  text?: "signin_with" | "signup_with" | "continue_with" | "signin";
  shape?: "rectangular" | "pill" | "circle" | "square";
  logo_alignment?: "left" | "center";
  width?: number;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (cfg: {
            client_id: string;
            callback: (response: GsiCredentialResponse) => void;
          }) => void;
          renderButton: (
            parent: HTMLElement,
            options: GsiButtonConfiguration
          ) => void;
        };
      };
    };
  }
}

let gisLoadPromise: Promise<void> | null = null;

/** Lazily inject the official Google Identity Services script once per page load. */
export function loadGoogleGisScript(): Promise<void> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Browser environment required."));
  }
  if (window.google?.accounts?.id) {
    return Promise.resolve();
  }
  if (gisLoadPromise) {
    return gisLoadPromise;
  }

  gisLoadPromise = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.defer = true;
    script.onload = () => {
      if (window.google?.accounts?.id) {
        resolve();
      } else {
        script.remove();
        gisLoadPromise = null;
        reject(new Error("Google Sign-In could not load in this browser."));
      }
    };
    script.onerror = () => {
      script.remove();
      gisLoadPromise = null;
      reject(new Error("Google Sign-In could not load in this browser."));
    };
    document.head.appendChild(script);
  });

  return gisLoadPromise;
}
