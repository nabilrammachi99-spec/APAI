---
name: Trading terminal data sources
description: Where each asset class gets its price and candle data on Replit (geo-restrictions apply).
---

# Data Sources

| Asset | Price endpoint | Candle endpoint |
|-------|---------------|-----------------|
| BTC/ETH | Kraken REST API | Yahoo Finance (BTC-USD, ETH-USD) |
| XAU/XAG | stooq.com spot (xauusd, xagusd) | stooq.com spot candles (NOT GC=F/SI=F) |
| Forex | Yahoo Finance candles last close | Yahoo Finance |
| Stocks/Indices | Yahoo Finance candles last close | Yahoo Finance |

**Why stooq for metals (critical):**
GC=F (Yahoo gold futures) trades $50–200+ above spot. Using GC=F for candles causes ~$1000+ discrepancy vs real spot price. Must use stooq `xauusd`/`xagusd` for BOTH price display AND candle data.

**Stooq candle URL format:**
- Daily: `https://stooq.com/q/d/l/?s=xauusd&i=d` → CSV: `Date,Open,High,Low,Close,Volume`
- 5-min: `https://stooq.com/q/d/l/?s=xauusd&i=5` → CSV: `Date,Time,Open,High,Low,Close,Volume`
- Hourly: `https://stooq.com/q/d/l/?s=xauusd&i=h`
- Weekly: `https://stooq.com/q/d/l/?s=xauusd&i=w`
- Stooq returns data newest-first — always `sort()` ascending after parsing.
- 4h candles = aggregate 4× hourly stooq candles via `aggregateNh()`.

**Binance:** returns HTTP 451 (geo-blocked) from Replit servers — do not use.
**Kraken:** not geo-blocked, real-time, used only for BTC/ETH price display.
