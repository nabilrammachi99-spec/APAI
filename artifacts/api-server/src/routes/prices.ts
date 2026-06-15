import { Router } from "express";
import { getCandles, SUPPORTED_SYMBOLS } from "../lib/candleFetcher.js";

const router = Router();

let priceCache: { data: unknown; ts: number } | null = null;
const CACHE_MS = 8_000;

// Crypto: Kraken public API (not geo-blocked, real-time prices)
const KRAKEN_CRYPTO: { sym: string; pair: string; resultKey: string }[] = [
  { sym: "BTCUSD", pair: "XBTUSD",  resultKey: "XXBTZUSD" },
  { sym: "ETHUSD", pair: "ETHUSD",  resultKey: "XETHZUSD" },
];

// Metals: gold-api.com gives accurate spot price (stooq blocked, GC=F is futures)
const GOLD_API_METALS: Record<string, string> = {
  XAUUSD: "XAU",
  XAGUSD: "XAG",
};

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

// Yahoo daily-close for metals changePct (GC=F / SI=F — direction is accurate)
const METALS_YAHOO_PCT: Record<string, string> = { XAU: "GC=F", XAG: "SI=F" };

async function fetchGoldApiPrice(sym: string): Promise<{ price: number | null; changePct: number | null }> {
  try {
    const [spotRes, dailyRes] = await Promise.allSettled([
      fetch(`https://api.gold-api.com/price/${sym}`, {
        signal: AbortSignal.timeout(6000),
        headers: { "User-Agent": "Mozilla/5.0" },
      }),
      fetch(
        `https://query2.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(METALS_YAHOO_PCT[sym] ?? "GC=F")}?range=5d&interval=1d`,
        { signal: AbortSignal.timeout(6000), headers: { "User-Agent": "Mozilla/5.0" } }
      ),
    ]);

    let price: number | null = null;
    if (spotRes.status === "fulfilled" && spotRes.value.ok) {
      const data = await spotRes.value.json() as { price?: number };
      if (data.price && !isNaN(data.price) && data.price > 0) price = data.price;
    }
    if (!price) return { price: null, changePct: null };

    // Compute changePct from yesterday's futures close (directionally correct)
    let changePct: number | null = null;
    if (dailyRes.status === "fulfilled" && dailyRes.value.ok) {
      const json = await dailyRes.value.json() as {
        chart: { result: Array<{ indicators: { quote: Array<{ close: number[] }> } }> | null }
      };
      const closes = json.chart.result?.[0]?.indicators?.quote?.[0]?.close?.filter(v => v != null) ?? [];
      if (closes.length >= 2) {
        const prev = closes[closes.length - 2];
        if (prev > 0) changePct = ((price - prev) / prev) * 100;
      }
    }

    return { price, changePct };
  } catch {
    return { price: null, changePct: null };
  }
}

// ── Fast single-symbol price endpoint (/api/price/:symbol) ───────────────────
// Short cache: 1.5s crypto, 3s metals, 5s everything else
const fastPriceCache = new Map<string, { price: number; changePct: number | null; ts: number }>();
const FAST_TTL: Record<string, number> = {
  BTCUSD: 1500, ETHUSD: 1500,
  XAUUSD: 3000, XAGUSD: 3000,
};
const FAST_TTL_DEFAULT = 5000;

router.get("/price/:symbol", async (req, res) => {
  const { symbol } = req.params;
  if (!SUPPORTED_SYMBOLS.includes(symbol)) {
    res.status(400).json({ error: "Unknown symbol" });
    return;
  }

  const now = Date.now();
  const ttl = FAST_TTL[symbol] ?? FAST_TTL_DEFAULT;
  const hit = fastPriceCache.get(symbol);
  if (hit && now - hit.ts < ttl) {
    res.json({ price: hit.price, changePct: hit.changePct });
    return;
  }

  let price: number | null = null;
  let changePct: number | null = null;

  if (symbol === "BTCUSD" || symbol === "ETHUSD") {
    const data = await fetchKrakenPrices();
    if (data[symbol]) { price = data[symbol].price; changePct = data[symbol].changePct; }
  } else if (symbol === "XAUUSD" || symbol === "XAGUSD") {
    const goldSym = GOLD_API_METALS[symbol];
    if (goldSym) {
      const r = await fetchGoldApiPrice(goldSym);
      price = r.price; changePct = r.changePct;
    }
  } else {
    // Stocks/Forex: use existing full-prices cache (≤30s old) or fresh 1m candle
    const fullCached = priceCache && now - priceCache.ts < 30_000
      ? (priceCache.data as Record<string, { price: number | null; changePct: number | null }>)[symbol]
      : null;
    if (fullCached?.price) {
      price = fullCached.price;
      changePct = fullCached.changePct;
    } else {
      try {
        const candles = await getCandles(symbol, "1m", 3);
        if (candles.length > 0) price = candles[candles.length - 1].close;
      } catch { /* silent */ }
    }
  }

  if (price !== null) {
    fastPriceCache.set(symbol, { price, changePct, ts: now });
    res.json({ price, changePct });
  } else {
    // Fallback to last full-price cache
    const fb = priceCache
      ? (priceCache.data as Record<string, { price: number | null; changePct: number | null }>)[symbol]
      : null;
    if (fb?.price) {
      res.json({ price: fb.price, changePct: fb.changePct });
    } else {
      res.status(503).json({ error: "Price unavailable" });
    }
  }
});

router.get("/prices", async (_req, res) => {
  if (priceCache && Date.now() - priceCache.ts < CACHE_MS) {
    res.json(priceCache.data);
    return;
  }

  const krakenData = await fetchKrakenPrices();

  const results = await Promise.allSettled(
    SUPPORTED_SYMBOLS.map(async (symbol) => {
      // Crypto: Kraken real-time
      if (krakenData[symbol]) {
        return { symbol, ...krakenData[symbol] };
      }

      // Metals: gold-api.com accurate spot price
      if (GOLD_API_METALS[symbol]) {
        const { price, changePct } = await fetchGoldApiPrice(GOLD_API_METALS[symbol]);
        return { symbol, price, changePct };
      }

      // All others: Yahoo Finance candles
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
