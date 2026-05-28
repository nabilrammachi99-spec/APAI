import { Router } from "express";
import { getCandles, SUPPORTED_SYMBOLS, SUPPORTED_INTERVALS } from "../lib/candleFetcher.js";
import { computeAll } from "../lib/indicators.js";
import { detectPatterns, scoreSignal } from "../lib/patterns.js";

const router = Router();

const SCAN_TIMEFRAMES = ["1h", "4h", "1d"];

router.get("/signals/scan", async (req, res) => {
  const results: Array<{
    symbol: string;
    interval: string;
    signal: "BUY" | "SELL" | "HOLD";
    confidence: number;
    entryPrice: number;
    takeProfit: number[];
    stopLoss: number;
    patterns: string[];
    rsi: number | null;
    trend: "bullish" | "bearish" | "mixed";
  }> = [];

  const tasks = SUPPORTED_SYMBOLS.flatMap(sym =>
    SCAN_TIMEFRAMES.map(tf => ({ sym, tf }))
  );

  await Promise.allSettled(tasks.map(async ({ sym, tf }) => {
    try {
      const candles = await getCandles(sym, tf, 100);
      if (candles.length < 3) return;
      const ind = computeAll(candles);
      const patterns = detectPatterns(candles);
      const { signal, confidence } = scoreSignal(patterns, ind);
      const entry = candles[candles.length - 1].close;
      const atr = ind.atr ?? entry * 0.005;

      let takeProfit: number[];
      let stopLoss: number;
      if (signal === "BUY") {
        takeProfit = [entry + 1.5 * atr, entry + 2.5 * atr, entry + 4.0 * atr].map(v => parseFloat(v.toFixed(6)));
        stopLoss = parseFloat((entry - 1.2 * atr).toFixed(6));
      } else if (signal === "SELL") {
        takeProfit = [entry - 1.5 * atr, entry - 2.5 * atr, entry - 4.0 * atr].map(v => parseFloat(v.toFixed(6)));
        stopLoss = parseFloat((entry + 1.2 * atr).toFixed(6));
      } else {
        takeProfit = [entry + atr, entry + 2 * atr, entry - atr].map(v => parseFloat(v.toFixed(6)));
        stopLoss = parseFloat((entry - atr * 0.8).toFixed(6));
      }

      const trend = ind.ema9 != null && ind.ema21 != null && ind.ema50 != null
        ? (ind.ema9 > ind.ema21 && ind.ema21 > ind.ema50 ? "bullish"
          : ind.ema9 < ind.ema21 && ind.ema21 < ind.ema50 ? "bearish" : "mixed")
        : "mixed";

      results.push({
        symbol: sym,
        interval: tf,
        signal,
        confidence,
        entryPrice: parseFloat(entry.toFixed(6)),
        takeProfit,
        stopLoss,
        patterns: patterns.map(p => p.name),
        rsi: ind.rsi,
        trend,
      });
    } catch { /* skip failed */ }
  }));

  // Sort: BUY/SELL first, then by confidence desc
  results.sort((a, b) => {
    const rank = (s: string) => s === "BUY" ? 0 : s === "SELL" ? 1 : 2;
    if (rank(a.signal) !== rank(b.signal)) return rank(a.signal) - rank(b.signal);
    return b.confidence - a.confidence;
  });

  res.json(results);
});

export default router;
