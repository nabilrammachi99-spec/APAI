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
      // Use 1m candles for live price (most recent close = live price)
      // Use 1d candles for daily change%
      const [minuteCandles, dailyCandles] = await Promise.allSettled([
        getCandles(symbol, "1m", 5),
        getCandles(symbol, "1d", 2),
      ]);

      let price: number | null = null;
      let changePct: number | null = null;

      // Live price from 1m data
      if (minuteCandles.status === "fulfilled" && minuteCandles.value.length > 0) {
        const latest = minuteCandles.value[minuteCandles.value.length - 1];
        price = latest.close;
      }

      // Fallback to 1d if 1m unavailable
      if (price === null && dailyCandles.status === "fulfilled" && dailyCandles.value.length > 0) {
        price = dailyCandles.value[dailyCandles.value.length - 1].close;
      }

      // Daily change%: today's live price vs yesterday's close
      if (dailyCandles.status === "fulfilled" && dailyCandles.value.length >= 2) {
        const prevClose = dailyCandles.value[dailyCandles.value.length - 2].close;
        if (price !== null && prevClose > 0) {
          changePct = ((price - prevClose) / prevClose) * 100;
        }
      } else if (dailyCandles.status === "fulfilled" && dailyCandles.value.length === 1) {
        // Only today's candle: use open vs close
        const today = dailyCandles.value[0];
        if (price !== null && today.open > 0) {
          changePct = ((price - today.open) / today.open) * 100;
        }
      }

      return { symbol, price, changePct };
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
