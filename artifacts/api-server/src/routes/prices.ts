import { Router } from "express";
import { getCandles, SUPPORTED_SYMBOLS } from "../lib/candleFetcher.js";

const router = Router();

let priceCache: { data: unknown; ts: number } | null = null;
const CACHE_MS = 8_000;

router.get("/prices", async (_req, res) => {
  if (priceCache && Date.now() - priceCache.ts < CACHE_MS) {
    res.json(priceCache.data);
    return;
  }

  const results = await Promise.allSettled(
    SUPPORTED_SYMBOLS.map(async (symbol) => {
      const candles = await getCandles(symbol, "1d", 2);
      if (candles.length === 0) return { symbol, price: null, changePct: null };
      const latest = candles[candles.length - 1];
      const prev   = candles.length > 1 ? candles[candles.length - 2] : null;
      const changePct = prev && prev.close > 0
        ? ((latest.close - prev.close) / prev.close) * 100
        : null;
      return { symbol, price: latest.close, changePct };
    })
  );

  const data: Record<string, { price: number | null; changePct: number | null }> = {};
  for (const r of results) {
    if (r.status === "fulfilled" && r.value) {
      data[r.value.symbol] = { price: r.value.price, changePct: r.value.changePct };
    }
  }

  priceCache = { data, ts: Date.now() };
  res.json(data);
});

export default router;
