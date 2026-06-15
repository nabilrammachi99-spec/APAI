import type { Candle } from "./indicators.js";
import { logger } from "./logger.js";

type CacheEntry = { data: Candle[]; ts: number };
const cache = new Map<string, CacheEntry>();

function cacheTTL(interval: string): number {
  const map: Record<string, number> = {
    "1m": 20_000, "3m": 30_000, "5m": 45_000,
    "15m": 90_000, "30m": 120_000,
    "1h": 180_000, "2h": 240_000, "4h": 300_000,
    "1d": 1_800_000, "1w": 3_600_000,
  };
  return map[interval] ?? 60_000;
}

// Yahoo Finance symbol mapping
const YAHOO_MAP: Record<string, string> = {
  BTCUSD: "BTC-USD",
  ETHUSD: "ETH-USD",
  EURUSD: "EURUSD=X",
  GBPUSD: "GBPUSD=X",
  USDJPY: "USDJPY=X",
  USDCAD: "USDCAD=X",
  AAPL: "AAPL",
  MSFT: "MSFT",
  TSLA: "TSLA",
  AMZN: "AMZN",
  NVDA: "NVDA",
  SPY: "SPY",
  QQQ: "QQQ",
};

// Metals: use Yahoo Finance futures for candles (most reliable intraday source).
// We normalize candle price levels to spot using gold-api.com offset.
const METALS_YAHOO: Record<string, string> = {
  XAUUSD: "GC=F",
  XAGUSD: "SI=F",
};

// gold-api.com symbols for spot price offset normalization
const METALS_SPOT_SYM: Record<string, string> = {
  XAUUSD: "XAU",
  XAGUSD: "XAG",
};

// Spot price cache (30s TTL — used only for candle normalization)
const spotCache = new Map<string, { price: number; ts: number }>();
const SPOT_CACHE_TTL = 30_000;

async function fetchSpotPrice(goldApiSym: string): Promise<number | null> {
  const cached = spotCache.get(goldApiSym);
  if (cached && Date.now() - cached.ts < SPOT_CACHE_TTL) return cached.price;
  try {
    const res = await fetch(`https://api.gold-api.com/price/${goldApiSym}`, {
      signal: AbortSignal.timeout(5000),
      headers: { "User-Agent": "Mozilla/5.0" },
    });
    if (!res.ok) return null;
    const data = await res.json() as { price?: number };
    if (!data.price || isNaN(data.price) || data.price <= 0) return null;
    spotCache.set(goldApiSym, { price: data.price, ts: Date.now() });
    return data.price;
  } catch {
    return null;
  }
}

function yahooParams(interval: string): { yInterval: string; range: string } {
  const map: Record<string, { yInterval: string; range: string }> = {
    "1m":  { yInterval: "1m",  range: "7d"   },  // Yahoo max for 1m
    "3m":  { yInterval: "2m",  range: "60d"  },  // Yahoo max for 2m
    "5m":  { yInterval: "5m",  range: "60d"  },  // Yahoo max for 5m
    "15m": { yInterval: "15m", range: "60d"  },  // Yahoo max for 15m
    "30m": { yInterval: "30m", range: "60d"  },  // Yahoo max for 30m
    "1h":  { yInterval: "60m", range: "730d" },  // Yahoo max for 60m (~2 years)
    "2h":  { yInterval: "60m", range: "730d" },  // aggregated from 60m
    "4h":  { yInterval: "60m", range: "730d" },  // aggregated from 60m
    "1d":  { yInterval: "1d",  range: "10y"  },  // ~2500 daily candles
    "1w":  { yInterval: "1wk", range: "10y"  },  // ~520 weekly candles
  };
  return map[interval] ?? { yInterval: "60m", range: "730d" };
}

type YahooChartResponse = {
  chart: {
    result: Array<{
      timestamp: number[];
      indicators: {
        quote: Array<{
          open: number[];
          high: number[];
          low: number[];
          close: number[];
          volume: number[];
        }>;
      };
    }> | null;
    error: unknown;
  };
};

async function fetchYahooRaw(yahoSym: string, interval: string): Promise<Candle[]> {
  const { yInterval, range } = yahooParams(interval);
  const url = `https://query2.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahoSym)}?range=${range}&interval=${yInterval}&includePrePost=false`;
  const res = await fetch(url, {
    signal: AbortSignal.timeout(10000),
    headers: { "User-Agent": "Mozilla/5.0" },
  });
  if (!res.ok) throw new Error(`Yahoo ${res.status} for ${yahoSym}`);
  const json = await res.json() as YahooChartResponse;
  const result = json.chart.result?.[0];
  if (!result) throw new Error(`Yahoo: no result for ${yahoSym}`);
  const { timestamp, indicators } = result;
  const q = indicators.quote[0];
  const candles: Candle[] = [];
  for (let i = 0; i < timestamp.length; i++) {
    if (q.open[i] == null || q.close[i] == null) continue;
    candles.push({
      time: timestamp[i],
      open: q.open[i],
      high: q.high[i],
      low: q.low[i],
      close: q.close[i],
      volume: q.volume[i] ?? 0,
    });
  }
  return candles;
}

async function fetchYahoo(symbol: string, interval: string): Promise<Candle[]> {
  const yahoSym = YAHOO_MAP[symbol];
  let candles = await fetchYahooRaw(yahoSym, interval);
  if (interval === "2h") candles = aggregateNh(candles, 2);
  if (interval === "4h") candles = aggregateNh(candles, 4);
  return candles; // caller applies slice(-limit) after caching ALL candles
}

async function fetchMetalsCandles(symbol: string, interval: string): Promise<Candle[]> {
  const yahoSym = METALS_YAHOO[symbol];
  let candles = await fetchYahooRaw(yahoSym, interval);
  if (interval === "2h") candles = aggregateNh(candles, 2);
  if (interval === "4h") candles = aggregateNh(candles, 4);

  // Normalize candle price levels to spot using gold-api.com offset.
  // This corrects the ~$15-20 futures basis so chart levels match real spot price.
  // Normalize the full dataset before caching so any limit slice is consistent.
  const spotSym = METALS_SPOT_SYM[symbol];
  if (spotSym && candles.length > 0) {
    const spotPrice = await fetchSpotPrice(spotSym);
    if (spotPrice !== null) {
      const lastClose = candles[candles.length - 1].close;
      const offset = spotPrice - lastClose;
      // Safety: only normalize if offset is within 3% of price (avoids runaway adjustments)
      if (Math.abs(offset) < lastClose * 0.03) {
        candles = candles.map(c => ({
          ...c,
          open:  c.open  + offset,
          high:  c.high  + offset,
          low:   c.low   + offset,
          close: c.close + offset,
        }));
      }
    }
  }

  return candles; // caller applies slice(-limit) after caching ALL candles
}

function aggregateNh(candles: Candle[], n: number): Candle[] {
  const grouped: Candle[] = [];
  let i = 0;
  while (i < candles.length) {
    const group = candles.slice(i, i + n);
    if (group.length === 0) break;
    grouped.push({
      time: group[0].time,
      open: group[0].open,
      high: Math.max(...group.map(c => c.high)),
      low:  Math.min(...group.map(c => c.low)),
      close: group[group.length - 1].close,
      volume: group.reduce((s, c) => s + c.volume, 0),
    });
    i += n;
  }
  return grouped;
}

export async function getCandles(symbol: string, interval: string, limit = 300): Promise<Candle[]> {
  const key = `${symbol}:${interval}`;
  const cached = cache.get(key);
  if (cached && Date.now() - cached.ts < cacheTTL(interval)) {
    return cached.data.slice(-limit);
  }

  let candles: Candle[];
  try {
    if (METALS_YAHOO[symbol]) {
      candles = await fetchMetalsCandles(symbol, interval);
    } else if (YAHOO_MAP[symbol]) {
      candles = await fetchYahoo(symbol, interval);
    } else {
      throw new Error(`Unknown symbol: ${symbol}`);
    }

    candles.sort((a, b) => a.time - b.time);
    const seen = new Set<number>();
    candles = candles.filter(c => {
      if (seen.has(c.time)) return false;
      seen.add(c.time);
      return true;
    });
    cache.set(key, { data: candles, ts: Date.now() });
    return candles.slice(-limit);
  } catch (err) {
    logger.warn({ err, symbol, interval }, "candle fetch failed");
    if (cached) return cached.data.slice(-limit);
    throw err;
  }
}

export const SUPPORTED_SYMBOLS = [...Object.keys(YAHOO_MAP), ...Object.keys(METALS_YAHOO)];
export const SUPPORTED_INTERVALS = ["1m", "3m", "5m", "15m", "30m", "1h", "2h", "4h", "1d", "1w"];
