import { useEffect, useRef, useState, useCallback } from "react";
import CandleChart from "./CandleChart";
import AiChat from "./AiChat";
import SignalsPage from "./SignalsPage";
import AuthModal, { getStoredUser, clearUser } from "./AuthModal";
import type { UserProfile } from "./AuthModal";
import { t } from "./i18n";
import type { Lang } from "./i18n";

// ─── Types ────────────────────────────────────────────────────────────────────
interface Candle { time: number; open: number; high: number; low: number; close: number; volume: number; }
interface PatternResult { name: string; type: "bullish" | "bearish" | "neutral"; reliability: number; description: string; }
interface IndicatorValues { rsi: number | null; ema9: number | null; ema21: number | null; ema50: number | null; ema200: number | null; macdLine: number | null; macdSignal: number | null; macdHist: number | null; atr: number | null; }
interface Analysis { symbol: string; interval: string; patterns: PatternResult[]; indicators: IndicatorValues; signal: "BUY" | "SELL" | "HOLD"; confidence: number; takeProfit: number[]; stopLoss: number; entryPrice: number; }
type Category = "crypto" | "forex" | "metals";
type Flash = "up" | "down" | null;
interface Instrument { symbol: string; display: string; category: Category; price: number | null; displayPrice: number | null; changePct: number | null; flash: Flash; }

// ─── Constants ────────────────────────────────────────────────────────────────
const SYMBOLS: Pick<Instrument, "symbol" | "display" | "category">[] = [
  { symbol: "XAUUSD", display: "XAU/USD", category: "metals" },
  { symbol: "XAGUSD", display: "XAG/USD", category: "metals" },
  { symbol: "BTCUSD", display: "BTC/USD", category: "crypto" },
  { symbol: "ETHUSD", display: "ETH/USD", category: "crypto" },
  { symbol: "EURUSD", display: "EUR/USD", category: "forex"  },
  { symbol: "GBPUSD", display: "GBP/USD", category: "forex"  },
  { symbol: "USDJPY", display: "USD/JPY", category: "forex"  },
  { symbol: "USDCAD", display: "USD/CAD", category: "forex"  },
];

const TIMEFRAMES = ["1m", "5m", "15m", "1h", "4h", "1d"] as const;
type TF = typeof TIMEFRAMES[number];

const CAT_COLOR: Record<Category, string> = { crypto: "#f59e0b", forex: "#38bdf8", metals: "#fbbf24" };
const CAT_LABEL: Record<Category, string> = { crypto: "CRYPTO", forex: "FX", metals: "METAL" };

function getDecimals(sym: string): number {
  if (sym === "USDJPY") return 3;
  if (sym === "BTCUSD") return 2;
  if (sym === "ETHUSD") return 2;
  if (sym === "XAUUSD") return 2;
  if (sym === "XAGUSD") return 3;
  return 5;
}
function fmt(p: number | null, sym: string): string {
  return p === null ? "—" : p.toFixed(getDecimals(sym));
}
function fmtPct(p: number | null): string {
  if (p === null) return "—";
  return `${p >= 0 ? "+" : ""}${p.toFixed(2)}%`;
}
function pollMs(selectedTf: TF): number {
  return selectedTf === "1m" ? 8000 : selectedTf === "5m" ? 15000 : selectedTf === "15m" ? 30000 : selectedTf === "1h" ? 45000 : 60000;
}
function makeInitial(): Record<string, Instrument> {
  const m: Record<string, Instrument> = {};
  for (const s of SYMBOLS) m[s.symbol] = { ...s, price: null, displayPrice: null, changePct: null, flash: null };
  return m;
}

// Tick simulation: nudge displayPrice toward real price in small random steps
function nudge(display: number | null, real: number | null, sym: string): number | null {
  if (real === null) return display;
  if (display === null) return real;
  const dec = getDecimals(sym);
  const pip = Math.pow(10, -dec);
  const diff = real - display;
  if (Math.abs(diff) < pip * 0.5) return real;
  const step = diff * (0.1 + Math.random() * 0.2) + (Math.random() - 0.5) * pip * 2;
  return display + step;
}

// ─── App ─────────────────────────────────────────────────────────────────────
export default function App() {
  const [instruments, setInstruments] = useState<Record<string, Instrument>>(makeInitial);
  const [selected,    setSelected]    = useState("BTCUSD");
  const [activeTf,    setActiveTf]    = useState<TF>("1h");
  const [candles,     setCandles]     = useState<Candle[]>([]);
  const [analysis,    setAnalysis]    = useState<Analysis | null>(null);
  const [loading,     setLoading]     = useState(false);
  const [clock,       setClock]       = useState(() => new Date());
  const [showChat,    setShowChat]    = useState(false);
  const [showSignals, setShowSignals] = useState(false);
  const [aiInsight,   setAiInsight]   = useState<string | null>(null);
  const [aiLoading,   setAiLoading]   = useState(false);

  // ── New: language + auth ────────────────────────────────────────────────
  const [lang, setLang] = useState<Lang>(() => {
    return (localStorage.getItem("tradeai_lang") as Lang | null) ?? "en";
  });
  const [user,      setUser]      = useState<UserProfile | null>(() => getStoredUser());
  const [showAuth,  setShowAuth]  = useState(false);
  const [showLangMenu, setShowLangMenu] = useState(false);

  const changeLang = (l: Lang) => {
    setLang(l);
    localStorage.setItem("tradeai_lang", l);
    setShowLangMenu(false);
  };

  const handleSignOut = () => {
    clearUser();
    setUser(null);
  };

  const isRtl = lang === "ar";

  const flashTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const candleAbort = useRef<AbortController | null>(null);
  const realPrices  = useRef<Record<string, number | null>>({});

  // ── Clock ──────────────────────────────────────────────────────────────────
  useEffect(() => {
    const id = window.setInterval(() => setClock(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // ── Tick simulation (280ms) ────────────────────────────────────────────────
  useEffect(() => {
    const id = window.setInterval(() => {
      setInstruments(prev => {
        const next = { ...prev };
        let changed = false;
        for (const sym of Object.keys(next)) {
          const row = next[sym];
          const real = realPrices.current[sym] ?? row.price;
          const nudged = nudge(row.displayPrice, real, sym);
          if (nudged !== row.displayPrice) {
            next[sym] = { ...row, displayPrice: nudged };
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    }, 280);
    return () => window.clearInterval(id);
  }, []);

  // ── Flash helper ───────────────────────────────────────────────────────────
  const triggerFlash = useCallback((sym: string, dir: Flash) => {
    if (flashTimers.current[sym]) clearTimeout(flashTimers.current[sym]);
    setInstruments(p => ({ ...p, [sym]: { ...p[sym], flash: dir } }));
    flashTimers.current[sym] = setTimeout(() => {
      setInstruments(p => ({ ...p, [sym]: { ...p[sym], flash: null } }));
    }, 800);
  }, []);

  // ── Live prices from backend (every 10s) ──────────────────────────────────
  useEffect(() => {
    let alive = true;
    async function fetchPrices() {
      if (!alive) return;
      try {
        const res = await fetch("/api/prices");
        if (!res.ok) return;
        const data: Record<string, { price: number | null; changePct: number | null }> = await res.json();
        for (const [sym, info] of Object.entries(data)) {
          if (!info.price) continue;
          const oldReal = realPrices.current[sym];
          realPrices.current[sym] = info.price;
          const dir: Flash = oldReal !== null && oldReal !== undefined && info.price !== oldReal
            ? info.price > oldReal ? "up" : "down" : null;
          if (dir) setTimeout(() => triggerFlash(sym, dir), 0);
          setInstruments(prev => ({
            ...prev,
            [sym]: { ...prev[sym], price: info.price, changePct: info.changePct ?? prev[sym].changePct },
          }));
        }
      } catch { /* silent */ }
    }
    fetchPrices();
    const id = window.setInterval(fetchPrices, 10000);
    return () => { alive = false; window.clearInterval(id); };
  }, [triggerFlash]);

  // ── Candle data ────────────────────────────────────────────────────────────
  useEffect(() => {
    let alive = true;
    setLoading(true);
    setCandles([]);
    async function fetchCandles() {
      if (!alive) return;
      if (candleAbort.current) candleAbort.current.abort();
      const ctrl = new AbortController();
      candleAbort.current = ctrl;
      try {
        const res = await fetch(`/api/candles/${selected}/${activeTf}?limit=300`, { signal: ctrl.signal });
        if (!res.ok) throw new Error("fetch failed");
        const data: Candle[] = await res.json();
        if (alive) { setCandles(data); setLoading(false); }
      } catch (e: unknown) {
        if (e instanceof Error && e.name === "AbortError") return;
        if (alive) setLoading(false);
      }
    }
    fetchCandles();
    const id = window.setInterval(fetchCandles, pollMs(activeTf));
    return () => { alive = false; window.clearInterval(id); if (candleAbort.current) candleAbort.current.abort(); };
  }, [selected, activeTf]);

  // ── Analysis ───────────────────────────────────────────────────────────────
  useEffect(() => {
    let alive = true;
    async function fetchAnalysis() {
      if (!alive) return;
      try {
        const res = await fetch(`/api/analysis/${selected}?interval=${activeTf}`);
        if (!res.ok) return;
        const data: Analysis = await res.json();
        if (alive) setAnalysis(data);
      } catch { /* silent */ }
    }
    setAnalysis(null);
    fetchAnalysis();
    const id = window.setInterval(fetchAnalysis, 30000);
    return () => { alive = false; window.clearInterval(id); };
  }, [selected, activeTf]);

  // ── AI Quick Insight ───────────────────────────────────────────────────────
  const fetchAiInsight = useCallback(async () => {
    setAiLoading(true);
    setAiInsight(null);
    try {
      const res = await fetch("/api/ai/quick-analysis", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ symbol: selected, interval: activeTf }),
      });
      const data = await res.json() as { analysis?: string; error?: string };
      if (!res.ok || data.error) {
        if (data.error === "quota_exceeded") {
          setAiInsight("⚠ Gemini quota exceeded — enable billing at https://ai.google.dev or use a new API key.");
        } else if (data.error === "invalid_key") {
          setAiInsight("⚠ Invalid Gemini API key — check GEMINI_API_KEY in Secrets.");
        } else {
          setAiInsight("⚠ AI unavailable — check GEMINI_API_KEY.");
        }
        return;
      }
      setAiInsight(data.analysis ?? "");
    } catch {
      setAiInsight("⚠ Connection error with AI API.");
    } finally {
      setAiLoading(false);
    }
  }, [selected, activeTf]);

  // ─────────────────────────────────────────────────────────────────────────
  const sig      = analysis?.signal ?? "HOLD";
  const sigColor = sig === "BUY" ? "#00e676" : sig === "SELL" ? "#f44336" : "#64748b";
  const conf     = analysis?.confidence ?? 0;
  const selInst  = SYMBOLS.find(s => s.symbol === selected)!;
  const ind      = analysis?.indicators;
  const selRow   = instruments[selected];

  if (showSignals) {
    return (
      <>
        <SignalsPage
          onClose={() => setShowSignals(false)}
          onSelectSymbol={(sym, tf) => {
            setSelected(sym);
            setActiveTf(tf as TF);
            setShowSignals(false);
          }}
        />
        {showAuth && (
          <AuthModal lang={lang} onClose={() => setShowAuth(false)} onSignIn={u => { setUser(u); setShowAuth(false); }} />
        )}
      </>
    );
  }

  return (
    <div className={`terminal-root ${isRtl ? "rtl" : ""}`} dir={isRtl ? "rtl" : "ltr"}>

      {/* ── Auth Modal ─────────────────────────────────────────────────────── */}
      {showAuth && (
        <AuthModal
          lang={lang}
          onClose={() => setShowAuth(false)}
          onSignIn={u => { setUser(u); setShowAuth(false); }}
        />
      )}

      {/* ── Header ──────────────────────────────────────────────────────── */}
      <header className="t-header">
        <div className="t-header-left">
          <span className="t-logo">⬡</span>
          <div>
            <div className="t-title">{t(lang, "appTitle")}</div>
            <div className="t-subtitle">{t(lang, "appSub")}</div>
          </div>
        </div>
        <div className="t-header-center">
          <button className="t-nav-btn t-nav-signals" onClick={() => setShowSignals(true)}>
            <span className="t-nav-dot" />
            {t(lang, "activeSignals")}
          </button>
        </div>

        {/* Right side: clock + lang + auth */}
        <div className="t-header-right">
          <div className="t-clock">{clock.toLocaleTimeString("en-US", { hour12: false })} UTC</div>

          {/* Language selector */}
          <div className="lang-selector" style={{ position: "relative" }}>
            <button
              className="lang-btn"
              onClick={() => setShowLangMenu(m => !m)}
              title="Change language"
            >
              {lang === "en" ? "🇺🇸 EN" : lang === "fr" ? "🇫🇷 FR" : "🇸🇦 AR"}
              <span style={{ marginLeft: 4, opacity: 0.5 }}>▾</span>
            </button>
            {showLangMenu && (
              <div className="lang-menu">
                <button className={`lang-option ${lang === "en" ? "lang-active" : ""}`} onClick={() => changeLang("en")}>🇺🇸 English</button>
                <button className={`lang-option ${lang === "fr" ? "lang-active" : ""}`} onClick={() => changeLang("fr")}>🇫🇷 Français</button>
                <button className={`lang-option ${lang === "ar" ? "lang-active" : ""}`} onClick={() => changeLang("ar")}>🇸🇦 العربية</button>
              </div>
            )}
          </div>

          {/* Auth / Profile */}
          {user ? (
            <div className="auth-profile-btn" title={user.email}>
              <img src={user.picture} alt={user.name} className="auth-avatar" />
              <span className="auth-name">{user.name.split(" ")[0]}</span>
              <button className="auth-signout" onClick={handleSignOut} title={t(lang, "signOut")}>✕</button>
            </div>
          ) : (
            <button className="auth-signin-btn" onClick={() => setShowAuth(true)}>
              {t(lang, "signIn")}
            </button>
          )}

          <div className="t-live-badge">
            <span className="t-live-dot" /> LIVE
          </div>
        </div>
      </header>

      {/* ── Body ────────────────────────────────────────────────────────── */}
      <div className="t-body">

        {/* ── Watchlist ─────────────────────────────────────────────────── */}
        <aside className="t-watchlist">
          <div className="t-section-label">{t(lang, "marketWatch")}</div>
          {SYMBOLS.map(s => {
            const row = instruments[s.symbol];
            const isActive = s.symbol === selected;
            const up = (row.changePct ?? 0) >= 0;
            const displayP = row.displayPrice ?? row.price;
            return (
              <div
                key={s.symbol}
                className={`wl-row ${isActive ? "wl-active" : ""} ${row.flash === "up" ? "flash-up" : row.flash === "down" ? "flash-down" : ""}`}
                onClick={() => setSelected(s.symbol)}
              >
                <div className="wl-left">
                  <span className="wl-symbol">{s.display}</span>
                  <span className="wl-cat" style={{ color: CAT_COLOR[s.category] }}>{CAT_LABEL[s.category]}</span>
                </div>
                <div className="wl-right">
                  <span className={`wl-price ${row.flash === "up" ? "price-up" : row.flash === "down" ? "price-down" : ""}`}>
                    {fmt(displayP, s.symbol)}
                  </span>
                  {row.changePct !== null && (
                    <span className={`wl-pct ${up ? "pct-up" : "pct-down"}`}>{fmtPct(row.changePct)}</span>
                  )}
                </div>
              </div>
            );
          })}
        </aside>

        {/* ── Chart Area ────────────────────────────────────────────────── */}
        <main className="t-chart-area" style={{ position: "relative" }}>
          {/* Chart header */}
          <div className="t-chart-header">
            <div className="t-chart-symbol-info">
              <span className="t-chart-sym">{selInst.display}</span>
              <span className="t-chart-cat" style={{ color: CAT_COLOR[selInst.category] }}>{CAT_LABEL[selInst.category]}</span>
              <span className="t-chart-price">{fmt(selRow?.displayPrice ?? selRow?.price ?? null, selected)}</span>
              {selRow?.changePct !== null && selRow?.changePct !== undefined && (
                <span className={`t-chart-change ${selRow.changePct >= 0 ? "pct-up" : "pct-down"}`}>
                  {fmtPct(selRow.changePct)}
                </span>
              )}
            </div>
            <div className="t-tf-bar">
              {TIMEFRAMES.map(frame => (
                <button
                  key={frame}
                  className={`t-tf-btn ${frame === activeTf ? "active" : ""}`}
                  onClick={() => setActiveTf(frame)}
                >
                  {frame.toUpperCase()}
                </button>
              ))}
            </div>
          </div>

          {/* EMA legend + AI button */}
          <div className="t-ema-legend">
            <span style={{ color: "#38bdf8" }}>▬ EMA 9</span>
            <span style={{ color: "#f59e0b" }}>▬ EMA 21</span>
            <span style={{ color: "#a78bfa" }}>▬ EMA 50</span>
            {loading && <span className="t-loading">{t(lang, "loading")}</span>}
            <div style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
              <button
                className={`ai-insight-btn ${aiLoading ? "ai-insight-loading" : ""}`}
                onClick={fetchAiInsight}
                disabled={aiLoading}
                title="Get AI analysis of this chart"
              >
                {aiLoading ? "⟳" : "⬡"} {t(lang, "aiAnalysis")}
              </button>
              <button
                className="ai-chat-open-btn"
                onClick={() => setShowChat(c => !c)}
                title="Open AI Chat"
              >
                💬 {t(lang, "aiChat")}
              </button>
            </div>
          </div>

          {/* AI Insight banner */}
          {aiInsight && (
            <div className="ai-insight-banner">
              <div className="ai-insight-icon">⬡</div>
              <div className="ai-insight-text">{aiInsight}</div>
              <button className="ai-insight-dismiss" onClick={() => setAiInsight(null)}>✕</button>
            </div>
          )}

          {/* Chart */}
          <div className="t-chart-container">
            <CandleChart candles={candles} symbol={selected} interval={activeTf} />
          </div>

          {/* Indicator bar */}
          <div className="t-indicator-bar">
            <div className="ind-item">
              <span className="ind-label">RSI 14</span>
              <span className={`ind-value ${ind?.rsi != null ? (ind.rsi < 30 ? "val-green" : ind.rsi > 70 ? "val-red" : "val-white") : ""}`}>
                {ind?.rsi?.toFixed(1) ?? "—"}
              </span>
              {ind?.rsi != null && (
                <span className="ind-tag">
                  {ind.rsi < 30 ? t(lang, "oversold") : ind.rsi > 70 ? t(lang, "overbought") : t(lang, "neutral")}
                </span>
              )}
            </div>
            <div className="ind-sep" />
            <div className="ind-item">
              <span className="ind-label">MACD</span>
              <span className={`ind-value ${ind?.macdHist != null ? (ind.macdHist > 0 ? "val-green" : "val-red") : ""}`}>
                {ind?.macdLine?.toFixed(4) ?? "—"}
              </span>
              {ind?.macdHist != null && (
                <span className="ind-tag">{ind.macdHist > 0 ? "▲ BULL" : "▼ BEAR"}</span>
              )}
            </div>
            <div className="ind-sep" />
            <div className="ind-item">
              <span className="ind-label">ATR</span>
              <span className="ind-value val-white">{ind?.atr?.toFixed(4) ?? "—"}</span>
            </div>
            <div className="ind-sep" />
            <div className="ind-item">
              <span className="ind-label">{t(lang, "emaTrend")}</span>
              {ind?.ema9 != null && ind?.ema21 != null && ind?.ema50 != null ? (
                ind.ema9 > ind.ema21 && ind.ema21 > ind.ema50
                  ? <span className="ind-tag val-green">▲ {t(lang, "bullish")}</span>
                  : ind.ema9 < ind.ema21 && ind.ema21 < ind.ema50
                  ? <span className="ind-tag val-red">▼ {t(lang, "bearish")}</span>
                  : <span className="ind-tag">{t(lang, "mixed")}</span>
              ) : <span className="ind-value">—</span>}
            </div>
          </div>

          {/* AI Chat floating panel */}
          {showChat && (
            <AiChat
              symbol={selected}
              interval={activeTf}
              onClose={() => setShowChat(false)}
            />
          )}
        </main>

        {/* ── Analysis Panel ────────────────────────────────────────────── */}
        <aside className="t-analysis">

          {/* AI Signal */}
          <div className="t-section-label">{t(lang, "aiSignal")}</div>
          <div className="signal-box" style={{ borderColor: sigColor }}>
            <div className="signal-direction" style={{ color: sigColor }}>
              {sig === "BUY" ? `▲ ${t(lang, "buy")}` : sig === "SELL" ? `▼ ${t(lang, "sell")}` : `◆ ${t(lang, "hold")}`}
            </div>
            <div className="signal-sym">{selInst.display} · {activeTf.toUpperCase()}</div>
            <div className="signal-conf-label">{t(lang, "confidence")}</div>
            <div className="signal-conf-bar-track">
              <div className="signal-conf-bar-fill" style={{ width: `${conf}%`, background: sigColor }} />
            </div>
            <div className="signal-conf-pct" style={{ color: sigColor }}>{conf}%</div>
          </div>

          {/* Patterns */}
          <div className="t-section-label" style={{ marginTop: 14 }}>
            {t(lang, "detectedPatterns")} {analysis ? `(${analysis.patterns.length})` : ""}
          </div>
          <div className="pattern-list">
            {analysis === null ? (
              <div className="no-data">{t(lang, "analyzing")}</div>
            ) : analysis.patterns.length === 0 ? (
              <div className="no-data">{t(lang, "noPatterns")}</div>
            ) : (
              analysis.patterns.map((p, i) => (
                <div key={`${p.name}-${i}`} className={`pattern-row pattern-${p.type}`}>
                  <div className="pattern-top">
                    <span className="pattern-name">{p.name}</span>
                    <span className="pattern-rel">{p.reliability}%</span>
                  </div>
                  <div className="pattern-desc">{p.description}</div>
                </div>
              ))
            )}
          </div>

          {/* Orders / TP / SL */}
          {analysis && sig !== "HOLD" && (
            <>
              <div className="t-section-label" style={{ marginTop: 14 }}>{t(lang, "tradeOrder")}</div>
              <div className="order-box">
                <div className="order-row">
                  <span className="order-label">{t(lang, "direction")}</span>
                  <span className="order-val" style={{ color: sigColor, fontWeight: 700 }}>
                    {sig === "BUY" ? t(lang, "buy") : t(lang, "sell")}
                  </span>
                </div>
                <div className="order-row">
                  <span className="order-label">{t(lang, "entry")}</span>
                  <span className="order-val">{fmt(analysis.entryPrice, selected)}</span>
                </div>
                <div className="order-divider" />
                {analysis.takeProfit.map((tp, i) => {
                  const pct = ((tp - analysis.entryPrice) / analysis.entryPrice) * 100;
                  return (
                    <div key={i} className="order-row">
                      <span className="order-label tp-label">TP{i + 1}</span>
                      <span className="order-val tp-val">{fmt(tp, selected)}</span>
                      <span className="order-pct tp-pct">{pct >= 0 ? "+" : ""}{pct.toFixed(2)}%</span>
                    </div>
                  );
                })}
                <div className="order-divider" />
                <div className="order-row">
                  <span className="order-label sl-label">{t(lang, "stopLoss")}</span>
                  <span className="order-val sl-val">{fmt(analysis.stopLoss, selected)}</span>
                  <span className="order-pct sl-pct">
                    {(((analysis.stopLoss - analysis.entryPrice) / analysis.entryPrice) * 100).toFixed(2)}%
                  </span>
                </div>
                {analysis.takeProfit[1] != null && (() => {
                  const reward = Math.abs(analysis.takeProfit[1] - analysis.entryPrice);
                  const risk   = Math.abs(analysis.stopLoss - analysis.entryPrice);
                  return (
                    <div className="order-rr">
                      <span>{t(lang, "riskReward")}</span>
                      <span className="rr-val">1:{risk > 0 ? (reward / risk).toFixed(1) : "—"}</span>
                    </div>
                  );
                })()}
              </div>
            </>
          )}

          {/* Indicators grid */}
          <div className="t-section-label" style={{ marginTop: 14 }}>{t(lang, "indicators")}</div>
          <div className="ind-grid">
            {(["ema9", "ema21", "ema50", "ema200"] as const).map(key => (
              <div key={key} className="ind-grid-item">
                <span className="ind-g-label">{key.toUpperCase()}</span>
                <span className="ind-g-val">{ind?.[key] != null ? (ind[key] as number).toFixed(4) : "—"}</span>
              </div>
            ))}
          </div>
          <div className="ind-grid" style={{ marginTop: 5 }}>
            {[
              { label: "MACD", val: ind?.macdLine, colored: true },
              { label: "SIGNAL", val: ind?.macdSignal, colored: false },
              { label: "HIST", val: ind?.macdHist, colored: true },
              { label: "RSI", val: ind?.rsi, colored: false },
            ].map(({ label, val, colored }) => (
              <div key={label} className="ind-grid-item">
                <span className="ind-g-label">{label}</span>
                <span className={`ind-g-val ${colored && val != null ? (val > 0 ? "val-green" : "val-red") : ""}`}>
                  {val != null ? val.toFixed(4) : "—"}
                </span>
              </div>
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}
