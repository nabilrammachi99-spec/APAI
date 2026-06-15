import type { Candle } from "./indicators.js";

export type PatternResult = {
  name: string;
  type: "bullish" | "bearish" | "neutral";
  reliability: number;
  description: string;
  category?: "candlestick" | "classical";
};

const body = (c: Candle) => Math.abs(c.close - c.open);
const rng  = (c: Candle) => c.high - c.low;
const up   = (c: Candle) => c.high - Math.max(c.open, c.close);
const lo   = (c: Candle) => Math.min(c.open, c.close) - c.low;
const bull = (c: Candle) => c.close > c.open;
const bear = (c: Candle) => c.close < c.open;
const mid  = (c: Candle) => (c.open + c.close) / 2;

// ── Candlestick Patterns ───────────────────────────────────────────────────────

function detectCandlestickPatterns(candles: Candle[]): PatternResult[] {
  const out: PatternResult[] = [];
  const n = candles.length;
  if (n < 1) return out;

  const c0 = candles[n - 1];
  const c1 = n >= 2 ? candles[n - 2] : null;
  const c2 = n >= 3 ? candles[n - 3] : null;

  const b0 = body(c0), r0 = rng(c0), u0 = up(c0), l0 = lo(c0);

  // ── SINGLE CANDLE ──────────────────────────────────────────────────────────

  if (r0 > 0 && b0 / r0 < 0.1) {
    if (l0 > 2 * b0 && u0 < b0) {
      out.push({ name: "Dragonfly Doji", type: "bullish", reliability: 73, category: "candlestick",
        description: "Long lower shadow — strong rejection of lower prices. Bullish reversal at support." });
    } else if (u0 > 2 * b0 && l0 < b0) {
      out.push({ name: "Gravestone Doji", type: "bearish", reliability: 72, category: "candlestick",
        description: "Long upper shadow — selling pressure from highs. Bearish reversal at resistance." });
    } else {
      out.push({ name: "Doji", type: "neutral", reliability: 52, category: "candlestick",
        description: "Market indecision. Open equals close. Wait for next candle confirmation." });
    }
  }

  if (r0 > 0 && b0 / r0 < 0.35 && l0 >= 2 * b0 && u0 <= 0.3 * body(c0)) {
    out.push(bull(c0)
      ? { name: "Hammer", type: "bullish", reliability: 79, category: "candlestick",
          description: "Long lower shadow + small body = buyers rejecting lows. Reversal signal." }
      : { name: "Hanging Man", type: "bearish", reliability: 65, category: "candlestick",
          description: "Hammer shape after uptrend. Distribution zone. Bearish reversal warning." });
  }

  if (r0 > 0 && b0 / r0 < 0.35 && u0 >= 2 * b0 && l0 <= 0.3 * b0) {
    out.push(bear(c0)
      ? { name: "Inverted Hammer", type: "bullish", reliability: 66, category: "candlestick",
          description: "After downtrend — buyers tried to push up. Potential reversal forming." }
      : { name: "Shooting Star", type: "bearish", reliability: 74, category: "candlestick",
          description: "Long upper shadow after uptrend = strong selling from highs. Bearish reversal." });
  }

  if (r0 > 0 && b0 / r0 > 0.9 && u0 / r0 < 0.05 && l0 / r0 < 0.05) {
    out.push(bull(c0)
      ? { name: "Bullish Marubozu", type: "bullish", reliability: 86, category: "candlestick",
          description: "Full bullish body with no wicks. Buyers in complete control." }
      : { name: "Bearish Marubozu", type: "bearish", reliability: 86, category: "candlestick",
          description: "Full bearish body with no wicks. Sellers in complete control." });
  }

  if (r0 > 0 && b0 / r0 < 0.3 && u0 > b0 && l0 > b0) {
    out.push({ name: "Spinning Top", type: "neutral", reliability: 44, category: "candlestick",
      description: "Small body between equal shadows. Consolidation and market indecision." });
  }

  // ── TWO CANDLE ─────────────────────────────────────────────────────────────

  if (c1) {
    const b1 = body(c1);

    if (bear(c1) && bull(c0) && c0.open < c1.close && c0.close > c1.open) {
      out.push({ name: "Bullish Engulfing", type: "bullish", reliability: 83, category: "candlestick",
        description: "Bullish candle fully engulfs prior bearish. Strong reversal signal." });
    }

    if (bull(c1) && bear(c0) && c0.open > c1.close && c0.close < c1.open) {
      out.push({ name: "Bearish Engulfing", type: "bearish", reliability: 83, category: "candlestick",
        description: "Bearish candle fully engulfs prior bullish. Strong reversal signal." });
    }

    if (bear(c1) && bull(c0) && b1 > 0 && c0.open > c1.close && c0.close < c1.open && b0 < b1 * 0.5) {
      out.push({ name: "Bullish Harami", type: "bullish", reliability: 67, category: "candlestick",
        description: "Small bullish candle inside prior large bearish. Momentum shift forming." });
    }

    if (bull(c1) && bear(c0) && b1 > 0 && c0.open < c1.close && c0.close > c1.open && b0 < b1 * 0.5) {
      out.push({ name: "Bearish Harami", type: "bearish", reliability: 67, category: "candlestick",
        description: "Small bearish candle inside prior large bullish. Momentum weakening." });
    }

    if (bear(c1) && bull(c0) && b1 > 0 && c0.open < c1.low && c0.close > mid(c1) && c0.close < c1.open) {
      out.push({ name: "Piercing Line", type: "bullish", reliability: 76, category: "candlestick",
        description: "Opens below low, closes above midpoint. Bullish reversal at support." });
    }

    if (bull(c1) && bear(c0) && b1 > 0 && c0.open > c1.high && c0.close < mid(c1) && c0.close > c1.open) {
      out.push({ name: "Dark Cloud Cover", type: "bearish", reliability: 76, category: "candlestick",
        description: "Opens above high, closes below midpoint. Bearish reversal at resistance." });
    }

    if (Math.abs(c0.low - c1.low) / (c0.low || 1) < 0.0015 && bear(c1) && bull(c0)) {
      out.push({ name: "Tweezer Bottom", type: "bullish", reliability: 70, category: "candlestick",
        description: "Equal lows = strong support zone. Bullish reversal signal." });
    }

    if (Math.abs(c0.high - c1.high) / (c0.high || 1) < 0.0015 && bull(c1) && bear(c0)) {
      out.push({ name: "Tweezer Top", type: "bearish", reliability: 70, category: "candlestick",
        description: "Equal highs = strong resistance zone. Bearish reversal signal." });
    }

    if (bear(c1) && bull(c0) && b1 > 0 && b0 > b1 * 1.5 &&
        c0.open <= c1.close && c0.close >= c1.open) {
      out.push({ name: "Kicking Bullish", type: "bullish", reliability: 88, category: "candlestick",
        description: "Large gap + full reversal candle. Very strong bullish momentum shift." });
    }

    if (bull(c1) && bear(c0) && b1 > 0 && b0 > b1 * 1.5 &&
        c0.open >= c1.close && c0.close <= c1.open) {
      out.push({ name: "Kicking Bearish", type: "bearish", reliability: 88, category: "candlestick",
        description: "Large gap + full reversal candle. Very strong bearish momentum shift." });
    }
  }

  // ── THREE CANDLE ───────────────────────────────────────────────────────────

  if (c1 && c2) {
    const b2 = body(c2);

    if (bear(c2) && b2 > 0 && body(c1) < b2 * 0.35 && bull(c0) && c0.close > mid(c2)) {
      out.push({ name: "Morning Star", type: "bullish", reliability: 89, category: "candlestick",
        description: "3-candle reversal: bearish → small star → strong bullish. Highly reliable." });
    }

    if (bull(c2) && b2 > 0 && body(c1) < b2 * 0.35 && bear(c0) && c0.close < mid(c2)) {
      out.push({ name: "Evening Star", type: "bearish", reliability: 89, category: "candlestick",
        description: "3-candle top reversal: bullish → small star → strong bearish. Highly reliable." });
    }

    if (bull(c2) && bull(c1) && bull(c0) &&
        c0.close > c1.close && c1.close > c2.close &&
        c1.open > c2.open && c0.open > c1.open) {
      out.push({ name: "Three White Soldiers", type: "bullish", reliability: 91, category: "candlestick",
        description: "3 consecutive higher-closing bullish candles. Strong uptrend continuation." });
    }

    if (bear(c2) && bear(c1) && bear(c0) &&
        c0.close < c1.close && c1.close < c2.close &&
        c1.open < c2.open && c0.open < c1.open) {
      out.push({ name: "Three Black Crows", type: "bearish", reliability: 91, category: "candlestick",
        description: "3 consecutive lower-closing bearish candles. Strong downtrend continuation." });
    }

    if (bear(c2) && bull(c1) && bull(c0) &&
        c1.open > c2.close && c1.close < c2.open && c0.close > c2.open) {
      out.push({ name: "Three Inside Up", type: "bullish", reliability: 80, category: "candlestick",
        description: "Confirmed reversal: bearish → bullish harami → bullish confirmation." });
    }

    if (bull(c2) && bear(c1) && bear(c0) &&
        c1.open < c2.close && c1.close > c2.open && c0.close < c2.open) {
      out.push({ name: "Three Inside Down", type: "bearish", reliability: 80, category: "candlestick",
        description: "Confirmed reversal: bullish → bearish harami → bearish confirmation." });
    }

    if (bear(c2) && bull(c1) && bull(c0) &&
        c1.open < c2.open && c1.close > c2.close && body(c1) > b2 * 0.5 &&
        c0.close > c1.close) {
      out.push({ name: "Ladder Bottom", type: "bullish", reliability: 77, category: "candlestick",
        description: "Bearish candle followed by two overlapping bullish candles. Reversal forming." });
    }
  }

  return out;
}

// ── Classical Chart Patterns ───────────────────────────────────────────────────

interface Pivot { idx: number; price: number; }

function getPivots(candles: Candle[], lb = 4): { highs: Pivot[]; lows: Pivot[] } {
  const highs: Pivot[] = [], lows: Pivot[] = [];
  const n = candles.length;
  for (let i = lb; i < n - lb; i++) {
    const h = candles[i].high, l = candles[i].low;
    let isH = true, isL = true;
    for (let j = i - lb; j <= i + lb; j++) {
      if (j === i) continue;
      if (candles[j].high >= h) isH = false;
      if (candles[j].low  <= l) isL = false;
    }
    if (isH) highs.push({ idx: i, price: h });
    if (isL) lows.push({ idx: i, price: l });
  }
  return { highs, lows };
}

function detectClassicalPatterns(candles: Candle[]): PatternResult[] {
  const out: PatternResult[] = [];
  const n = candles.length;
  if (n < 20) return out;

  // Use last 80 bars for structural pattern detection
  const slice = candles.slice(-Math.min(n, 80));
  const { highs: pH, lows: pL } = getPivots(slice);

  // ── Double Top ─────────────────────────────────────────────────────────────
  if (pH.length >= 2) {
    const h1 = pH[pH.length - 2], h2 = pH[pH.length - 1];
    const avgH = (h1.price + h2.price) / 2;
    if (Math.abs(h1.price - h2.price) / avgH < 0.015) {
      let minLow = Infinity;
      for (let i = h1.idx + 1; i < h2.idx; i++) minLow = Math.min(minLow, slice[i].low);
      const depth = (avgH - minLow) / avgH;
      if (depth > 0.025 && isFinite(minLow)) {
        out.push({
          name: "Double Top", type: "bearish", reliability: 82, category: "classical",
          description: `Twin peaks ~${avgH.toFixed(2)} (${(depth * 100).toFixed(1)}% trough). Bearish reversal — neckline at ${minLow.toFixed(2)}.`,
        });
      }
    }
  }

  // ── Double Bottom ──────────────────────────────────────────────────────────
  if (pL.length >= 2) {
    const l1 = pL[pL.length - 2], l2 = pL[pL.length - 1];
    const avgL = (l1.price + l2.price) / 2;
    if (Math.abs(l1.price - l2.price) / avgL < 0.015) {
      let maxHigh = -Infinity;
      for (let i = l1.idx + 1; i < l2.idx; i++) maxHigh = Math.max(maxHigh, slice[i].high);
      const height = (maxHigh - avgL) / avgL;
      if (height > 0.025 && isFinite(maxHigh)) {
        out.push({
          name: "Double Bottom", type: "bullish", reliability: 82, category: "classical",
          description: `Twin lows ~${avgL.toFixed(2)} (${(height * 100).toFixed(1)}% bounce). Bullish reversal — neckline at ${maxHigh.toFixed(2)}.`,
        });
      }
    }
  }

  // ── Head & Shoulders ───────────────────────────────────────────────────────
  if (pH.length >= 3) {
    const ls = pH[pH.length - 3], hd = pH[pH.length - 2], rs = pH[pH.length - 1];
    const avgSh = (ls.price + rs.price) / 2;
    if (hd.price > ls.price * 1.01 && hd.price > rs.price * 1.01 &&
        Math.abs(ls.price - rs.price) / avgSh < 0.06 &&
        rs.idx > hd.idx && hd.idx > ls.idx) {
      let t1 = Infinity, t2 = Infinity;
      for (let i = ls.idx + 1; i < hd.idx; i++) t1 = Math.min(t1, slice[i].low);
      for (let i = hd.idx + 1; i < rs.idx; i++) t2 = Math.min(t2, slice[i].low);
      if (isFinite(t1) && isFinite(t2)) {
        const nk = (t1 + t2) / 2;
        out.push({
          name: "Head & Shoulders", type: "bearish", reliability: 85, category: "classical",
          description: `Top reversal: shoulders ${ls.price.toFixed(2)}/${rs.price.toFixed(2)}, head ${hd.price.toFixed(2)}. Neckline ~${nk.toFixed(2)}. Bearish on break.`,
        });
      }
    }
  }

  // ── Inv. Head & Shoulders ──────────────────────────────────────────────────
  if (pL.length >= 3) {
    const ls = pL[pL.length - 3], hd = pL[pL.length - 2], rs = pL[pL.length - 1];
    const avgSh = (ls.price + rs.price) / 2;
    if (hd.price < ls.price * 0.99 && hd.price < rs.price * 0.99 &&
        Math.abs(ls.price - rs.price) / avgSh < 0.06 &&
        rs.idx > hd.idx && hd.idx > ls.idx) {
      let p1 = -Infinity, p2 = -Infinity;
      for (let i = ls.idx + 1; i < hd.idx; i++) p1 = Math.max(p1, slice[i].high);
      for (let i = hd.idx + 1; i < rs.idx; i++) p2 = Math.max(p2, slice[i].high);
      if (isFinite(p1) && isFinite(p2)) {
        const nk = (p1 + p2) / 2;
        out.push({
          name: "Inv. Head & Shoulders", type: "bullish", reliability: 85, category: "classical",
          description: `Bottom reversal: shoulders ${ls.price.toFixed(2)}/${rs.price.toFixed(2)}, head ${hd.price.toFixed(2)}. Neckline ~${nk.toFixed(2)}. Bullish on break.`,
        });
      }
    }
  }

  // ── Triangle Patterns ──────────────────────────────────────────────────────
  if (pH.length >= 2 && pL.length >= 2) {
    const h1 = pH[pH.length - 2], h2 = pH[pH.length - 1];
    const l1 = pL[pL.length - 2], l2 = pL[pL.length - 1];

    const lowerHighs = h2.price < h1.price * 0.997;
    const higherLows = l2.price > l1.price * 1.003;
    const flatHighs  = Math.abs(h2.price - h1.price) / h1.price < 0.009;
    const flatLows   = Math.abs(l2.price - l1.price) / l1.price < 0.009;

    if (lowerHighs && higherLows) {
      out.push({
        name: "Symmetrical Triangle", type: "neutral", reliability: 68, category: "classical",
        description: `Converging: highs ${h1.price.toFixed(2)}→${h2.price.toFixed(2)}, lows ${l1.price.toFixed(2)}→${l2.price.toFixed(2)}. Watch for breakout.`,
      });
    } else if (flatHighs && higherLows) {
      out.push({
        name: "Ascending Triangle", type: "bullish", reliability: 75, category: "classical",
        description: `Flat resistance ~${((h1.price + h2.price) / 2).toFixed(2)}, rising lows. Bullish breakout setup.`,
      });
    } else if (lowerHighs && flatLows) {
      out.push({
        name: "Descending Triangle", type: "bearish", reliability: 75, category: "classical",
        description: `Flat support ~${((l1.price + l2.price) / 2).toFixed(2)}, falling highs. Bearish breakdown setup.`,
      });
    }
  }

  // ── Wedge Patterns ─────────────────────────────────────────────────────────
  if (pH.length >= 2 && pL.length >= 2) {
    const h1 = pH[pH.length - 2], h2 = pH[pH.length - 1];
    const l1 = pL[pL.length - 2], l2 = pL[pL.length - 1];
    const hRise = (h2.price - h1.price) / h1.price;
    const lRise = (l2.price - l1.price) / l1.price;

    // Rising wedge: both rising but lows rising faster → converging → bearish
    if (hRise > 0.003 && lRise > 0.003 && lRise > hRise * 1.2) {
      out.push({
        name: "Rising Wedge", type: "bearish", reliability: 74, category: "classical",
        description: `Highs ${h1.price.toFixed(2)}→${h2.price.toFixed(2)}, lows ${l1.price.toFixed(2)}→${l2.price.toFixed(2)} — converging upward. Bearish reversal.`,
      });
    }
    // Falling wedge: both falling but highs falling faster → converging → bullish
    else if (hRise < -0.003 && lRise < -0.003 && Math.abs(hRise) > Math.abs(lRise) * 1.2) {
      out.push({
        name: "Falling Wedge", type: "bullish", reliability: 74, category: "classical",
        description: `Highs ${h1.price.toFixed(2)}→${h2.price.toFixed(2)}, lows ${l1.price.toFixed(2)}→${l2.price.toFixed(2)} — converging downward. Bullish reversal.`,
      });
    }
  }

  // ── Flag / Pennant ─────────────────────────────────────────────────────────
  const IMPULSE_BARS = 5, FLAG_BARS = 9;
  const flagStart = slice.length - IMPULSE_BARS - FLAG_BARS;
  if (flagStart >= 0) {
    const impulse = slice.slice(flagStart, flagStart + IMPULSE_BARS);
    const flag    = slice.slice(flagStart + IMPULSE_BARS);
    const imp = (impulse[IMPULSE_BARS - 1].close - impulse[0].open) / Math.abs(impulse[0].open);

    if (Math.abs(imp) > 0.012) {
      const fHigh = Math.max(...flag.map(c => c.high));
      const fLow  = Math.min(...flag.map(c => c.low));
      const fRange = (fHigh - fLow) / impulse[IMPULSE_BARS - 1].close;
      const fSlope = (flag[flag.length - 1].close - flag[0].open) / Math.abs(flag[0].open);

      if (imp > 0 && fRange < imp * 0.6 && fSlope > -imp * 0.5 && fSlope < 0.005) {
        const isPennant = fRange < imp * 0.25;
        out.push({
          name: isPennant ? "Bullish Pennant" : "Bullish Flag",
          type: "bullish", reliability: 72, category: "classical",
          description: `+${(imp * 100).toFixed(1)}% impulse → tight ${isPennant ? "pennant" : "flag"} consolidation. Continuation — entry above ${fHigh.toFixed(2)}.`,
        });
      } else if (imp < 0 && fRange < Math.abs(imp) * 0.6 && fSlope < Math.abs(imp) * 0.5 && fSlope > -0.005) {
        const isPennant = fRange < Math.abs(imp) * 0.25;
        out.push({
          name: isPennant ? "Bearish Pennant" : "Bearish Flag",
          type: "bearish", reliability: 72, category: "classical",
          description: `-${(Math.abs(imp) * 100).toFixed(1)}% impulse → tight ${isPennant ? "pennant" : "flag"} consolidation. Continuation — entry below ${fLow.toFixed(2)}.`,
        });
      }
    }
  }

  return out;
}

// ── Combined export ────────────────────────────────────────────────────────────

export function detectPatterns(candles: Candle[]): PatternResult[] {
  const candlestick = detectCandlestickPatterns(candles);
  const classical   = detectClassicalPatterns(candles);
  return [...candlestick, ...classical];
}

// ── Liquidity & Volatility helpers ────────────────────────────────────────────

function avgVolume(candles: Candle[], n = 20): number {
  const slice = candles.slice(-n);
  if (slice.length === 0) return 0;
  return slice.reduce((s, c) => s + (c.volume ?? 0), 0) / slice.length;
}

function liquidityRatio(candles: Candle[]): number {
  const avg = avgVolume(candles, 20);
  if (avg === 0) return 1;
  const last = candles[candles.length - 1];
  return (last.volume ?? 0) / avg;
}

function volatilityRegime(atr: number | null, price: number): "low" | "normal" | "high" | "extreme" {
  if (atr === null || price === 0) return "normal";
  const atrPct = (atr / price) * 100;
  if (atrPct < 0.3) return "low";
  if (atrPct < 1.2) return "normal";
  if (atrPct < 3.0) return "high";
  return "extreme";
}

export function scoreSignal(
  patterns: PatternResult[],
  indicators: ReturnType<typeof import("./indicators.js").computeAll>,
  candles?: Candle[]
): {
  signal: "BUY" | "SELL" | "HOLD";
  confidence: number;
  counterTrend: boolean;
  emaTrend: "bullish" | "bearish" | "neutral";
  liquidityOk: boolean;
  volatilityRegime: "low" | "normal" | "high" | "extreme";
} {
  let bullScore = 0, bearScore = 0;

  for (const p of patterns) {
    // Classical patterns carry slightly higher weight (structural confirmation)
    const weight = p.category === "classical" ? 1.2 : 1.0;
    if (p.type === "bullish") bullScore += p.reliability * weight;
    if (p.type === "bearish") bearScore += p.reliability * weight;
  }

  const { rsi, ema9, ema21, ema50, ema200, macdHist } = indicators;

  if (rsi !== null) {
    if (rsi < 30) bullScore += 18;
    else if (rsi < 40) bullScore += 8;
    if (rsi > 70) bearScore += 18;
    else if (rsi > 60) bearScore += 8;
  }

  const emaTrend: "bullish" | "bearish" | "neutral" =
    ema9 != null && ema21 != null && ema50 != null
      ? (ema9 > ema21 && ema21 > ema50 ? "bullish"
        : ema9 < ema21 && ema21 < ema50 ? "bearish" : "neutral")
      : "neutral";

  if (ema9 !== null && ema21 !== null && ema50 !== null) {
    if (emaTrend === "bullish") bullScore += 15;
    if (emaTrend === "bearish") bearScore += 15;
    if (ema200 !== null) {
      if (ema50 > ema200) bullScore += 10;
      if (ema50 < ema200) bearScore += 10;
    }
  }

  if (macdHist !== null) {
    if (macdHist > 0) bullScore += 10;
    if (macdHist < 0) bearScore += 10;
  }

  const liqRatio = candles ? liquidityRatio(candles) : 1;
  const liquidityOk = liqRatio >= 0.5;

  if (liqRatio > 2.0) {
    if (bullScore > bearScore) bullScore += 8;
    else if (bearScore > bullScore) bearScore += 8;
  }

  if (liqRatio < 0.3) {
    bullScore = Math.round(bullScore * 0.7);
    bearScore = Math.round(bearScore * 0.7);
  }

  const lastPrice = candles ? candles[candles.length - 1]?.close ?? 0 : 0;
  const volRegime = volatilityRegime(indicators.atr ?? null, lastPrice);

  if (volRegime === "extreme") {
    bullScore = Math.round(bullScore * 0.75);
    bearScore = Math.round(bearScore * 0.75);
  }

  if (volRegime === "high" && liqRatio > 1.5) {
    if (bullScore > bearScore) bullScore += 5;
    else if (bearScore > bullScore) bearScore += 5;
  }

  if (volRegime === "low") {
    bullScore = Math.round(bullScore * 0.85);
    bearScore = Math.round(bearScore * 0.85);
  }

  const total = bullScore + bearScore || 1;

  let signal: "BUY" | "SELL" | "HOLD";
  let rawConf: number;

  if (bullScore > bearScore && bullScore > 40) {
    signal = "BUY";
    rawConf = Math.round((bullScore / total) * 100);
  } else if (bearScore > bullScore && bearScore > 40) {
    signal = "SELL";
    rawConf = Math.round((bearScore / total) * 100);
  } else {
    signal = "HOLD";
    rawConf = Math.round(Math.max(bullScore, bearScore) / total * 60);
  }

  const counterTrend =
    (signal === "BUY"  && emaTrend === "bearish") ||
    (signal === "SELL" && emaTrend === "bullish");

  let cap: number;
  if (volRegime === "extreme") cap = 55;
  else if (!liquidityOk)       cap = 58;
  else if (counterTrend)       cap = 60;
  else if (signal === "HOLD")  cap = 65;
  else if (volRegime === "high" && liqRatio > 1.5) cap = 80;
  else                         cap = 75;

  const confidence = Math.min(rawConf, cap);

  return { signal, confidence, counterTrend, emaTrend, liquidityOk, volatilityRegime: volRegime };
}
