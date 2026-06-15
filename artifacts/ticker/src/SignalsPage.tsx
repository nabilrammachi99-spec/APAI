import { useState, useEffect, useCallback } from "react";
import { getUserTier, canAccessSymbol, getTierRequired, type Tier } from "./lib/subscription";

interface SignalRow {
  symbol: string;
  interval: string;
  signal: "BUY" | "SELL" | "HOLD";
  confidence: number;
  entryPrice: number;
  takeProfit: number[];
  stopLoss: number;
  patterns: string[];
  rsi: number | null;
  trend: "bullish" | "bearish" | "mixed";
  tier_required: Tier;
  weak?: boolean;
  consolidating?: boolean;
}

const DISPLAY: Record<string, string> = {
  XAUUSD: "XAU/USD", XAGUSD: "XAG/USD",
  BTCUSD: "BTC/USD", ETHUSD: "ETH/USD",
  EURUSD: "EUR/USD", GBPUSD: "GBP/USD",
  USDJPY: "USD/JPY", USDCAD: "USD/CAD",
  AAPL: "AAPL", MSFT: "MSFT", TSLA: "TSLA",
  NVDA: "NVDA", AMZN: "AMZN", SPY: "SPY", QQQ: "QQQ",
};

function fmt(p: number, sym: string): string {
  const d = sym === "USDJPY" ? 3 : sym.startsWith("BTC") ? 2 : sym.startsWith("ETH") ? 2
    : sym.startsWith("XAU") ? 2 : sym.startsWith("XAG") ? 3 : 5;
  return p.toFixed(d);
}

const TF_TABS = ["ALL", "1m", "5m", "15m", "30m", "1h", "4h", "1d"] as const;
type TFTab = typeof TF_TABS[number];

const TIER_COLOR: Record<Tier, string> = {
  free: "#64748b",
  pro: "#00e676",
  premium: "#f59e0b",
};

interface Props {
  onClose: () => void;
  onSelectSymbol?: (sym: string, tf: string) => void;
  onUpgrade?: () => void;
}

export default function SignalsPage({ onClose, onSelectSymbol, onUpgrade }: Props) {
  const [rows, setRows] = useState<SignalRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [lastRefresh, setLastRefresh] = useState<Date | null>(null);
  const [filter, setFilter] = useState<"ALL" | "BUY" | "SELL">("ALL");
  const [tfTab, setTfTab] = useState<TFTab>("ALL");
  const [countdown, setCountdown] = useState(30);
  const [tier] = useState<Tier>(() => getUserTier());

  const fetch_ = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/signals/scan");
      if (!res.ok) return;
      const data: SignalRow[] = await res.json();
      setRows(data);
      setLastRefresh(new Date());
      setCountdown(30);
    } catch { /* silent */ } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetch_();
    const id = window.setInterval(fetch_, 30000);
    return () => window.clearInterval(id);
  }, [fetch_]);

  useEffect(() => {
    const id = window.setInterval(() => setCountdown(c => Math.max(0, c - 1)), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Apply direction + TF tab filters (show all including locked — just style them differently)
  const filtered = rows.filter(r => {
    if (filter !== "ALL" && r.signal !== filter) return false;
    if (tfTab !== "ALL" && r.interval !== tfTab) return false;
    return true;
  });

  const buyCount  = rows.filter(r => r.signal === "BUY").length;
  const sellCount = rows.filter(r => r.signal === "SELL").length;
  const holdCount = rows.filter(r => r.signal === "HOLD").length;

  function isLocked(row: SignalRow): boolean {
    const tfTier = getTierRequired(row.interval);
    if (tfTier === "premium" && tier !== "premium") return true;
    if (tfTier === "pro" && tier === "free") return true;
    if (!canAccessSymbol(row.symbol, tier)) return true;
    return false;
  }

  return (
    <div className="signals-page">
      {/* Header */}
      <div className="sp-header">
        <div className="sp-header-left">
          <div className="sp-title">ACTIVE SIGNALS</div>
          <div className="sp-sub">Multi-timeframe scan · 1M · 5M · 15M · 30M · 1H · 4H · 1D</div>
        </div>
        <div className="sp-header-right">
          <div className="sp-tier-badge" style={{ color: TIER_COLOR[tier], borderColor: TIER_COLOR[tier] + "44" }}>
            {tier.toUpperCase()}
          </div>
          <div className="sp-refresh-info">
            {loading
              ? <span className="sp-scanning">⟳ Scanning…</span>
              : <span className="sp-next">Refresh in {countdown}s</span>
            }
            {lastRefresh && <span className="sp-last">Last: {lastRefresh.toLocaleTimeString("en-US", { hour12: false })}</span>}
          </div>
          <button className="sp-manual-refresh" onClick={() => { fetch_(); setCountdown(30); }} disabled={loading}>
            ↺ REFRESH
          </button>
          <button className="ai-chat-close" onClick={onClose}>✕</button>
        </div>
      </div>

      {/* Summary bar */}
      <div className="sp-summary">
        <div className="sp-sum-item sp-sum-buy" onClick={() => setFilter(f => f === "BUY" ? "ALL" : "BUY")}>
          <span className="sp-sum-count">{buyCount}</span>
          <span className="sp-sum-label">▲ BUY</span>
        </div>
        <div className="sp-sum-item sp-sum-sell" onClick={() => setFilter(f => f === "SELL" ? "ALL" : "SELL")}>
          <span className="sp-sum-count">{sellCount}</span>
          <span className="sp-sum-label">▼ SELL</span>
        </div>
        <div className="sp-sum-item sp-sum-hold" onClick={() => setFilter("ALL")}>
          <span className="sp-sum-count">{holdCount}</span>
          <span className="sp-sum-label">◆ HOLD</span>
        </div>
        <div className="sp-filter-btns">
          {(["ALL", "BUY", "SELL"] as const).map(f => (
            <button key={f} className={`sp-filter-btn ${filter === f ? "sp-filter-active" : ""}`} onClick={() => setFilter(f)}>
              {f}
            </button>
          ))}
        </div>
      </div>

      {/* Timeframe tab bar */}
      <div className="sp-tf-tabs">
        {TF_TABS.map(tf => {
          const required = tf === "ALL" ? "free" : getTierRequired(tf);
          const locked = required === "premium" && tier !== "premium"
            || required === "pro" && tier === "free";
          return (
            <button
              key={tf}
              className={`sp-tf-tab ${tfTab === tf ? "sp-tf-tab-active" : ""} ${locked ? "sp-tf-tab-locked" : ""}`}
              onClick={() => setTfTab(tf)}
              title={locked ? `Requires ${required.toUpperCase()} plan` : undefined}
            >
              {tf.toUpperCase()}
              {locked && <span className="sp-tf-lock-icon">🔒</span>}
            </button>
          );
        })}
      </div>

      {/* Grid */}
      <div className="sp-grid">
        {loading && rows.length === 0 ? (
          <div className="sp-loading">
            <div className="sp-loading-orb" />
            <div>Scanning all symbols across timeframes…</div>
          </div>
        ) : filtered.length === 0 ? (
          <div className="sp-empty">No {filter !== "ALL" ? filter + " " : ""}signals{tfTab !== "ALL" ? ` on ${tfTab.toUpperCase()}` : ""}</div>
        ) : (
          filtered.map((row, i) => {
            const locked = isLocked(row);
            const sigColor = locked ? "#334155" : row.signal === "BUY" ? "#00e676" : row.signal === "SELL" ? "#f44336" : "#64748b";
            const rr = row.takeProfit[1] != null
              ? (Math.abs(row.takeProfit[1] - row.entryPrice) / Math.abs(row.stopLoss - row.entryPrice)).toFixed(1)
              : null;
            const tierReq = row.tier_required;

            return (
              <div
                key={`${row.symbol}-${row.interval}-${i}`}
                className={`sp-card sp-card-${locked ? "locked" : row.signal.toLowerCase()} ${locked ? "sp-card-locked" : ""}`}
                style={{ "--sig-color": sigColor } as React.CSSProperties}
                onClick={() => !locked && onSelectSymbol?.(row.symbol, row.interval)}
              >
                {/* Lock overlay */}
                {locked && (
                  <div className="sp-lock-overlay">
                    <div className="sp-lock-icon">🔒</div>
                    <div className="sp-lock-text">
                      {tierReq.toUpperCase()} PLAN REQUIRED
                    </div>
                    {onUpgrade && (
                      <button className="sp-lock-upgrade" onClick={e => { e.stopPropagation(); onUpgrade(); }}>
                        UPGRADE
                      </button>
                    )}
                  </div>
                )}

                {/* Card header */}
                <div className="sp-card-header">
                  <div className="sp-card-sym">{DISPLAY[row.symbol] ?? row.symbol}</div>
                  <div className="sp-card-tf">{row.interval.toUpperCase()}</div>
                  <div className="sp-card-signal" style={{ color: sigColor }}>
                    {row.signal === "BUY" ? "▲" : row.signal === "SELL" ? "▼" : "◆"} {row.signal}
                  </div>
                  {row.weak && <span className="sp-weak-chip">WEAK</span>}
                  {row.consolidating && <span className="sp-consol-chip">CONSOL.</span>}
                </div>

                {/* Confidence bar */}
                <div className="sp-conf-track">
                  <div className="sp-conf-fill" style={{ width: `${row.confidence}%`, background: sigColor }} />
                </div>
                <div className="sp-conf-label">
                  <span style={{ color: sigColor }}>{row.confidence}% confidence</span>
                  <span className={`sp-trend sp-trend-${row.trend}`}>
                    {row.trend === "bullish" ? "▲" : row.trend === "bearish" ? "▼" : "—"} {row.trend.toUpperCase()}
                  </span>
                </div>

                {/* Levels */}
                <div className="sp-levels">
                  <div className="sp-level-row">
                    <span className="sp-level-label">ENTRY</span>
                    <span className="sp-level-val">{fmt(row.entryPrice, row.symbol)}</span>
                  </div>
                  <div className="sp-level-row">
                    <span className="sp-level-label tp-label">TP1</span>
                    <span className="sp-level-val tp-val">{fmt(row.takeProfit[0], row.symbol)}</span>
                    {rr && <span className="sp-rr">R:R 1:{rr}</span>}
                  </div>
                  <div className="sp-level-row">
                    <span className="sp-level-label sl-label">SL</span>
                    <span className="sp-level-val sl-val">{fmt(row.stopLoss, row.symbol)}</span>
                  </div>
                </div>

                {/* Indicators */}
                <div className="sp-inds">
                  {row.rsi != null && (
                    <span className={`sp-ind-chip ${row.rsi < 30 ? "chip-green" : row.rsi > 70 ? "chip-red" : "chip-gray"}`}>
                      RSI {row.rsi.toFixed(1)}
                    </span>
                  )}
                  {row.patterns.slice(0, 2).map((p, j) => (
                    <span key={j} className="sp-ind-chip chip-blue">{p}</span>
                  ))}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
