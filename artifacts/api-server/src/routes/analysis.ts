import { Router } from "express";
import { getCandles, SUPPORTED_SYMBOLS, SUPPORTED_INTERVALS } from "../lib/candleFetcher.js";
import { computeAll } from "../lib/indicators.js";
import { detectPatterns, scoreSignal } from "../lib/patterns.js";

const router = Router();

router.get("/analysis/:symbol", async (req, res) => {
  const { symbol } = req.params;
  const interval = (req.query["interval"] as string) || "1h";

  if (!SUPPORTED_SYMBOLS.includes(symbol)) {
    res.status(400).json({ error: `Unknown symbol: ${symbol}` });
    return;
  }
  if (!SUPPORTED_INTERVALS.includes(interval)) {
    res.status(400).json({ error: `Unknown interval: ${interval}` });
    return;
  }

  try {
    const candles = await getCandles(symbol, interval, 300);
    if (candles.length < 3) {
      res.status(503).json({ error: "Not enough candle data" });
      return;
    }

    const indicators = computeAll(candles);
    const patterns = detectPatterns(candles);
    const { signal, confidence } = scoreSignal(patterns, indicators);

    const entryPrice = candles[candles.length - 1].close;
    const atrVal = indicators.atr ?? entryPrice * 0.005;

    // Volatility regime (ATR-based, used for context)
    const atrPct = atrVal / entryPrice;
    const volatilityRegime: "high" | "normal" | "low" =
      atrPct > 0.015 ? "high" : atrPct < 0.005 ? "low" : "normal";

    let takeProfit: number[];
    let stopLoss: number;

    if (signal === "BUY") {
      takeProfit = [
        parseFloat((entryPrice + 1.5 * atrVal).toFixed(6)),
        parseFloat((entryPrice + 2.5 * atrVal).toFixed(6)),
        parseFloat((entryPrice + 4.0 * atrVal).toFixed(6)),
      ];
      stopLoss = parseFloat((entryPrice - 1.2 * atrVal).toFixed(6));
    } else if (signal === "SELL") {
      takeProfit = [
        parseFloat((entryPrice - 1.5 * atrVal).toFixed(6)),
        parseFloat((entryPrice - 2.5 * atrVal).toFixed(6)),
        parseFloat((entryPrice - 4.0 * atrVal).toFixed(6)),
      ];
      stopLoss = parseFloat((entryPrice + 1.2 * atrVal).toFixed(6));
    } else {
      takeProfit = [
        parseFloat((entryPrice + atrVal).toFixed(6)),
        parseFloat((entryPrice + 2 * atrVal).toFixed(6)),
        parseFloat((entryPrice - atrVal).toFixed(6)),
      ];
      stopLoss = parseFloat((entryPrice - atrVal * 0.8).toFixed(6));
    }

    res.json({
      symbol,
      interval,
      patterns,
      indicators,
      signal,
      confidence,
      takeProfit,
      stopLoss,
      entryPrice: parseFloat(entryPrice.toFixed(6)),
      volatilityRegime,
    });
  } catch (err) {
    req.log.error({ err }, "analysis route error");
    res.status(503).json({ error: "Analysis failed" });
  }
});

export default router;
