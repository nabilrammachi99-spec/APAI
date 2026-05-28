import { useState, useEffect, useCallback } from "react";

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
}

const DISPLAY: Record<string, string> = {
  XAUUSD: "XAU/USD", XAGUSD: "XAG/USD",
  BTCUSD: "BTC/USD", ETHUSD: "ETH/USD",
  EURUSD: "EUR/USD", GBPUSD: "GBP/USD",
  USDJPY: "USD/JPY", USDCAD: "USD/CAD",
};

function fmt(p: number, sym: string): string {
  const d = sym === "USDJPY" ? 3 : sym.startsWith("BTC") ? 2 : sym.startsWith("ETH") ? 2 : sym.startsWith("XAU") ? 2 : sym.startsWith("XAG") ? 3 : 5;
  return p.toFixed(d);
}

interface Props {
  onClose: () => void;
  onSelectSymbol?: (sym: string, tf: string) => void;
}

export default function SignalsPage({ onClose, onSelectSymbol }: Props) {
  const [rows, setRows] = useState<SignalRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [lastRefresh, setLastRefresh] = useState<Date | null>(null);
  const [filter, setFilter] = useState<"ALL" | "BUY" | "SELL">("ALL");
  const [countdown, setCountdown] = useState(30);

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

  const filtered = rows.filter(r => filter === "ALL" || r.signal === filter);
  const buyCount  = rows.filter(r => r.signal === "BUY").length;
  const sellCount = rows.filter(r => r.signal === "SELL").length;
  const holdCount = rows.filter(r => r.signal === "HOLD").length;

  return (
    <div className="signals-page">
      {/* Header */}
      <div className="sp-header">
        <div className="sp-header-left">
          <div className="sp-title">ACTIVE SIGNALS</div>
          <div className="sp-sub">Multi-timeframe scan · 1H · 4H · 1D</div>
        </div>
        <div className="sp-header-right">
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

      {/* Grid */}
      <div className="sp-grid">
        {loading && rows.length === 0 ? (
          <div className="sp-loading">
            <div className="sp-loading-orb" />
            <div>Scanning all symbols across timeframes…</div>
          </div>
        ) : filtered.length === 0 ? (
          <div className="sp-empty">No {filter} signals found</div>
        ) : (
          filtered.map((row, i) => {
            const sigColor = row.signal === "BUY" ? "#00e676" : row.signal === "SELL" ? "#f44336" : "#64748b";
            const rr = row.takeProfit[1] != null
              ? (Math.abs(row.takeProfit[1] - row.entryPrice) / Math.abs(row.stopLoss - row.entryPrice)).toFixed(1)
              : null;
            return (
              <div
                key={`${row.symbol}-${row.interval}-${i}`}
                className={`sp-card sp-card-${row.signal.toLowerCase()}`}
                style={{ "--sig-color": sigColor } as React.CSSProperties}
                onClick={() => onSelectSymbol?.(row.symbol, row.interval)}
              >
                {/* Card header */}
                <div className="sp-card-header">
                  <div className="sp-card-sym">{DISPLAY[row.symbol] ?? row.symbol}</div>
                  <div className="sp-card-tf">{row.interval.toUpperCase()}</div>
                  <div className="sp-card-signal" style={{ color: sigColor }}>
                    {row.signal === "BUY" ? "▲" : row.signal === "SELL" ? "▼" : "◆"} {row.signal}
                  </div>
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
