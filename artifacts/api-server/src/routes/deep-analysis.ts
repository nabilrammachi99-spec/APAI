import { Router } from "express";
import { getCandles, SUPPORTED_SYMBOLS } from "../lib/candleFetcher.js";
import { computeAll } from "../lib/indicators.js";
import { detectPatterns, scoreSignal } from "../lib/patterns.js";

const router = Router();

// Timeframes: 1H/4H/1D drive weighted verdict; 15M/30M shown for context
const DEEP_TFS = ["15m", "30m", "1h", "4h", "1d"] as const;

// Weights used for the weighted verdict (must sum to 1.0)
const VERDICT_WEIGHTS: Record<string, number> = {
  "1h": 0.2,
  "4h": 0.4,
  "1d": 0.4,
};

export interface TFAnalysis {
  interval: string;
  signal: "BUY" | "SELL" | "HOLD";
  confidence: number;
  counterTrend: boolean;
  emaTrend: "bullish" | "bearish" | "neutral";
  patterns: { name: string; type: string; reliability: number; description: string }[];
  indicators: {
    rsi: number | null;
    macdLine: number | null;
    macdHist: number | null;
    ema9: number | null;
    ema21: number | null;
    ema50: number | null;
    ema200: number | null;
    atr: number | null;
    bbUpper: number | null;
    bbMiddle: number | null;
    bbLower: number | null;
    bbWidthPct: number | null;
    bbPosition: "above" | "below" | "inside" | null;
    volumeRatio: number | null;
  };
  entryPrice: number;
  tp1: number; tp2: number; tp3: number; sl: number;
}

// Convert signal + confidence to a numeric score for weighted verdict
function tfScore(signal: string, confidence: number): number {
  if (signal === "HOLD") return 0;
  const isBuy = signal === "BUY";
  // Strong = high confidence (>=65), Weak = medium (55–64)
  const magnitude = confidence >= 65 ? 1.0 : confidence >= 55 ? 0.5 : 0;
  return isBuy ? magnitude : -magnitude;
}

router.get("/deep-analysis/:symbol", async (req, res) => {
  const { symbol } = req.params;

  if (!SUPPORTED_SYMBOLS.includes(symbol)) {
    res.status(400).json({ error: `Unknown symbol: ${symbol}` });
    return;
  }

  try {
    const settled = await Promise.allSettled(
      DEEP_TFS.map(async (interval): Promise<TFAnalysis> => {
        const candles = await getCandles(symbol, interval, 300);
        if (candles.length < 5) throw new Error("insufficient data");

        const indicators = computeAll(candles);
        const patterns = detectPatterns(candles);
        const { signal, confidence, counterTrend, emaTrend } = scoreSignal(patterns, indicators);

        const last = candles[candles.length - 1];
        const entryPrice = last.close;
        const atr = indicators.atr ?? entryPrice * 0.005;
        const dir = signal === "SELL" ? -1 : 1;

        const fix = (n: number) => parseFloat(n.toFixed(6));
        return {
          interval,
          signal,
          confidence,
          counterTrend,
          emaTrend,
          patterns,
          indicators,
          entryPrice: fix(entryPrice),
          tp1: fix(entryPrice + dir * 1.5 * atr),
          tp2: fix(entryPrice + dir * 2.5 * atr),
          tp3: fix(entryPrice + dir * 4.0 * atr),
          sl:  fix(entryPrice - dir * 1.2 * atr),
        };
      })
    );

    const results: TFAnalysis[] = settled
      .filter((r): r is PromiseFulfilledResult<TFAnalysis> => r.status === "fulfilled")
      .map(r => r.value);

    if (results.length === 0) {
      res.status(503).json({ error: "No timeframe data available" });
      return;
    }

    // ── Weighted Verdict (1H × 0.2, 4H × 0.4, 1D × 0.4) ────────────────────
    let weightedScore = 0;
    let weightUsed = 0;
    for (const tf of results) {
      const w = VERDICT_WEIGHTS[tf.interval];
      if (w == null) continue;
      weightedScore += tfScore(tf.signal, tf.confidence) * w;
      weightUsed += w;
    }
    // Normalise if not all 3 core TFs were available
    if (weightUsed > 0 && weightUsed < 1) weightedScore = weightedScore / weightUsed;

    let rawConfidence = Math.abs(weightedScore) * 82;

    // ── Conflict Detection: 1H vs 1D ─────────────────────────────────────────
    const tf1h = results.find(t => t.interval === "1h");
    const tf4h = results.find(t => t.interval === "4h");
    const tf1d = results.find(t => t.interval === "1d");

    let conflictWarning: string | null = null;
    if (tf1h && tf1d && tf1h.signal !== "HOLD" && tf1d.signal !== "HOLD" && tf1h.signal !== tf1d.signal) {
      // Follow 1D direction and penalise confidence
      const conflictDir = tf1d.signal;
      weightedScore = Math.abs(weightedScore) * (conflictDir === "BUY" ? 1 : -1);
      rawConfidence *= 0.75; // -25%
      conflictWarning = `⚠️ Timeframe conflict detected — 1H signals ${tf1h.signal} but 1D signals ${tf1d.signal}. Following 1D direction. Trade with caution.`;
    }

    // ── Primary TF for levels ────────────────────────────────────────────────
    const primary = tf4h ?? tf1h ?? results[0];
    const primaryRSI = primary.indicators.rsi;
    const primaryEmaTrend = primary.emaTrend;

    // ── Volume Confirmation (primary TF) ─────────────────────────────────────
    const volRatio = primary.indicators.volumeRatio;
    let volumeConfirmation: string | null = null;
    if (volRatio != null && weightedScore !== 0) {
      if (volRatio > 1.5) {
        rawConfidence = Math.min(rawConfidence + 5, 82);
        volumeConfirmation = `✅ Volume confirmed — ${volRatio.toFixed(1)}× average (strong move)`;
      } else if (volRatio < 0.7) {
        rawConfidence = Math.max(rawConfidence - 10, 0);
        volumeConfirmation = `⚠️ Low volume — ${volRatio.toFixed(1)}× average (weak conviction)`;
      } else {
        volumeConfirmation = `Volume neutral — ${volRatio.toFixed(1)}× average`;
      }
    }

    const confidence = Math.round(Math.min(rawConfidence, 82));

    // ── Direction + Verdict label ─────────────────────────────────────────────
    const signalDir = weightedScore > 0.5 ? "BUY" : weightedScore < -0.5 ? "SELL" : "HOLD";
    const isCounterTrend =
      (signalDir === "BUY"  && primaryEmaTrend === "bearish") ||
      (signalDir === "SELL" && primaryEmaTrend === "bullish");

    const buyTFs  = results.filter(t => t.signal === "BUY").length;
    const sellTFs = results.filter(t => t.signal === "SELL").length;
    const rsiOkBuy  = primaryRSI == null || (primaryRSI >= 40 && primaryRSI <= 65);
    const rsiOkSell = primaryRSI == null || (primaryRSI >= 35 && primaryRSI <= 60);

    let verdict: string;
    if (signalDir === "HOLD") {
      verdict = "NEUTRAL";
    } else if (signalDir === "BUY") {
      if (buyTFs >= 4 && primaryEmaTrend === "bullish" && rsiOkBuy && !isCounterTrend) verdict = "STRONG BUY";
      else if (isCounterTrend) verdict = "COUNTER-TREND BUY";
      else verdict = "BUY";
    } else {
      if (sellTFs >= 4 && primaryEmaTrend === "bearish" && rsiOkSell && !isCounterTrend) verdict = "STRONG SELL";
      else if (isCounterTrend) verdict = "COUNTER-TREND SELL";
      else verdict = "SELL";
    }

    // Bull / Bear probability (for the bar display — kept from display results)
    const bullScore = results.reduce((s, t) => s + (t.signal === "BUY" ? t.confidence : 0), 0);
    const bearScore = results.reduce((s, t) => s + (t.signal === "SELL" ? t.confidence : 0), 0);
    const norm = bullScore + bearScore + 0.001;
    const bullPct = Math.round((bullScore / norm) * 100);
    const bearPct = Math.round((bearScore / norm) * 100);

    const rr = primary
      ? parseFloat((Math.abs(primary.tp2 - primary.entryPrice) / (Math.abs(primary.sl - primary.entryPrice) + 0.0001)).toFixed(2))
      : 0;

    // ── Risk Management ───────────────────────────────────────────────────────
    const entry = primary.entryPrice;
    const sl    = primary.sl;
    const slDistance = Math.abs(entry - sl);
    const slPct = parseFloat(((slDistance / entry) * 100).toFixed(2));
    const riskColor: "green" | "orange" | "red" =
      slPct < 2 ? "green" : slPct < 3 ? "orange" : "red";

    let positionSize: string;
    if (isCounterTrend) {
      positionSize = "Reduced (30–50%)";
    } else if (
      primary.indicators.macdHist != null &&
      ((signalDir === "BUY" && primary.indicators.macdHist < 0) ||
       (signalDir === "SELL" && primary.indicators.macdHist > 0))
    ) {
      positionSize = "Reduced (50%)";
    } else {
      positionSize = "Full size (100%)";
    }

    const decPlaces = entry > 1000 ? 2 : entry > 10 ? 4 : 6;
    const slFormatted = sl.toFixed(decPlaces);
    const invalidation = `Price closes ${signalDir === "BUY" ? "below" : "above"} ${slFormatted} on ${primary.interval.toUpperCase()} candle`;

    res.json({
      symbol,
      timeframes: results,
      overall: {
        verdict, bullPct, bearPct, rr, confidence,
        entry: primary.entryPrice,
        tp1: primary.tp1, tp2: primary.tp2, tp3: primary.tp3, sl: primary.sl,
        emaTrend: primaryEmaTrend,
        isCounterTrend,
        positionSize,
        slPct,
        riskColor,
        invalidation,
        conflictWarning,
        volumeConfirmation,
      },
    });
  } catch (err) {
    req.log.error({ err }, "deep-analysis error");
    res.status(503).json({ error: "Deep analysis failed" });
  }
});

export default router;
