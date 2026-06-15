import { Router } from "express";
import { getCandles, SUPPORTED_SYMBOLS } from "../lib/candleFetcher.js";
import { computeAll } from "../lib/indicators.js";
import { detectPatterns, scoreSignal } from "../lib/patterns.js";

const router = Router();

// All timeframes to scan — tier_required will gate access on the frontend
const SCAN_TIMEFRAMES = ["1m", "5m", "15m", "30m", "1h", "4h", "1d"];

type TierRequired = "free" | "pro" | "premium";

function getTierRequired(tf: string): TierRequired {
  if (["1m", "5m", "15m"].includes(tf)) return "premium";
  if (["30m", "1h"].includes(tf)) return "pro";
  return "free";
}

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
    tier_required: TierRequired;
    weak?: boolean;
    consolidating?: boolean;
  }> = [];

  const tasks = SUPPORTED_SYMBOLS.flatMap(sym =>
    SCAN_TIMEFRAMES.map(tf => ({ sym, tf }))
  );

  await Promise.allSettled(tasks.map(async ({ sym, tf }) => {
    try {
      const candles = await getCandles(sym, tf, 150);
      if (candles.length < 28) return; // minimum for Wilder RSI warmup
      const ind = computeAll(candles);
      const patterns = detectPatterns(candles);
      const scored = scoreSignal(patterns, ind);
      let signal = scored.signal;
      let confidence = scored.confidence;

      let weak = false;
      let consolidating = false;

      // ── ATR noise filter for 1m / 5m ────────────────────────────────────────
      if (tf === "1m" || tf === "5m") {
        const last = candles[candles.length - 1];
        const body = Math.abs(last.close - last.open);
        const atr = ind.atr ?? last.close * 0.005;
        if (atr > 0 && body < 0.3 * atr) {
          confidence = Math.min(confidence, 40);
          weak = true;
        }
      }

      // ── Bollinger Band squeeze for 15m / 30m ─────────────────────────────────
      if ((tf === "15m" || tf === "30m") && candles.length >= 20) {
        const closes = candles.slice(-20).map(c => c.close);
        const mean = closes.reduce((a, b) => a + b, 0) / closes.length;
        const std = Math.sqrt(closes.reduce((s, c) => s + (c - mean) ** 2, 0) / closes.length);
        const bbWidth = mean > 0 ? (2 * std * 2) / mean : 0;
        if (bbWidth < 0.01) {
          signal = "HOLD";
          confidence = Math.min(confidence, 45);
          consolidating = true;
        }
      }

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

      const trend: "bullish" | "bearish" | "mixed" =
        ind.ema9 != null && ind.ema21 != null && ind.ema50 != null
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
        tier_required: getTierRequired(tf),
        weak,
        consolidating,
      });
    } catch { /* skip failed */ }
  }));

  // Sort: BUY/SELL first, then confidence desc
  results.sort((a, b) => {
    const rank = (s: string) => s === "BUY" ? 0 : s === "SELL" ? 1 : 2;
    if (rank(a.signal) !== rank(b.signal)) return rank(a.signal) - rank(b.signal);
    return b.confidence - a.confidence;
  });

  res.json(results);
});

export default router;
