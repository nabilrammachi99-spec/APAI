import { Router } from "express";
import { getCandles, SUPPORTED_SYMBOLS } from "../lib/candleFetcher.js";

const router = Router();

let priceCache: { data: unknown; ts: number } | null = null;
const CACHE_MS = 8_000;

// Metals that have accurate spot prices on stooq.com (GC=F is futures, not spot)
const STOOQ_SPOT: Record<string, string> = {
  XAUUSD: "xauusd",
  XAGUSD: "xagusd",
};

// Crypto: Kraken public API (not geo-blocked, real-time prices)
// Maps our symbol → Kraken pair name → Kraken response key
const KRAKEN_CRYPTO: { sym: string; pair: string; resultKey: string }[] = [
  { sym: "BTCUSD", pair: "XBTUSD",  resultKey: "XXBTZUSD" },
  { sym: "ETHUSD", pair: "ETHUSD",  resultKey: "XETHZUSD" },
];

async function fetchKrakenPrices(): Promise<Record<string, { price: number | null; changePct: number | null }>> {
  try {
    const pairs = KRAKEN_CRYPTO.map(c => c.pair).join(",");
    const res = await fetch(`https://api.kraken.com/0/public/Ticker?pair=${pairs}`, {
      signal: AbortSignal.timeout(5000),
      headers: { "User-Agent": "Mozilla/5.0" },
    });
    if (!res.ok) return {};
    const data = await res.json() as { result?: Record<string, { c: string[]; o: string }> };
    const out: Record<string, { price: number | null; changePct: number | null }> = {};
    for (const { sym, resultKey } of KRAKEN_CRYPTO) {
      const entry = data.result?.[resultKey];
      if (!entry) continue;
      const price = parseFloat(entry.c?.[0] ?? "");
      const open  = parseFloat(entry.o ?? "");
      if (isNaN(price) || price <= 0) continue;
      const changePct = !isNaN(open) && open > 0 ? ((price - open) / open) * 100 : null;
      out[sym] = { price, changePct };
    }
    return out;
  } catch {
    return {};
  }
}

async function fetchStooqPrice(sym: string): Promise<{ price: number | null; changePct: number | null }> {
  try {
    const res = await fetch(
      `https://stooq.com/q/l/?s=${sym}&f=sd2t2ohlcv&e=csv`,
      { signal: AbortSignal.timeout(6000), headers: { "User-Agent": "Mozilla/5.0" } }
    );
    if (!res.ok) return { price: null, changePct: null };
    // Strip all \r first, then split — handles both CRLF and LF
    const lines = (await res.text())
      .replace(/\r/g, "")
      .split("\n")
      .map(l => l.trim())
      .filter(l => l && !l.startsWith("Symbol") && !l.startsWith("Data"));
    // Parse from the LAST non-empty data line (most recent)
    for (let i = lines.length - 1; i >= 0; i--) {
      const v = lines[i].split(",");
      if (v.length < 7) continue;
      const close = parseFloat(v[6]);  // Close at index 6
      const open  = parseFloat(v[3]);  // Open  at index 3
      if (!isNaN(close) && close > 0) {
        const changePct = !isNaN(open) && open > 0 ? ((close - open) / open) * 100 : null;
        return { price: close, changePct };
      }
    }
    return { price: null, changePct: null };
  } catch {
    return { price: null, changePct: null };
  }
}

router.get("/prices", async (_req, res) => {
  if (priceCache && Date.now() - priceCache.ts < CACHE_MS) {
    res.json(priceCache.data);
    return;
  }

  // Fetch Kraken crypto prices in one batch call (faster & more real-time)
  const krakenData = await fetchKrakenPrices();

  const results = await Promise.allSettled(
    SUPPORTED_SYMBOLS.map(async (symbol) => {
      // Crypto: use Kraken real-time prices (more accurate than Yahoo Finance)
      if (krakenData[symbol]) {
        return { symbol, ...krakenData[symbol] };
      }

      // Metals: use stooq.com for accurate spot price
      if (STOOQ_SPOT[symbol]) {
        const { price, changePct } = await fetchStooqPrice(STOOQ_SPOT[symbol]);
        return { symbol, price, changePct };
      }

      // All others: use 1m candles for live price, 1d for daily change%
      const [minuteCandles, dailyCandles] = await Promise.allSettled([
        getCandles(symbol, "1m", 5),
        getCandles(symbol, "1d", 2),
      ]);

      let price: number | null = null;
      let changePct: number | null = null;

      if (minuteCandles.status === "fulfilled" && minuteCandles.value.length > 0) {
        price = minuteCandles.value[minuteCandles.value.length - 1].close;
      }
      if (price === null && dailyCandles.status === "fulfilled" && dailyCandles.value.length > 0) {
        price = dailyCandles.value[dailyCandles.value.length - 1].close;
      }

      if (dailyCandles.status === "fulfilled" && dailyCandles.value.length >= 2) {
        const prevClose = dailyCandles.value[dailyCandles.value.length - 2].close;
        if (price !== null && prevClose > 0) changePct = ((price - prevClose) / prevClose) * 100;
      } else if (dailyCandles.status === "fulfilled" && dailyCandles.value.length === 1) {
        const today = dailyCandles.value[0];
        if (price !== null && today.open > 0) changePct = ((price - today.open) / today.open) * 100;
      }

      return { symbol, price, changePct };
    })
  );

  const data: Record<string, { price: number | null; changePct: number | null }> = {};
  for (const r of results) {
    if (r.status === "fulfilled" && r.value) {
      data[r.value.symbol] = { price: r.value.price, changePct: r.value.changePct };
    }
  }

  priceCache = { data, ts: Date.now() };
  res.json(data);
});

export default router;
