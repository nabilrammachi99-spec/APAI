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
        const { signal, confidence } = scoreSignal(patterns, indicators);

        const last = candles[candles.length - 1];
        const entryPrice = last.close;
        const atr = indicators.atr ?? entryPrice * 0.005;
        const dir = signal === "SELL" ? -1 : 1;

        const fix = (n: number) => parseFloat(n.toFixed(6));
        return {
          interval,
          signal,
          confidence,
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

    let verdict: string;
    if (bullRatio >= 0.75)      verdict = "STRONG BUY";
    else if (bullRatio >= 0.58) verdict = "BUY";
    else if (bullRatio <= 0.25) verdict = "STRONG SELL";
    else if (bullRatio <= 0.42) verdict = "SELL";
    else                         verdict = "NEUTRAL";

    const primary = results.find(t => t.interval === "4h")
      ?? results.find(t => t.interval === "1h")
      ?? results[0];

    const rr = primary
      ? parseFloat((Math.abs(primary.tp2 - primary.entryPrice) / (Math.abs(primary.sl - primary.entryPrice) + 0.0001)).toFixed(2))
      : 0;

    res.json({
      symbol,
      timeframes: results,
      overall: {
        verdict, bullPct, bearPct, rr,
        entry: primary.entryPrice,
        tp1: primary.tp1, tp2: primary.tp2, tp3: primary.tp3, sl: primary.sl,
      },
    });
  } catch (err) {
    req.log.error({ err }, "deep-analysis error");
    res.status(503).json({ error: "Deep analysis failed" });
  }
});

export default router;
