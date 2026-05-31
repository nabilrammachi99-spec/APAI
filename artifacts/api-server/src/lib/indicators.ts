export type Candle = {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

export function ema(values: number[], period: number): number[] {
  const k = 2 / (period + 1);
  const result: number[] = new Array(values.length).fill(NaN);
  let start = 0;
  while (start < values.length && isNaN(values[start])) start++;
  if (start + period - 1 >= values.length) return result;
  let val = values.slice(start, start + period).reduce((a, b) => a + b, 0) / period;
  result[start + period - 1] = val;
  for (let i = start + period; i < values.length; i++) {
    val = values[i] * k + val * (1 - k);
    result[i] = val;
  }
  return result;
}

// FIX: Proper Wilder RSI — uses SMA seed + full Wilder warmup (28+ candles required)
export function rsi(candles: Candle[], period = 14): number[] {
  const closes = candles.map(c => c.close);
  const gains: number[] = [];
  const losses: number[] = [];
  for (let i = 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    gains.push(diff > 0 ? diff : 0);
    losses.push(diff < 0 ? -diff : 0);
  }
  const result: number[] = new Array(candles.length).fill(NaN);
  // Require 2× period for proper Wilder smoothing warmup
  if (gains.length < period * 2) return result;

  // Seed with SMA of first `period` values
  let avgG = gains.slice(0, period).reduce((a, b) => a + b, 0) / period;
  let avgL = losses.slice(0, period).reduce((a, b) => a + b, 0) / period;

  // Warmup: apply Wilder's for another `period` bars before emitting any value
  for (let i = period; i < period * 2; i++) {
    avgG = (avgG * (period - 1) + gains[i]) / period;
    avgL = (avgL * (period - 1) + losses[i]) / period;
  }

  const calc = (g: number, l: number) => (l === 0 ? 100 : 100 - 100 / (1 + g / l));
  result[period * 2] = calc(avgG, avgL);
  for (let i = period * 2; i < gains.length; i++) {
    avgG = (avgG * (period - 1) + gains[i]) / period;
    avgL = (avgL * (period - 1) + losses[i]) / period;
    result[i + 1] = calc(avgG, avgL);
  }
  return result;
}

export function macd(
  candles: Candle[],
  fast = 12,
  slow = 26,
  signal = 9
): { macdLine: number[]; signalLine: number[]; histogram: number[] } {
  const closes = candles.map(c => c.close);
  const fastEma = ema(closes, fast);
  const slowEma = ema(closes, slow);
  const macdLine = closes.map((_, i) =>
    isNaN(fastEma[i]) || isNaN(slowEma[i]) ? NaN : fastEma[i] - slowEma[i]
  );
  const signalLine = ema(macdLine, signal);
  const histogram = macdLine.map((m, i) =>
    isNaN(m) || isNaN(signalLine[i]) ? NaN : m - signalLine[i]
  );
  return { macdLine, signalLine, histogram };
}

export function atr(candles: Candle[], period = 14): number[] {
  if (candles.length < 2) return new Array(candles.length).fill(NaN);
  const trs: number[] = [NaN];
  for (let i = 1; i < candles.length; i++) {
    const h = candles[i].high, l = candles[i].low, pc = candles[i - 1].close;
    trs.push(Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc)));
  }
  const result: number[] = new Array(candles.length).fill(NaN);
  if (trs.length < period + 1) return result;
  let val = trs.slice(1, period + 1).reduce((a, b) => a + b, 0) / period;
  result[period] = val;
  for (let i = period + 1; i < trs.length; i++) {
    val = (val * (period - 1) + trs[i]) / period;
    result[i] = val;
  }
  return result;
}

export function computeAll(candles: Candle[]) {
  const closes = candles.map(c => c.close);
  const ema9v   = ema(closes, 9);
  const ema21v  = ema(closes, 21);
  const ema50v  = ema(closes, 50);
  const ema200v = ema(closes, 200);
  const rsiV    = rsi(candles, 14);
  const { macdLine, signalLine, histogram } = macd(candles);
  const atrV    = atr(candles, 14);
  const i = candles.length - 1;
  const nn = (v: number) => (isNaN(v) ? null : parseFloat(v.toFixed(6)));
  return {
    rsi:        nn(rsiV[i]),
    ema9:       nn(ema9v[i]),
    ema21:      nn(ema21v[i]),
    ema50:      nn(ema50v[i]),
    ema200:     nn(ema200v[i]),
    macdLine:   nn(macdLine[i]),
    macdSignal: nn(signalLine[i]),
    macdHist:   nn(histogram[i]),
    atr:        nn(atrV[i]),
  };
}
