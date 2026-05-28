import { Router } from "express";
import { getCandles, SUPPORTED_SYMBOLS, SUPPORTED_INTERVALS } from "../lib/candleFetcher.js";

const router = Router();

router.get("/candles/:symbol/:interval", async (req, res) => {
  const { symbol, interval } = req.params;
  const limit = Math.min(parseInt(req.query["limit"] as string) || 300, 1000);

  if (!SUPPORTED_SYMBOLS.includes(symbol)) {
    res.status(400).json({ error: `Unknown symbol: ${symbol}` });
    return;
  }
  if (!SUPPORTED_INTERVALS.includes(interval)) {
    res.status(400).json({ error: `Unknown interval: ${interval}` });
    return;
  }

  try {
    const candles = await getCandles(symbol, interval, limit);
    res.json(candles);
  } catch (err) {
    req.log.error({ err }, "candles route error");
    res.status(503).json({ error: "Failed to fetch candle data" });
  }
});

export default router;
