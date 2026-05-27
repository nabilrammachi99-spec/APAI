import { useEffect, useRef, useState, useCallback } from "react";

type Flash = "up" | "down" | null;
type Category = "crypto" | "forex" | "metals";

interface Instrument {
  symbol: string;
  displayName: string;
  category: Category;
  price: number | null;
  prevPrice: number | null;
  openPrice: number | null;
  bid: number | null;
  changePct: number | null;
  lastUpdate: Date | null;
  flash: Flash;
  connected: boolean;
}

const INSTRUMENTS: Pick<Instrument, "symbol" | "displayName" | "category">[] = [
  { symbol: "XAUUSD", displayName: "XAU/USD", category: "metals" },
  { symbol: "XAGUSD", displayName: "XAG/USD", category: "metals" },
  { symbol: "BTCUSD", displayName: "BTC/USD", category: "crypto" },
  { symbol: "ETHUSD", displayName: "ETH/USD", category: "crypto" },
  { symbol: "EURUSD", displayName: "EUR/USD", category: "forex" },
  { symbol: "GBPUSD", displayName: "GBP/USD", category: "forex" },
  { symbol: "USDJPY", displayName: "USD/JPY", category: "forex" },
  { symbol: "USDCAD", displayName: "USD/CAD", category: "forex" },
];

function getDecimals(symbol: string): number {
  if (symbol === "USDJPY") return 3;
  if (symbol === "BTCUSD") return 2;
  if (symbol === "ETHUSD") return 2;
  if (symbol === "XAUUSD") return 2;
  if (symbol === "XAGUSD") return 3;
  return 5;
}

function formatPrice(price: number | null, symbol: string): string {
  if (price === null) return "—";
  return price.toFixed(getDecimals(symbol));
}

function formatChangePct(pct: number | null): string {
  if (pct === null) return "—";
  const sign = pct >= 0 ? "+" : "";
  return `${sign}${pct.toFixed(2)}%`;
}

function makeInitial(): Record<string, Instrument> {
  const map: Record<string, Instrument> = {};
  for (const inst of INSTRUMENTS) {
    map[inst.symbol] = {
      ...inst,
      price: null,
      prevPrice: null,
      openPrice: null,
      bid: null,
      changePct: null,
      lastUpdate: null,
      flash: null,
      connected: false,
    };
  }
  return map;
}

export default function App() {
  const [instruments, setInstruments] = useState<Record<string, Instrument>>(makeInitial);
  const [clock, setClock] = useState(() => new Date());
  const [binanceConnected, setBinanceConnected] = useState(false);
  const [forexFetched, setForexFetched] = useState(false);
  const flashTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const triggerFlash = useCallback((symbol: string, dir: Flash) => {
    if (flashTimers.current[symbol]) clearTimeout(flashTimers.current[symbol]);
    setInstruments((prev) => ({
      ...prev,
      [symbol]: { ...prev[symbol], flash: dir },
    }));
    flashTimers.current[symbol] = setTimeout(() => {
      setInstruments((prev) => ({
        ...prev,
        [symbol]: { ...prev[symbol], flash: null },
      }));
    }, 600);
  }, []);

  const updatePrice = useCallback(
    (symbol: string, newPrice: number, newBid?: number, changePct?: number, openPrice?: number) => {
      setInstruments((prev) => {
        const old = prev[symbol];
        if (!old) return prev;
        const dir: Flash =
          old.price !== null && newPrice !== old.price
            ? newPrice > old.price
              ? "up"
              : "down"
            : null;
        const computedChangePct =
          changePct !== undefined
            ? changePct
            : old.openPrice !== null && old.openPrice !== 0
            ? ((newPrice - old.openPrice) / old.openPrice) * 100
            : old.changePct;

        if (dir) {
          setTimeout(() => triggerFlash(symbol, dir), 0);
        }

        return {
          ...prev,
          [symbol]: {
            ...old,
            prevPrice: old.price,
            price: newPrice,
            bid: newBid !== undefined ? newBid : old.bid,
            openPrice: openPrice !== undefined ? openPrice : old.openPrice,
            changePct: computedChangePct ?? old.changePct,
            lastUpdate: new Date(),
            connected: true,
          },
        };
      });
    },
    [triggerFlash]
  );

  // Live clock
  useEffect(() => {
    const id = setInterval(() => setClock(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  // Binance: try WebSocket first, fall back to REST polling
  useEffect(() => {
    let ws: WebSocket | null = null;
    let wsAlive = true;
    let wsGotData = false;
    let restInterval: ReturnType<typeof setInterval> | null = null;
    let restAlive = true;
    let wsReconnectTimer: ReturnType<typeof setTimeout>;

    async function pollBinanceRest() {
      if (!restAlive) return;
      try {
        const res = await fetch(
          'https://api.binance.com/api/v3/ticker/24hr?symbols=["BTCUSDT","ETHUSDT"]'
        );
        if (!res.ok) throw new Error("fetch failed");
        const tickers = await res.json() as Array<{
          symbol: string; lastPrice: string; bidPrice: string;
          priceChangePercent: string; openPrice: string;
        }>;
        for (const t of tickers) {
          const sym = t.symbol === "BTCUSDT" ? "BTCUSD" : "ETHUSD";
          const price = parseFloat(t.lastPrice);
          const bid = parseFloat(t.bidPrice);
          const pct = parseFloat(t.priceChangePercent);
          const open = parseFloat(t.openPrice);
          if (!isNaN(price) && restAlive) {
            updatePrice(sym, price, bid, pct, open);
            setBinanceConnected(true);
          }
        }
      } catch (_) {
        if (restAlive) setBinanceConnected(false);
      }
    }

    function startRestFallback() {
      if (restInterval) return;
      pollBinanceRest();
      restInterval = setInterval(pollBinanceRest, 2000);
    }

    function connectWs() {
      if (!wsAlive) return;
      try {
        ws = new WebSocket(
          "wss://stream.binance.com:9443/ws/btcusdt@ticker/ethusdt@ticker"
        );

        // If WS doesn't open within 4s, fall back to REST
        const wsTimeout = setTimeout(() => {
          if (!wsGotData) startRestFallback();
        }, 4000);

        ws.onopen = () => {
          clearTimeout(wsTimeout);
          if (!wsAlive) { ws?.close(); return; }
        };

        ws.onmessage = (ev) => {
          if (!wsAlive) return;
          wsGotData = true;
          try {
            const data = JSON.parse(ev.data as string);
            const streamSymbol: string = data.s;
            const symbol = streamSymbol === "BTCUSDT" ? "BTCUSD" : "ETHUSD";
            const price = parseFloat(data.c);
            const bid = parseFloat(data.b);
            const pct = parseFloat(data.P);
            const open = parseFloat(data.x);
            if (!isNaN(price)) {
              updatePrice(symbol, price, bid, pct, open);
              setBinanceConnected(true);
            }
          } catch (_) {}
        };

        ws.onerror = () => {
          clearTimeout(wsTimeout);
          setBinanceConnected(false);
          startRestFallback();
        };

        ws.onclose = () => {
          clearTimeout(wsTimeout);
          if (!wsGotData) startRestFallback();
          setBinanceConnected(false);
          if (wsAlive && wsGotData) {
            wsReconnectTimer = setTimeout(connectWs, 3000);
          }
        };
      } catch (_) {
        startRestFallback();
      }
    }

    connectWs();

    return () => {
      wsAlive = false;
      restAlive = false;
      clearTimeout(wsReconnectTimer);
      if (restInterval) clearInterval(restInterval);
      ws?.close();
    };
  }, [updatePrice]);

  // Forex + Metals polling via free CDN currency API
  useEffect(() => {
    let alive = true;
    let prevRates: Record<string, number> | null = null;

    async function fetchRates() {
      if (!alive) return;
      try {
        // @fawazahmed0/currency-api is a free, CORS-enabled API hosted on jsDelivr CDN
        const res = await fetch(
          "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json"
        );
        if (!res.ok) throw new Error("fetch failed");
        const json = await res.json() as { usd: Record<string, number> };
        const usd = json.usd;

        // All rates are USD per X, so EURUSD = 1/usd.eur etc.
        const pairs: [string, number, string][] = [
          ["EURUSD", usd.eur ? 1 / usd.eur : 0, "eur"],
          ["GBPUSD", usd.gbp ? 1 / usd.gbp : 0, "gbp"],
          ["USDJPY", usd.jpy ?? 0, "jpy"],
          ["USDCAD", usd.cad ?? 0, "cad"],
          ["XAUUSD", usd.xau ? 1 / usd.xau : 0, "xau"],
          ["XAGUSD", usd.xag ? 1 / usd.xag : 0, "xag"],
        ];

        for (const [symbol, price] of pairs) {
          if (price > 0 && alive) {
            const prevRate = prevRates?.[symbol] ?? null;
            const openPrice = prevRate ?? price;
            updatePrice(symbol, price, price * 0.9999, undefined, openPrice);
          }
        }

        prevRates = Object.fromEntries(pairs.map(([s, p]) => [s, p]));
        setForexFetched(true);
      } catch (_) {
        // silently retry
      }
    }

    fetchRates();
    const id = setInterval(fetchRates, 15000); // poll every 15s
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [updatePrice]);

  const formatTime = (d: Date) =>
    d.toLocaleTimeString("en-US", { hour12: false });

  const anyConnected = binanceConnected || forexFetched;

  const categoryLabel: Record<Category, string> = {
    crypto: "CRYPTO",
    forex: "FX",
    metals: "METAL",
  };
  const categoryColor: Record<Category, string> = {
    crypto: "#f59e0b",
    forex: "#38bdf8",
    metals: "#fbbf24",
  };

  return (
    <div className="terminal-root">
      {/* Header */}
      <header className="terminal-header">
        <div className="header-left">
          <span className="header-title">MARKET WATCH</span>
          <span className="header-subtitle">LIVE PRICE TERMINAL</span>
        </div>
        <div className="header-center">
          <span className="clock">{formatTime(clock)}</span>
        </div>
        <div className="header-right">
          <div className={`live-badge ${anyConnected ? "live" : "disconnected"}`}>
            <span className="live-dot" />
            {anyConnected ? "LIVE" : "CONNECTING"}
          </div>
        </div>
      </header>

      {/* Table */}
      <div className="ticker-table-wrapper">
        <table className="ticker-table">
          <thead>
            <tr>
              <th className="col-instrument">INSTRUMENT</th>
              <th className="col-type">TYPE</th>
              <th className="col-bid">BID</th>
              <th className="col-price">LAST PRICE</th>
              <th className="col-change">CHANGE %</th>
              <th className="col-time">UPDATED</th>
            </tr>
          </thead>
          <tbody>
            {INSTRUMENTS.map((inst) => {
              const row = instruments[inst.symbol];
              const flash = row.flash;
              const changePct = row.changePct;
              const isPositive = (changePct ?? 0) >= 0;

              return (
                <tr
                  key={inst.symbol}
                  className={`ticker-row ${flash === "up" ? "flash-up" : flash === "down" ? "flash-down" : ""}`}
                >
                  <td className="col-instrument">
                    <span className="symbol">{inst.displayName}</span>
                  </td>
                  <td className="col-type">
                    <span
                      className="type-badge"
                      style={{ color: categoryColor[inst.category] }}
                    >
                      {categoryLabel[inst.category]}
                    </span>
                  </td>
                  <td className="col-bid">
                    <span className={`price-cell ${flash === "up" ? "price-up" : flash === "down" ? "price-down" : ""}`}>
                      {formatPrice(row.bid, inst.symbol)}
                    </span>
                  </td>
                  <td className="col-price">
                    <span className={`price-cell price-main ${flash === "up" ? "price-up" : flash === "down" ? "price-down" : ""}`}>
                      {formatPrice(row.price, inst.symbol)}
                    </span>
                  </td>
                  <td className="col-change">
                    {changePct !== null ? (
                      <span className={`change-badge ${isPositive ? "change-up" : "change-down"}`}>
                        {isPositive ? "▲" : "▼"} {formatChangePct(changePct)}
                      </span>
                    ) : (
                      <span className="change-loading">—</span>
                    )}
                  </td>
                  <td className="col-time">
                    <span className="update-time">
                      {row.lastUpdate ? row.lastUpdate.toLocaleTimeString("en-US", { hour12: false }) : "—"}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Footer */}
      <footer className="terminal-footer">
        <span>Crypto: Binance WebSocket (real-time)</span>
        <span className="footer-sep">·</span>
        <span>Forex/Metals: jsDelivr Currency API (15s refresh)</span>
        <span className="footer-sep">·</span>
        <span>UTC {new Date().getTimezoneOffset() === 0 ? "" : `offset ${-new Date().getTimezoneOffset() / 60}h`}</span>
      </footer>
    </div>
  );
}
