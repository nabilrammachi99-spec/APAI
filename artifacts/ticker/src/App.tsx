import { useEffect, useRef, useState, useCallback } from "react";
import CandleChart, { type ChartType } from "./CandleChart";
import AiChat from "./AiChat";
import SignalsPage from "./SignalsPage";
import AuthModal, { getStoredUser } from "./AuthModal";
import type { UserProfile } from "./AuthModal";
import { useSession } from "./context/SessionContext";
import TickerBar from "./TickerBar";
import DeepAnalysis from "./DeepAnalysis";
import LandingPage from "./LandingPage";
import SignalAlert from "./SignalAlert";
import { Link } from "react-router-dom";
import PricingModal from "./PricingModal";
import AccountPanel from "./AccountPanel";
import { getUserTier, setUserTier, syncSubscriptionFromApi, type Tier } from "./lib/subscription";
import { t } from "./i18n";
import type { Lang } from "./i18n";
import { useChartAgent } from "./hooks/useChartAgent";
import ChartAgent from "./ChartAgent";

// ─── Types ────────────────────────────────────────────────────────────────────
interface Candle { time: number; open: number; high: number; low: number; close: number; volume: number; }
interface PatternResult { name: string; type: "bullish" | "bearish" | "neutral"; reliability: number; description: string; }
interface IndicatorValues { rsi: number | null; ema9: number | null; ema21: number | null; ema50: number | null; ema200: number | null; macdLine: number | null; macdSignal: number | null; macdHist: number | null; atr: number | null; }
interface Analysis { symbol: string; interval: string; patterns: PatternResult[]; indicators: IndicatorValues; signal: "BUY" | "SELL" | "HOLD"; confidence: number; takeProfit: number[]; stopLoss: number; entryPrice: number; }
type Category = "crypto" | "forex" | "metals" | "stock" | "index";
type Flash = "up" | "down" | null;
interface Instrument { symbol: string; display: string; category: Category; price: number | null; displayPrice: number | null; changePct: number | null; flash: Flash; }

// ─── Constants ────────────────────────────────────────────────────────────────
const SYMBOLS: Pick<Instrument, "symbol" | "display" | "category">[] = [
  // Crypto
  { symbol: "BTCUSD",  display: "BTC/USD",  category: "crypto" },
  { symbol: "ETHUSD",  display: "ETH/USD",  category: "crypto" },
  // Metals
  { symbol: "XAUUSD",  display: "XAU/USD",  category: "metals" },
  { symbol: "XAGUSD",  display: "XAG/USD",  category: "metals" },
  // Stocks
  { symbol: "AAPL",    display: "AAPL",     category: "stock"  },
  { symbol: "MSFT",    display: "MSFT",     category: "stock"  },
  { symbol: "TSLA",    display: "TSLA",     category: "stock"  },
  { symbol: "NVDA",    display: "NVDA",     category: "stock"  },
  { symbol: "AMZN",    display: "AMZN",     category: "stock"  },
  // Indices
  { symbol: "SPY",     display: "SPY",      category: "index"  },
  { symbol: "QQQ",     display: "QQQ",      category: "index"  },
  // Forex
  { symbol: "EURUSD",  display: "EUR/USD",  category: "forex"  },
  { symbol: "GBPUSD",  display: "GBP/USD",  category: "forex"  },
  { symbol: "USDJPY",  display: "USD/JPY",  category: "forex"  },
  { symbol: "USDCAD",  display: "USD/CAD",  category: "forex"  },
];

const TIMEFRAMES = ["1m", "3m", "5m", "15m", "30m", "1h", "2h", "4h", "1d", "1w"] as const;
type TF = typeof TIMEFRAMES[number];

const CHART_TYPES: { value: ChartType; label: string }[] = [
  { value: "candlestick",  label: "Candles" },
  { value: "heikin-ashi",  label: "HA"      },
  { value: "line",         label: "Line"    },
  { value: "area",         label: "Area"    },
];

const CAT_COLOR: Record<Category, string> = {
  crypto: "#f59e0b", forex: "#38bdf8", metals: "#fbbf24",
  stock: "#34d399", index: "#a78bfa",
};
const CAT_LABEL: Record<Category, string> = {
  crypto: "CRYPTO", forex: "FX", metals: "METAL",
  stock: "STOCK", index: "INDEX",
};

function getDecimals(sym: string): number {
  if (sym === "USDJPY") return 3;
  if (sym === "BTCUSD") return 2;
  if (sym === "ETHUSD") return 2;
  if (sym === "XAUUSD") return 2;
  if (sym === "XAGUSD") return 3;
  if (["AAPL","MSFT","TSLA","NVDA","AMZN","SPY","QQQ"].includes(sym)) return 2;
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
  return selectedTf === "1m" ? 8000 : selectedTf === "3m" ? 12000 : selectedTf === "5m" ? 15000 : selectedTf === "15m" ? 30000 : selectedTf === "1h" ? 45000 : 60000;
}
function makeInitial(): Record<string, Instrument> {
  const m: Record<string, Instrument> = {};
  for (const s of SYMBOLS) m[s.symbol] = { ...s, price: null, displayPrice: null, changePct: null, flash: null };
  return m;
}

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

// ─── Helper: get the last candle close price ──────────────────────────────────
function lastCandleClose(candles: Candle[]): number | null {
  if (candles.length === 0) return null;
  return [...candles].sort((a, b) => a.time - b.time).at(-1)?.close ?? null;
}

// ─── Mobile detect ────────────────────────────────────────────────────────────
type MobileTab = "chart" | "analysis" | "agent" | "chat" | "signals";

// ─── App ─────────────────────────────────────────────────────────────────────
export default function App() {
  // ── Entry gate: show landing page until user enters ────────────────────────
  const [entered, setEntered] = useState<boolean>(() =>
    !!localStorage.getItem("apai_entered") || !!getStoredUser()
  );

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
  const [chartType,   setChartType]   = useState<ChartType>("candlestick");
  const [mobileTab,   setMobileTab]   = useState<MobileTab>("chart");
  const [isMobile,    setIsMobile]    = useState(() => window.innerWidth <= 768);

  const [showDeep, setShowDeep] = useState(false);
  const [tier, setTier] = useState<Tier>(() => getUserTier());
  const [showPricing, setShowPricing] = useState(false);
  const [tierBannerDismissed, setTierBannerDismissed] = useState(false);
  const [paymentBanner, setPaymentBanner] = useState<"success" | "cancel" | null>(null);
  const [showAiMenu, setShowAiMenu] = useState(false);
  const [showAccount, setShowAccount] = useState(false);
  const aiDropRef = useRef<HTMLDivElement>(null);

  const [lang, setLang] = useState<Lang>(() => {
    return (localStorage.getItem("tradeai_lang") as Lang | null) ?? "en";
  });
  const [user,         setUser]         = useState<UserProfile | null>(() => getStoredUser());
  const [showAuth,     setShowAuth]     = useState(false);
  const [showLangMenu, setShowLangMenu] = useState(false);
  const [signalCount,  setSignalCount]  = useState(0);
  const [showUserDrop, setShowUserDrop] = useState(false);
  const userDropRef = useRef<HTMLDivElement>(null);

  // ── Server session sync ─────────────────────────────────────────────────
  const { user: sessionUser, loading: sessionLoading, signOut: serverSignOut } = useSession();

  // Sync server session → local user state; server is authoritative over localStorage
  useEffect(() => {
    if (sessionLoading) return;
    if (sessionUser) {
      // Valid server session — use it
      setUser(sessionUser);
      setEntered(true);
    } else {
      // Server session resolved as unauthenticated — clear any stale non-guest local user
      const stored = getStoredUser();
      if (stored && stored.provider !== "guest") {
        localStorage.removeItem("tradeai_user");
        localStorage.removeItem("apai_entered");
        setUser(null);
        setEntered(false);
      }
    }
  }, [sessionUser, sessionLoading]);

  // Close user dropdown on outside click
  useEffect(() => {
    if (!showUserDrop) return;
    const handler = (e: MouseEvent) => {
      if (userDropRef.current && !userDropRef.current.contains(e.target as Node)) {
        setShowUserDrop(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [showUserDrop]);

  const changeLang = (l: Lang) => {
    setLang(l);
    localStorage.setItem("tradeai_lang", l);
    setShowLangMenu(false);
  };

  const handleEnterApp = (u: UserProfile | null) => {
    if (u) setUser(u);
    localStorage.setItem("apai_entered", "1");
    setEntered(true);
  };

  const handleSignOut = async () => {
    await serverSignOut();
    setUser(null);
    setEntered(false);
  };

  const handleTierChange = (t: Tier) => {
    setUserTier(t);
    setTier(t);
  };

  // ── AI Chart Agent ─────────────────────────────────────────────────────────
  const agent = useChartAgent();
  const [showAgent, setShowAgent] = useState(false);

  const isRtl = lang === "ar";

  const flashTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const candleAbort = useRef<AbortController | null>(null);
  const realPrices  = useRef<Record<string, number | null>>({});

  // ── Mobile resize ──────────────────────────────────────────────────────────
  useEffect(() => {
    const handler = () => setIsMobile(window.innerWidth <= 768);
    window.addEventListener("resize", handler);
    return () => window.removeEventListener("resize", handler);
  }, []);

  // ── Close AI dropdown on outside click ────────────────────────────────────
  useEffect(() => {
    if (!showAiMenu) return;
    const handler = (e: MouseEvent) => {
      if (aiDropRef.current && !aiDropRef.current.contains(e.target as Node)) {
        setShowAiMenu(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [showAiMenu]);

  // ── Stripe: handle payment return + sync subscription ─────────────────────
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const payment = params.get("payment");
    if (payment === "success") {
      setPaymentBanner("success");
      window.history.replaceState({}, "", window.location.pathname);
    } else if (payment === "cancel") {
      setPaymentBanner("cancel");
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, []);

  useEffect(() => {
    if (!user?.email) return;
    syncSubscriptionFromApi(user.email).then(newTier => {
      setTier(newTier);
    });
  }, [user?.email]);

  // ── Clock ──────────────────────────────────────────────────────────────────
  useEffect(() => {
    const id = window.setInterval(() => setClock(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // ── Active signals count (polls every 60s) ─────────────────────────────────
  useEffect(() => {
    async function fetchCount() {
      try {
        const res = await fetch("/api/signals/scan");
        if (!res.ok) return;
        const data: { signal: string; confidence: number }[] = await res.json();
        setSignalCount(data.filter(r => r.signal !== "HOLD" && r.confidence > 60).length);
      } catch { /* silent */ }
    }
    fetchCount();
    const id = window.setInterval(fetchCount, 60_000);
    return () => window.clearInterval(id);
  }, []);

  // ── Tick simulation (120ms) — smooth TradingView-style movement ──────────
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
    }, 120);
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

  // ── Live prices from backend (every 10s) — all symbols for market watch ───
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

  // ── Fast price feed for selected symbol (tick-by-tick like TradingView) ───
  // Crypto: 1.5s · Metals: 3s · Stocks/Forex: 5s
  useEffect(() => {
    let alive = true;
    async function fetchFastPrice() {
      if (!alive) return;
      try {
        const res = await fetch(`/api/price/${selected}`);
        if (!res.ok) return;
        const data: { price: number; changePct: number | null } = await res.json();
        if (!data.price) return;
        const oldReal = realPrices.current[selected];
        realPrices.current[selected] = data.price;
        const dir: Flash = oldReal != null && data.price !== oldReal
          ? data.price > oldReal ? "up" : "down" : null;
        if (dir) triggerFlash(selected, dir);
        setInstruments(prev => ({
          ...prev,
          [selected]: { ...prev[selected], price: data.price, changePct: data.changePct ?? prev[selected].changePct },
        }));
      } catch { /* silent */ }
    }
    fetchFastPrice();
    const isCrypto = selected === "BTCUSD" || selected === "ETHUSD";
    const isMetals = selected === "XAUUSD" || selected === "XAGUSD";
    const ms = isCrypto ? 1500 : isMetals ? 3000 : 5000;
    const id = window.setInterval(fetchFastPrice, ms);
    return () => { alive = false; window.clearInterval(id); };
  }, [selected, triggerFlash]);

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
        const res = await fetch(`/api/candles/${selected}/${activeTf}?limit=1000`, { signal: ctrl.signal });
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
          setAiInsight("⚠ AI quota exceeded — check API key configuration.");
        } else if (data.error === "invalid_key") {
          setAiInsight("⚠ Invalid AI API key — check server configuration.");
        } else {
          setAiInsight("⚠ AI unavailable — check server configuration.");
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

  // ── Derived: real price synced to last candle close ────────────────────────
  // Used in chart header & CandleChart — always matches what's rendered on chart
  const candlePrice = lastCandleClose(candles) ?? selRow?.price ?? null;

  // ── Ticker bar items ───────────────────────────────────────────────────────
  const tickerItems = SYMBOLS.map(s => ({
    symbol: s.symbol,
    display: s.display,
    price: instruments[s.symbol]?.displayPrice ?? instruments[s.symbol]?.price ?? null,
    changePct: instruments[s.symbol]?.changePct ?? null,
  }));

  const handleSelectFromTicker = (sym: string) => {
    setSelected(sym);
    if (isMobile) setMobileTab("chart");
  };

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
          onUpgrade={() => { setShowSignals(false); setShowPricing(true); }}
        />
        {showPricing && (
          <PricingModal
            currentTier={tier}
            onClose={() => setShowPricing(false)}
            onTierChange={handleTierChange}
            email={user?.email}
          />
        )}
        {showAuth && (
          <AuthModal lang={lang} onClose={() => setShowAuth(false)} onSignIn={u => { setUser(u); setShowAuth(false); }} />
        )}
      </>
    );
  }

  // ── Chart + TF bar (shared between desktop and mobile chart tab) ──────────
  const chartPanel = (
    <main className="t-chart-area" style={{ position: "relative" }}>
      {/* Chart header */}
      <div className="t-chart-header">
        <div className="t-chart-symbol-info">
          <span className="t-chart-sym">{selInst.display}</span>
          <span className="t-chart-cat" style={{ color: CAT_COLOR[selInst.category] }}>{CAT_LABEL[selInst.category]}</span>
          {/* ✅ FIX: use candlePrice (last candle close) — always in sync with chart */}
          <span className="t-chart-price">{fmt(candlePrice, selected)}</span>
          {selRow?.changePct !== null && selRow?.changePct !== undefined && (
            <span className={`t-chart-change ${selRow.changePct >= 0 ? "pct-up" : "pct-down"}`}>
              {fmtPct(selRow.changePct)}
            </span>
          )}
        </div>
        <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
          {/* Chart type switcher */}
          <div className="chart-type-bar">
            {CHART_TYPES.map(ct => (
              <button
                key={ct.value}
                className={`chart-type-btn ${chartType === ct.value ? "chart-type-active" : ""}`}
                onClick={() => setChartType(ct.value)}
              >
                {ct.label}
              </button>
            ))}
          </div>
          {/* Timeframe bar */}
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
      </div>

      {/* EMA legend + AI tools bar */}
      <div className="t-ema-legend">
        <span style={{ color: "#38bdf8" }}>▬ <span className="ema-txt">EMA </span>9</span>
        <span style={{ color: "#f59e0b" }}>▬ <span className="ema-txt">EMA </span>21</span>
        <span style={{ color: "#a78bfa" }}>▬ <span className="ema-txt">EMA </span>50</span>
        <span style={{ color: "#ef4444" }}>▬ <span className="ema-txt">EMA </span>200</span>
        {loading && <span className="t-loading">⟳</span>}
        {/* ── AI Tools Dropdown ── */}
        <div className="ai-drop-wrap" ref={aiDropRef}>
          <button
            className={`ai-drop-trigger${showAiMenu ? " ai-drop-trigger-on" : ""}`}
            onClick={() => setShowAiMenu(v => !v)}
            title="AI Tools"
          >
            <span className="ai-drop-icon">✦</span>
            <span className="ai-drop-label">AI</span>
            <span className="ai-drop-caret">{showAiMenu ? "▴" : "▾"}</span>
          </button>
          {showAiMenu && (
            <div className="ai-drop-menu">
              <button
                className={`ai-drop-item ai-drop-insight${aiLoading ? " ai-drop-loading" : ""}`}
                onClick={() => { fetchAiInsight(); setShowAiMenu(false); }}
                disabled={aiLoading}
              >
                <span className="ai-drop-item-icon">🔍</span>
                <div>
                  <div className="ai-drop-item-name">{aiLoading ? "Analyzing…" : "Insight"}</div>
                  <div className="ai-drop-item-desc">Quick AI chart analysis</div>
                </div>
              </button>
              <button
                className="ai-drop-item ai-drop-deep"
                onClick={() => { setShowDeep(true); setShowAiMenu(false); }}
              >
                <span className="ai-drop-item-icon">🧠</span>
                <div>
                  <div className="ai-drop-item-name">Deep Analysis</div>
                  <div className="ai-drop-item-desc">Multi-timeframe breakdown</div>
                </div>
              </button>
              <button
                className={`ai-drop-item ai-drop-chat${showChat ? " ai-drop-item-on" : ""}`}
                onClick={() => { isMobile ? setMobileTab("chat") : setShowChat(c => !c); setShowAiMenu(false); }}
              >
                <span className="ai-drop-item-icon">💬</span>
                <div>
                  <div className="ai-drop-item-name">Chat</div>
                  <div className="ai-drop-item-desc">Ask anything about the chart</div>
                </div>
              </button>
              <button
                className={`ai-drop-item ai-drop-agent${showAgent ? " ai-drop-item-on" : ""}`}
                onClick={() => { isMobile ? setMobileTab("agent") : setShowAgent(v => !v); setShowAiMenu(false); }}
              >
                <span className="ai-drop-item-icon">🤖</span>
                <div>
                  <div className="ai-drop-item-name">Agent</div>
                  <div className="ai-drop-item-desc">Autonomous chart markup</div>
                </div>
              </button>
            </div>
          )}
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
        {/* ✅ FIX: pass candlePrice (last candle close) — eliminates nudge/chart desync */}
        <CandleChart candles={candles} symbol={selected} interval={activeTf} chartType={chartType} price={candlePrice} agentDrawings={agent.drawings} />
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

      {/* AI Chat floating panel (desktop only) */}
      {showChat && !isMobile && (
        <AiChat
          symbol={selected}
          interval={activeTf}
          onClose={() => setShowChat(false)}
        />
      )}

      {/* AI Chart Agent panel (desktop only) */}
      {showAgent && !isMobile && (
        <ChartAgent
          symbol={selected}
          timeframe={activeTf}
          agent={agent}
          onClose={() => setShowAgent(false)}
        />
      )}
    </main>
  );

  // ── Analysis panel content ─────────────────────────────────────────────────
  const analysisPanel = (
    <aside className="t-analysis">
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
  );

  // Show landing page if not yet entered — placed here so ALL hooks above run unconditionally
  if (!entered) {
    return <LandingPage lang={lang} onEnter={handleEnterApp} />;
  }

  return (
    <div className={`terminal-root ${isRtl ? "rtl" : ""}`} dir={isRtl ? "rtl" : "ltr"}>

      {showAuth && (
        <AuthModal
          lang={lang}
          onClose={() => setShowAuth(false)}
          onSignIn={u => { setUser(u); setShowAuth(false); }}
        />
      )}

      {showDeep && (
        <DeepAnalysis
          symbol={selected}
          display={selInst.display}
          decimals={getDecimals(selected)}
          lang={lang}
          onClose={() => setShowDeep(false)}
        />
      )}

      {showPricing && (
        <PricingModal
          currentTier={tier}
          onClose={() => setShowPricing(false)}
          onTierChange={handleTierChange}
          email={user?.email}
        />
      )}

      {paymentBanner && (
        <div className={`payment-banner payment-banner-${paymentBanner}`}>
          {paymentBanner === "success"
            ? "✓ Payment successful! Your subscription is now active."
            : "Payment cancelled — you can subscribe anytime."}
          <button className="payment-banner-close" onClick={() => setPaymentBanner(null)}>✕</button>
        </div>
      )}

      {showAccount && (
        <AccountPanel
          user={user}
          lang={lang}
          tier={tier}
          onClose={() => setShowAccount(false)}
          onChangeLang={changeLang}
          onUpgrade={() => { setShowAccount(false); setShowPricing(true); }}
          onSignOut={handleSignOut}
        />
      )}

      <SignalAlert
        onSelect={(sym, tf) => {
          setSelected(sym);
          setActiveTf(tf as TF);
        }}
      />

      {/* ── Ticker Bar ──────────────────────────────────────────────────── */}
      <TickerBar items={tickerItems} onSelect={handleSelectFromTicker} />

      {/* ── Free plan banner ─────────────────────────────────────────────── */}
      {tier === "free" && !tierBannerDismissed && (
        <div className="tier-banner">
          <span className="tier-banner-icon">🔒</span>
          <span className="tier-banner-text">
            You are on the <strong>Free plan</strong> — 3 symbols, 4H/1D only, delayed signals
          </span>
          <button className="tier-banner-upgrade" onClick={() => setShowPricing(true)}>
            Upgrade Now
          </button>
          <button className="tier-banner-dismiss" onClick={() => setTierBannerDismissed(true)}>✕</button>
        </div>
      )}

      {/* ── Header ──────────────────────────────────────────────────────── */}
      <header className="t-header">
        <div className="t-header-left">
          <span className="t-logo">⬡</span>
          <div>
            <div className="t-title">{t(lang, "appTitle")}</div>
            <div className="t-subtitle" style={{ display: isMobile ? "none" : undefined }}>
              APPLICATION ANALYSIS PRO AI
            </div>
          </div>
        </div>
        <div className="t-header-center">
          {!isMobile && (
            <>
              <button className="t-nav-btn t-nav-signals" onClick={() => setShowSignals(true)}>
                <span className={`t-nav-dot ${signalCount > 0 ? "t-nav-dot-live" : ""}`} />
                {t(lang, "activeSignals")}
                {signalCount > 0 && (
                  <span className="t-sig-badge">{signalCount}</span>
                )}
              </button>
              <Link to="/about" className="t-nav-btn t-nav-page">About</Link>
              <Link to="/pricing" className="t-nav-btn t-nav-page">Pricing</Link>
              <Link to="/dashboard" className="t-nav-btn t-nav-page">Dashboard</Link>
            </>
          )}
        </div>

        <div className="t-header-right">
          <div className="t-clock" style={{ display: isMobile ? "none" : undefined }}>
            {clock.toLocaleTimeString("en-US", { hour12: false })} UTC
          </div>

          <div className="lang-selector" style={{ position: "relative" }}>
            <button
              className="lang-btn"
              onClick={() => setShowLangMenu(m => !m)}
              title="Change language"
            >
              {lang === "en" ? "🇺🇸" : lang === "fr" ? "🇫🇷" : "🇸🇦"}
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

          {user ? (
            <div className="user-nav-wrap" ref={userDropRef}>
              <button className="user-nav-btn" onClick={() => setShowUserDrop(v => !v)}>
                {user.picture
                  ? <img src={user.picture} alt={user.name} className="user-nav-img" />
                  : <span className="user-nav-initials">
                      {user.name.split(" ").map((w: string) => w[0]).join("").slice(0, 2).toUpperCase()}
                    </span>
                }
                {!isMobile && <span className="user-nav-name">{user.name.split(" ")[0]}</span>}
                {!isMobile && <span className="user-nav-caret">{showUserDrop ? "▴" : "▾"}</span>}
              </button>
              {showUserDrop && (
                <div className="user-drop-menu">
                  <Link to="/profile" className="user-drop-item" onClick={() => setShowUserDrop(false)}>
                    <span className="user-drop-item-icon">👤</span> Profile
                  </Link>
                  <button
                    className="user-drop-item"
                    onClick={() => { setShowAccount(true); setShowUserDrop(false); }}
                  >
                    <span className="user-drop-item-icon">⚙</span> Settings
                  </button>
                  <div className="user-drop-divider" />
                  <button
                    className="user-drop-item user-drop-signout"
                    onClick={() => { void handleSignOut(); setShowUserDrop(false); }}
                  >
                    <span className="user-drop-item-icon">→</span> Sign out
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button className="auth-signin-btn" onClick={() => setShowAuth(true)}>
              {t(lang, "signIn")}
            </button>
          )}

          {/* Settings / Account button */}
          <button
            className={`acct-nav-btn${showAccount ? " acct-nav-btn-on" : ""}`}
            onClick={() => setShowAccount(v => !v)}
            title="Account & Settings"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="3"/>
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>
            </svg>
          </button>

          <div className="t-live-badge">
            <span className="t-live-dot" /> {!isMobile && "LIVE"}
          </div>
        </div>
      </header>

      {/* ── Desktop: three-panel layout ──────────────────────────────────── */}
      {!isMobile ? (
        <div className="t-body">
          {/* Watchlist */}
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

          {chartPanel}
          {analysisPanel}
        </div>
      ) : (
        /* ── Mobile: tab-based layout ──────────────────────────────────── */
        <div className="t-body mobile-body">
          {mobileTab === "chart" && chartPanel}
          {mobileTab === "analysis" && (
            <div style={{ flex: 1, overflowY: "auto" }}>
              {analysisPanel}
            </div>
          )}
          {mobileTab === "agent" && (
            <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
              <ChartAgent
                symbol={selected}
                timeframe={activeTf}
                agent={agent}
                mode="fullscreen"
                onClose={() => setMobileTab("chart")}
              />
            </div>
          )}
          {mobileTab === "chat" && (
            <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
              <AiChat
                symbol={selected}
                interval={activeTf}
                onClose={() => setMobileTab("chart")}
              />
            </div>
          )}
          {mobileTab === "signals" && (
            <SignalsPage
              onClose={() => setMobileTab("chart")}
              onSelectSymbol={(sym, tf) => {
                setSelected(sym);
                setActiveTf(tf as TF);
                setMobileTab("chart");
              }}
              onUpgrade={() => { setMobileTab("chart"); setShowPricing(true); }}
            />
          )}

          {/* Mobile bottom nav */}
          <nav className="mobile-nav">
            <button className={`mobile-nav-btn ${mobileTab === "chart" ? "mobile-nav-active" : ""}`} onClick={() => setMobileTab("chart")}>
              <span className="mobile-nav-icon">📊</span>
              <span className="mobile-nav-label">Chart</span>
            </button>
            <button className={`mobile-nav-btn ${mobileTab === "analysis" ? "mobile-nav-active" : ""}`} onClick={() => setMobileTab("analysis")}>
              <span className="mobile-nav-icon">📋</span>
              <span className="mobile-nav-label">Analysis</span>
            </button>
            <button className={`mobile-nav-btn ${mobileTab === "agent" ? "mobile-nav-active mobile-nav-agent" : ""}`} onClick={() => setMobileTab("agent")}>
              <span className="mobile-nav-icon">⬢</span>
              <span className="mobile-nav-label">Agent</span>
            </button>
            <button className={`mobile-nav-btn ${mobileTab === "chat" ? "mobile-nav-active" : ""}`} onClick={() => setMobileTab("chat")}>
              <span className="mobile-nav-icon">💬</span>
              <span className="mobile-nav-label">Chat</span>
            </button>
            <button className={`mobile-nav-btn ${mobileTab === "signals" ? "mobile-nav-active" : ""}`} onClick={() => setMobileTab("signals")}>
              <span className="mobile-nav-icon">⚡</span>
              <span className="mobile-nav-label">Signals</span>
            </button>
          </nav>
        </div>
      )}
    </div>
  );
}