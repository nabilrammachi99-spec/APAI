import { useState, useEffect, useRef } from "react";

export interface Alert {
  id: string;
  symbol: string;
  display: string;
  interval: string;
  signal: "BUY" | "SELL";
  confidence: number;
  price: number;
  ts: number;
}

interface Props {
  onSelect?: (symbol: string, interval: string) => void;
}

const DISPLAY: Record<string, string> = {
  BTCUSD: "BTC/USD", ETHUSD: "ETH/USD", XAUUSD: "XAU/USD", XAGUSD: "XAG/USD",
  AAPL: "AAPL", MSFT: "MSFT", TSLA: "TSLA", NVDA: "NVDA", AMZN: "AMZN",
  SPY: "SPY", QQQ: "QQQ", EURUSD: "EUR/USD", GBPUSD: "GBP/USD",
  USDJPY: "USD/JPY", USDCAD: "USD/CAD",
};

const PREV_KEY = "apai_prev_signals";

export default function SignalAlert({ onSelect }: Props) {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const prevRef = useRef<Record<string, string>>(
    JSON.parse(localStorage.getItem(PREV_KEY) ?? "{}")
  );

  useEffect(() => {
    let alive = true;
    async function scan() {
      if (!alive) return;
      try {
        const res = await fetch("/api/signals/scan");
        if (!res.ok) return;
        const data: { symbol: string; interval: string; signal: string; confidence: number; entryPrice: number }[] = await res.json();
        const prev = prevRef.current;
        const newAlerts: Alert[] = [];
        const updated: Record<string, string> = { ...prev };

        for (const row of data) {
          if (row.signal === "HOLD") continue;
          if (row.confidence < 68) continue;
          const key = `${row.symbol}:${row.interval}`;
          if (prev[key] !== row.signal) {
            updated[key] = row.signal;
            newAlerts.push({
              id: `${key}:${Date.now()}`,
              symbol: row.symbol,
              display: DISPLAY[row.symbol] ?? row.symbol,
              interval: row.interval,
              signal: row.signal as "BUY" | "SELL",
              confidence: row.confidence,
              price: row.entryPrice,
              ts: Date.now(),
            });
          }
        }

        prevRef.current = updated;
        localStorage.setItem(PREV_KEY, JSON.stringify(updated));

        if (newAlerts.length > 0) {
          setAlerts(prev => [...newAlerts.slice(0, 3), ...prev].slice(0, 5));
        }
      } catch { /* silent */ }
    }

    scan();
    const id = window.setInterval(scan, 30_000);
    return () => { alive = false; window.clearInterval(id); };
  }, []);

  const dismiss = (id: string) => setAlerts(prev => prev.filter(a => a.id !== id));

  if (alerts.length === 0) return null;

  return (
    <div className="sa-container">
      {alerts.map(a => (
        <div
          key={a.id}
          className={`sa-toast ${a.signal === "BUY" ? "sa-buy" : "sa-sell"}`}
          onClick={() => { onSelect?.(a.symbol, a.interval); dismiss(a.id); }}
        >
          <div className="sa-icon">{a.signal === "BUY" ? "▲" : "▼"}</div>
          <div className="sa-body">
            <div className="sa-top">
              <span className="sa-sig">{a.signal}</span>
              <span className="sa-sym">{a.display}</span>
              <span className="sa-tf">{a.interval.toUpperCase()}</span>
            </div>
            <div className="sa-bot">
              <span className="sa-conf">{a.confidence}% confidence</span>
              <span className="sa-price">{a.price.toLocaleString()}</span>
            </div>
          </div>
          <button className="sa-dismiss" onClick={e => { e.stopPropagation(); dismiss(a.id); }}>✕</button>
        </div>
      ))}
    </div>
  );
}
