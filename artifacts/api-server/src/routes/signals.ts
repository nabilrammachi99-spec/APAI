import { Router } from "express";
import { getCandles, SUPPORTED_SYMBOLS } from "../lib/candleFetcher.js";
import { computeAll } from "../lib/indicators.js";
import { detectPatterns, scoreSignal } from "../lib/patterns.js";

const router = Router();
const SCAN_INTERVAL = "1h";

type SignalResult = {
  symbol: string;
  signal: "BUY" | "SELL" | "HOLD";
  confidence: number;
  pattern: string;
  interval: string;
  takeProfit: number[];
  stopLoss: number;
  entryPrice: number;
  timestamp: string;
};

router.get("/signals", async (req, res) => {
  try {
    const results = await Promise.allSettled(
      SUPPORTED_SYMBOLS.map(async (symbol): Promise<SignalResult | null> => {
        const candles = await getCandles(symbol, SCAN_INTERVAL, 300);
        if (candles.length < 5) return null;
        const indicators = computeAll(candles);
        const patterns = detectPatterns(candles);
        const { signal, confidence } = scoreSignal(patterns, indicators);
        if (signal === "HOLD" && patterns.length === 0) return null;
        const entryPrice = candles[candles.length - 1].close;
        const atrVal = indicators.atr ?? entryPrice * 0.005;
        const topPattern = patterns.sort((a, b) => b.reliability - a.reliability)[0];
        let takeProfit: number[];
        let stopLoss: number;
        if (signal === "BUY") {
          takeProfit = [entryPrice + 1.5 * atrVal, entryPrice + 2.5 * atrVal, entryPrice + 4 * atrVal];
          stopLoss = entryPrice - 1.2 * atrVal;
        } else if (signal === "SELL") {
          takeProfit = [entryPrice - 1.5 * atrVal, entryPrice - 2.5 * atrVal, entryPrice - 4 * atrVal];
          stopLoss = entryPrice + 1.2 * atrVal;
        } else {
          takeProfit = [entryPrice + atrVal, entryPrice + 2 * atrVal, entryPrice - atrVal];
          stopLoss = entryPrice - atrVal;
        }
        return {
          symbol,
          signal,
          confidence,
          pattern: topPattern?.name ?? "No pattern",
          interval: SCAN_INTERVAL,
          takeProfit: takeProfit.map((v) => parseFloat(v.toFixed(6))),
          stopLoss: parseFloat(stopLoss.toFixed(6)),
          entryPrice: parseFloat(entryPrice.toFixed(6)),
          timestamp: new Date().toISOString(),
        };
      })
    );

    const signals = results
      .filter((r): r is PromiseFulfilledResult<SignalResult> =>
        r.status === "fulfilled" && r.value !== null
      )
      .map((r) => r.value)
      .sort((a, b) => b.confidence - a.confidence);

    res.json(signals);
  } catch (err) {
    req.log.error({ err }, "signals route error");
    res.status(503).json({ error: "Signals scan failed" });
  }
});

export default router;