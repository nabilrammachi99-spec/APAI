import type { Candle } from "./indicators.js";
import { logger } from "./logger.js";

type CacheEntry = { data: Candle[]; ts: number };
const cache = new Map<string, CacheEntry>();

function cacheTTL(interval: string): number {
  const map: Record<string, number> = {
    "1m": 20_000, "3m": 30_000, "5m": 45_000,
    "15m": 90_000, "30m": 120_000,
    "1h": 180_000, "4h": 300_000, "1d": 1_800_000,
  };
  return map[interval] ?? 60_000;
}

// Binance symbol mapping — disabled (Replit IP geo-blocked by Binance)
const BINANCE_MAP: Record<string, string> = {};

// Yahoo Finance symbol mapping (all symbols incl. crypto — Binance is geo-blocked on Replit)
const YAHOO_MAP: Record<string, string> = {
  BTCUSD: "BTC-USD",
  ETHUSD: "ETH-USD",
  EURUSD: "EURUSD=X",
  GBPUSD: "GBPUSD=X",
  USDJPY: "USDJPY=X",
  USDCAD: "USDCAD=X",
  XAUUSD: "GC=F",
  XAGUSD: "SI=F",
};

// Yahoo interval → range map
function yahooParams(interval: string): { yInterval: string; range: string } {
  const map: Record<string, { yInterval: string; range: string }> = {
    "1m":  { yInterval: "1m",  range: "1d" },
    "3m":  { yInterval: "2m",  range: "2d" },
    "5m":  { yInterval: "5m",  range: "5d" },
    "15m": { yInterval: "15m", range: "5d" },
    "30m": { yInterval: "30m", range: "30d" },
    "1h":  { yInterval: "60m", range: "30d" },
    "4h":  { yInterval: "60m", range: "60d" }, // aggregate after
    "1d":  { yInterval: "1d",  range: "2y" },
  };
  return map[interval] ?? { yInterval: "60m", range: "30d" };
}

async function fetchBinance(symbol: string, interval: string, limit: number): Promise<Candle[]> {
  const binSym = BINANCE_MAP[symbol];
  const url = `https://api.binance.com/api/v3/klines?symbol=${binSym}&interval=${interval}&limit=${limit}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`Binance ${res.status}`);
  const raw = await res.json() as [number, string, string, string, string, string][];
  return raw.map((k) => ({
    time: Math.floor(k[0] / 1000),
    open: parseFloat(k[1]),
    high: parseFloat(k[2]),
    low: parseFloat(k[3]),
    close: parseFloat(k[4]),
    volume: parseFloat(k[5]),
  }));
}

async function fetchYahoo(symbol: string, interval: string, limit: number): Promise<Candle[]> {
  const yahooSym = YAHOO_MAP[symbol];
  const { yInterval, range } = yahooParams(interval);
  const url = `https://query2.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSym)}?range=${range}&interval=${yInterval}&includePrePost=false`;
  const res = await fetch(url, {
    signal: AbortSignal.timeout(10000),
    headers: { "User-Agent": "Mozilla/5.0" },
  });
  if (!res.ok) throw new Error(`Yahoo ${res.status}`);
  const json = await res.json() as {
    chart: { result: Array<{
      timestamp: number[];
      indicators: { quote: Array<{ open: number[]; high: number[]; low: number[]; close: number[]; volume: number[] }> };
    }> | null; error: unknown };
  };
  const result = json.chart.result?.[0];
  if (!result) throw new Error("Yahoo: no result");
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

  // Aggregate 1h → 4h if needed
  if (interval === "4h") {
    return aggregate4h(candles).slice(-limit);
  }
  return candles.slice(-limit);
}

function aggregate4h(candles: Candle[]): Candle[] {
  const grouped: Candle[] = [];
  let i = 0;
  while (i < candles.length) {
    const group = candles.slice(i, i + 4);
    if (group.length === 0) break;
    grouped.push({
      time: group[0].time,
      open: group[0].open,
      high: Math.max(...group.map((c) => c.high)),
      low: Math.min(...group.map((c) => c.low)),
      close: group[group.length - 1].close,
      volume: group.reduce((s, c) => s + c.volume, 0),
    });
    i += 4;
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
    if (BINANCE_MAP[symbol]) {
      candles = await fetchBinance(symbol, interval, Math.min(limit, 500));
    } else if (YAHOO_MAP[symbol]) {
      candles = await fetchYahoo(symbol, interval, limit);
    } else {
      throw new Error(`Unknown symbol: ${symbol}`);
    }
    // Sort by time ascending and deduplicate
    candles.sort((a, b) => a.time - b.time);
    const seen = new Set<number>();
    candles = candles.filter((c) => {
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

export const SUPPORTED_SYMBOLS = Object.keys(BINANCE_MAP).concat(Object.keys(YAHOO_MAP));
export const SUPPORTED_INTERVALS = ["1m", "5m", "15m", "30m", "1h", "4h", "1d"];
