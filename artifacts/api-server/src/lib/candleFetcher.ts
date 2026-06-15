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

// Yahoo Finance symbol mapping (crypto + forex + stocks/indices)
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

// Metals: stooq spot for daily/weekly only (intraday stooq data is unreliable for spot metals)
// For intraday, fall back to Yahoo GC=F / SI=F futures (close enough for technical analysis)
const STOOQ_METALS: Record<string, string> = {
  XAUUSD: "xauusd",
  XAGUSD: "xagusd",
};
const YAHOO_METALS_INTRADAY: Record<string, string> = {
  XAUUSD: "GC=F",
  XAGUSD: "SI=F",
};
const STOOQ_DAILY_ONLY = new Set(["1d", "1w"]);

function yahooParams(interval: string): { yInterval: string; range: string } {
  const map: Record<string, { yInterval: string; range: string }> = {
    "1m":  { yInterval: "1m",  range: "1d"  },
    "3m":  { yInterval: "2m",  range: "2d"  },
    "5m":  { yInterval: "5m",  range: "5d"  },
    "15m": { yInterval: "15m", range: "5d"  },
    "30m": { yInterval: "30m", range: "30d" },
    "1h":  { yInterval: "60m", range: "30d" },
    "2h":  { yInterval: "60m", range: "60d" },
    "4h":  { yInterval: "60m", range: "60d" },
    "1d":  { yInterval: "1d",  range: "3y"  },
    "1w":  { yInterval: "1wk", range: "5y"  },
  };
  return map[interval] ?? { yInterval: "60m", range: "30d" };
}

// Map our interval to stooq i= parameter
function stooqParam(interval: string): { si: string; isIntraday: boolean } {
  const map: Record<string, { si: string; isIntraday: boolean }> = {
    "1m":  { si: "5", isIntraday: true  },
    "3m":  { si: "5", isIntraday: true  },
    "5m":  { si: "5", isIntraday: true  },
    "15m": { si: "5", isIntraday: true  },
    "30m": { si: "h", isIntraday: true  },
    "1h":  { si: "h", isIntraday: true  },
    "2h":  { si: "h", isIntraday: true  },
    "4h":  { si: "h", isIntraday: true  },
    "1d":  { si: "d", isIntraday: false },
    "1w":  { si: "w", isIntraday: false },
  };
  return map[interval] ?? { si: "d", isIntraday: false };
}

async function fetchStooqCandles(stooqSym: string, interval: string, limit: number): Promise<Candle[]> {
  const { si, isIntraday } = stooqParam(interval);
  const url = `https://stooq.com/q/d/l/?s=${stooqSym}&i=${si}`;
  const res = await fetch(url, {
    signal: AbortSignal.timeout(12000),
    headers: { "User-Agent": "Mozilla/5.0" },
  });
  if (!res.ok) throw new Error(`Stooq candles HTTP ${res.status}`);

  const raw = await res.text();
  const lines = raw
    .replace(/\r/g, "")
    .split("\n")
    .map(l => l.trim())
    .filter(l => l && !l.startsWith("Date") && !l.startsWith("Symbol") && !l.startsWith("No"));

  const candles: Candle[] = [];
  for (const line of lines) {
    const p = line.split(",");
    try {
      if (isIntraday) {
        // Format: Date,Time,Open,High,Low,Close,Volume
        if (p.length < 7) continue;
        const dateStr = p[0]!.trim();
        const timeStr = p[1]!.trim();
        const open  = parseFloat(p[2]!);
        const high  = parseFloat(p[3]!);
        const low   = parseFloat(p[4]!);
        const close = parseFloat(p[5]!);
        const vol   = parseFloat(p[6]!) || 0;
        if (isNaN(close) || close <= 0) continue;
        // Parse timestamp — stooq uses local time without TZ, treat as UTC
        const ts = Math.floor(new Date(`${dateStr}T${timeStr}Z`).getTime() / 1000);
        if (isNaN(ts)) continue;
        candles.push({ time: ts, open, high, low, close, volume: vol });
      } else {
        // Format: Date,Open,High,Low,Close,Volume
        if (p.length < 6) continue;
        const dateStr = p[0]!.trim();
        const open  = parseFloat(p[1]!);
        const high  = parseFloat(p[2]!);
        const low   = parseFloat(p[3]!);
        const close = parseFloat(p[4]!);
        const vol   = parseFloat(p[5]!) || 0;
        if (isNaN(close) || close <= 0) continue;
        const ts = Math.floor(new Date(`${dateStr}T00:00:00Z`).getTime() / 1000);
        if (isNaN(ts)) continue;
        candles.push({ time: ts, open, high, low, close, volume: vol });
      }
    } catch { continue; }
  }

  candles.sort((a, b) => a.time - b.time);

  // Aggregate hourly stooq data into 4h/2h
  if (interval === "4h" && si === "h") return aggregateNh(candles, 4).slice(-limit);
  if (interval === "2h" && si === "h") return aggregateNh(candles, 2).slice(-limit);

  return candles.slice(-limit);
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

  if (interval === "2h") return aggregateNh(candles, 2).slice(-limit);
  if (interval === "4h") return aggregateNh(candles, 4).slice(-limit);
  return candles.slice(-limit);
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
      high: Math.max(...group.map((c) => c.high)),
      low: Math.min(...group.map((c) => c.low)),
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
    if (STOOQ_METALS[symbol]) {
      if (STOOQ_DAILY_ONLY.has(interval)) {
        // Daily/weekly: use stooq spot — accurate prices
        candles = await fetchStooqCandles(STOOQ_METALS[symbol], interval, limit);
      } else {
        // Intraday: stooq spot doesn't provide reliable minute/hour data — use Yahoo futures
        const yahooSym = YAHOO_METALS_INTRADAY[symbol] ?? "GC=F";
        const { yInterval, range } = yahooParams(interval);
        const url = `https://query2.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSym)}?range=${range}&interval=${yInterval}&includePrePost=false`;
        const res = await fetch(url, { signal: AbortSignal.timeout(10000), headers: { "User-Agent": "Mozilla/5.0" } });
        if (!res.ok) throw new Error(`Yahoo metals intraday ${res.status}`);
        const json = await res.json() as { chart: { result: Array<{ timestamp: number[]; indicators: { quote: Array<{ open: number[]; high: number[]; low: number[]; close: number[]; volume: number[] }> } }> | null } };
        const result = json.chart.result?.[0];
        if (!result) throw new Error("Yahoo metals: no result");
        const { timestamp, indicators } = result;
        const q = indicators.quote[0];
        candles = [];
        for (let i = 0; i < timestamp.length; i++) {
          if (q.open[i] == null || q.close[i] == null) continue;
          candles.push({ time: timestamp[i], open: q.open[i], high: q.high[i], low: q.low[i], close: q.close[i], volume: q.volume[i] ?? 0 });
        }
        if (interval === "4h") candles = aggregateNh(candles, 4).slice(-limit);
        else if (interval === "2h") candles = aggregateNh(candles, 2).slice(-limit);
        else candles = candles.slice(-limit);
      }
    } else if (YAHOO_MAP[symbol]) {
      candles = await fetchYahoo(symbol, interval, limit);
    } else {
      throw new Error(`Unknown symbol: ${symbol}`);
    }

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

export const SUPPORTED_SYMBOLS = [...Object.keys(YAHOO_MAP), ...Object.keys(STOOQ_METALS)];
export const SUPPORTED_INTERVALS = ["1m", "3m", "5m", "15m", "30m", "1h", "2h", "4h", "1d", "1w"];
