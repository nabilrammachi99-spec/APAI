import { Router } from "express";
import { getCandles, SUPPORTED_SYMBOLS } from "../lib/candleFetcher.js";
import { computeAll } from "../lib/indicators.js";
import { detectPatterns, scoreSignal } from "../lib/patterns.js";

const router = Router();

const DEEP_TFS = ["15m", "1h", "4h", "1d", "1w"] as const;
const TF_WEIGHT: Record<string, number> = {
  "15m": 1, "1h": 2, "4h": 3, "1d": 4, "1w": 5,
};

export interface TFAnalysis {
  interval: string;
  signal: "BUY" | "SELL" | "HOLD";
  confidence: number;
  counterTrend: boolean;
  emaTrend: "bullish" | "bearish" | "neutral";
  patterns: { name: string; type: string; reliability: number; description: string }[];
  indicators: {
    rsi: number | null; macdLine: number | null; macdHist: number | null;
    ema9: number | null; ema21: number | null; ema50: number | null; ema200: number | null; atr: number | null;
  };
  entryPrice: number;
  tp1: number; tp2: number; tp3: number; sl: number;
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

    let bullScore = 0, bearScore = 0;
    for (const tf of results) {
      const w = TF_WEIGHT[tf.interval] ?? 1;
      if (tf.signal === "BUY")  bullScore += w * (tf.confidence / 100);
      if (tf.signal === "SELL") bearScore += w * (tf.confidence / 100);
    }

    const norm = bullScore + bearScore + 0.001;
    const bullRatio = bullScore / norm;
    const bullPct = Math.round(bullRatio * 100);
    const bearPct = Math.round((1 - bullRatio) * 100);

    // Primary timeframe for risk levels
    const primary = results.find(t => t.interval === "4h")
      ?? results.find(t => t.interval === "1h")
      ?? results[0];

    const primaryRSI = primary.indicators.rsi;

    // EMA trend of primary TF
    const primaryEmaTrend = primary.emaTrend;

    const buyTFs  = results.filter(t => t.signal === "BUY").length;
    const sellTFs = results.filter(t => t.signal === "SELL").length;
    const rsiOkBuy  = primaryRSI == null || (primaryRSI >= 40 && primaryRSI <= 65);
    const rsiOkSell = primaryRSI == null || (primaryRSI >= 35 && primaryRSI <= 60);

    // FIX: STRONG BUY/SELL only when 4+/5 TFs agree + EMA confirms + RSI in safe zone
    let verdict: string;
    const signalDir = bullRatio > 0.5 ? "BUY" : "SELL";
    const isCounterTrend =
      (signalDir === "BUY"  && primaryEmaTrend === "bearish") ||
      (signalDir === "SELL" && primaryEmaTrend === "bullish");

    if (bullRatio >= 0.75) {
      if (buyTFs >= 4 && primaryEmaTrend === "bullish" && rsiOkBuy) verdict = "STRONG BUY";
      else if (isCounterTrend) verdict = "COUNTER-TREND BUY";
      else verdict = "BUY";
    } else if (bullRatio >= 0.58) {
      verdict = isCounterTrend ? "COUNTER-TREND BUY" : "BUY";
    } else if (bullRatio <= 0.25) {
      if (sellTFs >= 4 && primaryEmaTrend === "bearish" && rsiOkSell) verdict = "STRONG SELL";
      else if (isCounterTrend) verdict = "COUNTER-TREND SELL";
      else verdict = "SELL";
    } else if (bullRatio <= 0.42) {
      verdict = isCounterTrend ? "COUNTER-TREND SELL" : "SELL";
    } else {
      verdict = "NEUTRAL";
    }

    const rr = primary
      ? parseFloat((Math.abs(primary.tp2 - primary.entryPrice) / (Math.abs(primary.sl - primary.entryPrice) + 0.0001)).toFixed(2))
      : 0;

    // ── Risk Management ─────────────────────────────────────────────────────
    const entry = primary.entryPrice;
    const sl    = primary.sl;
    const slDistance = Math.abs(entry - sl);
    const slPct = parseFloat(((slDistance / entry) * 100).toFixed(2));
    const riskColor: "green" | "orange" | "red" =
      slPct < 2 ? "green" : slPct < 3 ? "orange" : "red";

    // Position size
    let positionSize: string;
    if (isCounterTrend) {
      positionSize = "Reduced (30–50%)";
    } else if (
      primary.indicators.macdHist != null &&
      ((signalDir === "BUY"  && primary.indicators.macdHist < 0) ||
       (signalDir === "SELL" && primary.indicators.macdHist > 0))
    ) {
      positionSize = "Reduced (50%)";
    } else {
      positionSize = "Full size (100%)";
    }

    // Invalidation level (use more decimals for small-priced assets)
    const decPlaces = entry > 1000 ? 2 : entry > 10 ? 4 : 6;
    const slFormatted = sl.toFixed(decPlaces);
    const invalidation = `Price closes ${signalDir === "BUY" ? "below" : "above"} ${slFormatted} on ${primary.interval.toUpperCase()} candle`;

    res.json({
      symbol,
      timeframes: results,
      overall: {
        verdict, bullPct, bearPct, rr,
        entry: primary.entryPrice,
        tp1: primary.tp1, tp2: primary.tp2, tp3: primary.tp3, sl: primary.sl,
        emaTrend: primaryEmaTrend,
        isCounterTrend,
        positionSize,
        slPct,
        riskColor,
        invalidation,
      },
    });
  } catch (err) {
    req.log.error({ err }, "deep-analysis error");
    res.status(503).json({ error: "Deep analysis failed" });
  }
});

export default router;
