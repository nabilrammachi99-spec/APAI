import { useState, useEffect } from "react";
import type { UserProfile } from "./AuthModal";
import type { Lang } from "./i18n";
import LandingBg from "./LandingBg";

declare global {
  interface Window {
    google?: {
      accounts: { id: { initialize: (cfg: object) => void; prompt: () => void; renderButton: (el: HTMLElement, cfg: object) => void } };
    };
  }
}

function loadGSI() {
  return new Promise<void>(resolve => {
    if (window.google) { resolve(); return; }
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true; s.onload = () => resolve();
    document.head.appendChild(s);
  });
}

const GOOGLE_CLIENT_ID =
  (import.meta as { env?: Record<string, string> }).env?.VITE_GOOGLE_CLIENT_ID ?? "";

function parseJwt(token: string) {
  try { return JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))); }
  catch { return null; }
}
function saveUser(u: UserProfile) {
  localStorage.setItem("tradeai_user", JSON.stringify(u));
}

interface Props { lang: Lang; onEnter: (user: UserProfile | null) => void; }

const L = {
  en: {
    headline: "Professional Trading Terminal",
    sub: "Real-time analysis · AI-powered signals · Multi-asset coverage",
    google: "Continue with Google",
    guest: "Get Started",
    guestNote: "No account required",
    assets: "Live Assets", tfs: "Timeframes", ai: "AI Analysis",
  },
  fr: {
    headline: "Terminal de Trading Professionnel",
    sub: "Analyse temps réel · Signaux IA · Couverture multi-actifs",
    google: "Continuer avec Google",
    guest: "Commencer",
    guestNote: "Aucun compte nécessaire",
    assets: "Actifs live", tfs: "Timeframes", ai: "Analyse IA",
  },
  ar: {
    headline: "منصة تداول احترافية",
    sub: "تحليل فوري · إشارات بالذكاء الاصطناعي · تغطية متعددة الأصول",
    google: "الدخول عبر Google",
    guest: "ابدأ الآن",
    guestNote: "لا حاجة لحساب",
    assets: "أصول حية", tfs: "إطارات زمنية", ai: "تحليل الذكاء الاصطناعي",
  },
};

const TICKERS = [
  "BTC/USD", "ETH/USD", "XAU/USD", "EUR/USD", "GBP/USD",
  "AAPL", "TSLA", "NVDA", "SPY", "XAG/USD",
];

export default function LandingPage({ lang, onEnter }: Props) {
  const lbl = L[lang] ?? L.en;
  const isRtl = lang === "ar";
  const [tickPos, setTickPos] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => setTickPos(p => p - 1), 40);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) return;
    loadGSI().then(() => {
      window.google?.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: (resp: { credential: string }) => {
          const cred = parseJwt(resp.credential);
          if (!cred) return;
          const user: UserProfile = { name: cred.name, email: cred.email, picture: cred.picture, provider: "google" };
          saveUser(user);
          // Record registration on backend (so admin can see who signed in)
          fetch("/api/auth/register", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name: user.name, email: user.email, picture: user.picture, provider: "google" }),
          }).catch(() => { /* silent */ });
          onEnter(user);
        },
      });
    });
  }, [onEnter]);

  const handleGoogle = () => {
    if (!GOOGLE_CLIENT_ID) {
      onEnter(null);
      return;
    }
    window.google?.accounts.id.prompt();
  };

  return (
    <div className="lp-root" dir={isRtl ? "rtl" : "ltr"}>
      {/* Animated grid background */}
      <div className="lp-grid-bg" />

      {/* Animated background layer: candles + particles + signals + neural net */}
      <LandingBg />

      {/* Floating ticker strip */}
      <div className="lp-ticker-strip">
        <div className="lp-ticker-inner" style={{ transform: `translateX(${tickPos % 800}px)` }}>
          {[...TICKERS, ...TICKERS, ...TICKERS].map((t, i) => (
            <span key={i} className="lp-tick-item">
              <span className="lp-tick-sym">{t}</span>
              <span className="lp-tick-dot">•</span>
            </span>
          ))}
        </div>
      </div>

      <div className="lp-center">
        {/* Logo */}
        <div className="lp-logo-wrap">
          <div className="lp-logo-ring">
            <span className="lp-logo-hex">⬡</span>
          </div>
          <div>
            <div className="lp-brand">APAI</div>
            <div className="lp-brand-sub">APPLICATION ANALYSIS PRO AI</div>
          </div>
        </div>

        {/* Headline */}
        <h1 className="lp-headline">{lbl.headline}</h1>
        <p className="lp-sub">{lbl.sub}</p>

        {/* Stats */}
        <div className="lp-stats-row">
          <div className="lp-stat">
            <div className="lp-stat-num">15+</div>
            <div className="lp-stat-lbl">{lbl.assets}</div>
          </div>
          <div className="lp-stat-divider" />
          <div className="lp-stat">
            <div className="lp-stat-num">5</div>
            <div className="lp-stat-lbl">{lbl.tfs}</div>
          </div>
          <div className="lp-stat-divider" />
          <div className="lp-stat">
            <div className="lp-stat-num">AI</div>
            <div className="lp-stat-lbl">{lbl.ai}</div>
          </div>
        </div>

        {/* Buttons */}
        <div className="lp-actions">
          <button className="lp-google-btn" onClick={handleGoogle}>
            <svg width="18" height="18" viewBox="0 0 48 48" style={{ flexShrink: 0 }}>
              <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
              <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
              <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
              <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.18 1.48-4.97 2.35-8.16 2.35-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
            </svg>
            {lbl.google}
          </button>

          <div className="lp-or"><span>or</span></div>

          <button className="lp-guest-btn" onClick={() => onEnter(null)}>
            {lbl.guest}
          </button>
          <div className="lp-guest-note">{lbl.guestNote}</div>
        </div>

        <div className="lp-footer">APAI © 2026 · Professional Trading Terminal</div>
      </div>
    </div>
  );
}
