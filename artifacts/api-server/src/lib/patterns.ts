import type { Candle } from "./indicators.js";

export type PatternResult = {
  name: string;
  type: "bullish" | "bearish" | "neutral";
  reliability: number;
  description: string;
};

const body = (c: Candle) => Math.abs(c.close - c.open);
const rng  = (c: Candle) => c.high - c.low;
const up   = (c: Candle) => c.high - Math.max(c.open, c.close);
const lo   = (c: Candle) => Math.min(c.open, c.close) - c.low;
const bull = (c: Candle) => c.close > c.open;
const bear = (c: Candle) => c.close < c.open;
const mid  = (c: Candle) => (c.open + c.close) / 2;

export function detectPatterns(candles: Candle[]): PatternResult[] {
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
      out.push({ name: "Dragonfly Doji", type: "bullish", reliability: 73,
        description: "Long lower shadow — strong rejection of lower prices. Bullish reversal at support." });
    } else if (u0 > 2 * b0 && l0 < b0) {
      out.push({ name: "Gravestone Doji", type: "bearish", reliability: 72,
        description: "Long upper shadow — selling pressure from highs. Bearish reversal at resistance." });
    } else {
      out.push({ name: "Doji", type: "neutral", reliability: 52,
        description: "Market indecision. Open equals close. Wait for next candle confirmation." });
    }
  }

  if (r0 > 0 && b0 / r0 < 0.35 && l0 >= 2 * b0 && u0 <= 0.3 * body(c0)) {
    out.push(bull(c0)
      ? { name: "Hammer", type: "bullish", reliability: 79,
          description: "Long lower shadow + small body = buyers rejecting lows. Reversal signal." }
      : { name: "Hanging Man", type: "bearish", reliability: 65,
          description: "Hammer shape after uptrend. Distribution zone. Bearish reversal warning." });
  }

  if (r0 > 0 && b0 / r0 < 0.35 && u0 >= 2 * b0 && l0 <= 0.3 * b0) {
    out.push(bear(c0)
      ? { name: "Inverted Hammer", type: "bullish", reliability: 66,
          description: "After downtrend — buyers tried to push up. Potential reversal forming." }
      : { name: "Shooting Star", type: "bearish", reliability: 74,
          description: "Long upper shadow after uptrend = strong selling from highs. Bearish reversal." });
  }

  if (r0 > 0 && b0 / r0 > 0.9 && u0 / r0 < 0.05 && l0 / r0 < 0.05) {
    out.push(bull(c0)
      ? { name: "Bullish Marubozu", type: "bullish", reliability: 86,
          description: "Full bullish body with no wicks. Buyers in complete control." }
      : { name: "Bearish Marubozu", type: "bearish", reliability: 86,
          description: "Full bearish body with no wicks. Sellers in complete control." });
  }

  if (r0 > 0 && b0 / r0 < 0.3 && u0 > b0 && l0 > b0) {
    out.push({ name: "Spinning Top", type: "neutral", reliability: 44,
      description: "Small body between equal shadows. Consolidation and market indecision." });
  }

  // ── TWO CANDLE ─────────────────────────────────────────────────────────────

  if (c1) {
    const b1 = body(c1);

    if (bear(c1) && bull(c0) && c0.open < c1.close && c0.close > c1.open) {
      out.push({ name: "Bullish Engulfing", type: "bullish", reliability: 83,
        description: "Bullish candle fully engulfs prior bearish. Strong reversal signal." });
    }

    if (bull(c1) && bear(c0) && c0.open > c1.close && c0.close < c1.open) {
      out.push({ name: "Bearish Engulfing", type: "bearish", reliability: 83,
        description: "Bearish candle fully engulfs prior bullish. Strong reversal signal." });
    }

    if (bear(c1) && bull(c0) && b1 > 0 && c0.open > c1.close && c0.close < c1.open && b0 < b1 * 0.5) {
      out.push({ name: "Bullish Harami", type: "bullish", reliability: 67,
        description: "Small bullish candle inside prior large bearish. Momentum shift forming." });
    }

    if (bull(c1) && bear(c0) && b1 > 0 && c0.open < c1.close && c0.close > c1.open && b0 < b1 * 0.5) {
      out.push({ name: "Bearish Harami", type: "bearish", reliability: 67,
        description: "Small bearish candle inside prior large bullish. Momentum weakening." });
    }

    if (bear(c1) && bull(c0) && b1 > 0 && c0.open < c1.low && c0.close > mid(c1) && c0.close < c1.open) {
      out.push({ name: "Piercing Line", type: "bullish", reliability: 76,
        description: "Opens below low, closes above midpoint. Bullish reversal at support." });
    }

    if (bull(c1) && bear(c0) && b1 > 0 && c0.open > c1.high && c0.close < mid(c1) && c0.close > c1.open) {
      out.push({ name: "Dark Cloud Cover", type: "bearish", reliability: 76,
        description: "Opens above high, closes below midpoint. Bearish reversal at resistance." });
    }

    if (Math.abs(c0.low - c1.low) / (c0.low || 1) < 0.0015 && bear(c1) && bull(c0)) {
      out.push({ name: "Tweezer Bottom", type: "bullish", reliability: 70,
        description: "Equal lows = strong support zone. Bullish reversal signal." });
    }

    if (Math.abs(c0.high - c1.high) / (c0.high || 1) < 0.0015 && bull(c1) && bear(c0)) {
      out.push({ name: "Tweezer Top", type: "bearish", reliability: 70,
        description: "Equal highs = strong resistance zone. Bearish reversal signal." });
    }

    if (bear(c1) && bull(c0) && b1 > 0 && b0 > b1 * 1.5 &&
        c0.open <= c1.close && c0.close >= c1.open) {
      out.push({ name: "Kicking Bullish", type: "bullish", reliability: 88,
        description: "Large gap + full reversal candle. Very strong bullish momentum shift." });
    }

    if (bull(c1) && bear(c0) && b1 > 0 && b0 > b1 * 1.5 &&
        c0.open >= c1.close && c0.close <= c1.open) {
      out.push({ name: "Kicking Bearish", type: "bearish", reliability: 88,
        description: "Large gap + full reversal candle. Very strong bearish momentum shift." });
    }
  }

  // ── THREE CANDLE ───────────────────────────────────────────────────────────

  if (c1 && c2) {
    const b2 = body(c2);

    if (bear(c2) && b2 > 0 && body(c1) < b2 * 0.35 && bull(c0) && c0.close > mid(c2)) {
      out.push({ name: "Morning Star", type: "bullish", reliability: 89,
        description: "3-candle reversal: bearish → small star → strong bullish. Highly reliable." });
    }

    if (bull(c2) && b2 > 0 && body(c1) < b2 * 0.35 && bear(c0) && c0.close < mid(c2)) {
      out.push({ name: "Evening Star", type: "bearish", reliability: 89,
        description: "3-candle top reversal: bullish → small star → strong bearish. Highly reliable." });
    }

    if (bull(c2) && bull(c1) && bull(c0) &&
        c0.close > c1.close && c1.close > c2.close &&
        c1.open > c2.open && c0.open > c1.open) {
      out.push({ name: "Three White Soldiers", type: "bullish", reliability: 91,
        description: "3 consecutive higher-closing bullish candles. Strong uptrend continuation." });
    }

    if (bear(c2) && bear(c1) && bear(c0) &&
        c0.close < c1.close && c1.close < c2.close &&
        c1.open < c2.open && c0.open < c1.open) {
      out.push({ name: "Three Black Crows", type: "bearish", reliability: 91,
        description: "3 consecutive lower-closing bearish candles. Strong downtrend continuation." });
    }

    if (bear(c2) && bull(c1) && bull(c0) &&
        c1.open > c2.close && c1.close < c2.open && c0.close > c2.open) {
      out.push({ name: "Three Inside Up", type: "bullish", reliability: 80,
        description: "Confirmed reversal: bearish → bullish harami → bullish confirmation." });
    }

    if (bull(c2) && bear(c1) && bear(c0) &&
        c1.open < c2.close && c1.close > c2.open && c0.close < c2.open) {
      out.push({ name: "Three Inside Down", type: "bearish", reliability: 80,
        description: "Confirmed reversal: bullish → bearish harami → bearish confirmation." });
    }

    if (bear(c2) && bull(c1) && bull(c0) &&
        c1.open < c2.open && c1.close > c2.close && body(c1) > b2 * 0.5 &&
        c0.close > c1.close) {
      out.push({ name: "Ladder Bottom", type: "bullish", reliability: 77,
        description: "Bearish candle followed by two overlapping bullish candles. Reversal forming." });
    }
  }

  return out;
}

// ── NEW: Liquidity & Volatility helpers ───────────────────────────────────────

/** Average volume over last N candles */
function avgVolume(candles: Candle[], n = 20): number {
  const slice = candles.slice(-n);
  if (slice.length === 0) return 0;
  return slice.reduce((s, c) => s + (c.volume ?? 0), 0) / slice.length;
}

/** Current candle volume vs average — liquidity spike ratio */
function liquidityRatio(candles: Candle[]): number {
  const avg = avgVolume(candles, 20);
  if (avg === 0) return 1;
  const last = candles[candles.length - 1];
  return (last.volume ?? 0) / avg;
}

/** ATR-based volatility regime: "low" | "normal" | "high" | "extreme" */
function volatilityRegime(atr: number | null, price: number): "low" | "normal" | "high" | "extreme" {
  if (atr === null || price === 0) return "normal";
  const atrPct = (atr / price) * 100;
  if (atrPct < 0.3) return "low";
  if (atrPct < 1.2) return "normal";
  if (atrPct < 3.0) return "high";
  return "extreme";
}

// ── scoreSignal — enhanced with liquidity + volatility awareness ───────────────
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
    if (p.type === "bullish") bullScore += p.reliability;
    if (p.type === "bearish") bearScore += p.reliability;
  }

  const { rsi, ema9, ema21, ema50, ema200, macdHist } = indicators;

  if (rsi !== null) {
    if (rsi < 30) bullScore += 18;
    else if (rsi < 40) bullScore += 8;
    if (rsi > 70) bearScore += 18;
    else if (rsi > 60) bearScore += 8;
  }

  // EMA trend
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

  // ── NEW: Liquidity check ─────────────────────────────────────────────────
  const liqRatio = candles ? liquidityRatio(candles) : 1;
  const liquidityOk = liqRatio >= 0.5; // volume >= 50% of avg = acceptable

  // Liquidity spike (>2x avg) = confirmation bonus
  if (liqRatio > 2.0) {
    // High volume confirms the dominant direction
    if (bullScore > bearScore) bullScore += 8;
    else if (bearScore > bullScore) bearScore += 8;
  }

  // Very low liquidity = reduce confidence (thin market, unreliable signals)
  if (liqRatio < 0.3) {
    bullScore = Math.round(bullScore * 0.7);
    bearScore = Math.round(bearScore * 0.7);
  }

  // ── NEW: Volatility regime ───────────────────────────────────────────────
  const lastPrice = candles ? candles[candles.length - 1]?.close ?? 0 : 0;
  const volRegime = volatilityRegime(indicators.atr ?? null, lastPrice);

  // Extreme volatility: reduce confidence — signals unreliable in chaos
  if (volRegime === "extreme") {
    bullScore = Math.round(bullScore * 0.75);
    bearScore = Math.round(bearScore * 0.75);
  }

  // High volatility with liquidity spike = momentum trade, slight boost
  if (volRegime === "high" && liqRatio > 1.5) {
    if (bullScore > bearScore) bullScore += 5;
    else if (bearScore > bullScore) bearScore += 5;
  }

  // Low volatility = market sleeping, reduce signal strength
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

  // Counter-trend: signal contradicts EMA alignment
  const counterTrend =
    (signal === "BUY" && emaTrend === "bearish") ||
    (signal === "SELL" && emaTrend === "bullish");

  // ── NEW: Dynamic confidence cap based on market conditions ───────────────
  let cap: number;
  if (volRegime === "extreme") {
    cap = 55; // Extreme volatility = never trust signal fully
  } else if (!liquidityOk) {
    cap = 58; // Thin market = unreliable
  } else if (counterTrend) {
    cap = 60; // Against trend = risky
  } else if (signal === "HOLD") {
    cap = 65;
  } else if (volRegime === "high" && liqRatio > 1.5) {
    cap = 80; // High vol + high liquidity = strong momentum, allow higher conf
  } else {
    cap = 75; // Normal conditions
  }

  const confidence = Math.min(rawConf, cap);

  return {
    signal,
    confidence,
    counterTrend,
    emaTrend,
    liquidityOk,
    volatilityRegime: volRegime,
  };
}