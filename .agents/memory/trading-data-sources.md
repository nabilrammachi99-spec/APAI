---
name: Trading terminal data sources
description: Where each asset class gets its price and candle data on Replit (geo-restrictions apply).
---

# Data Sources

| Asset | Price endpoint | Candle endpoint |
|-------|---------------|-----------------|
| BTC/ETH | Kraken REST API | Yahoo Finance (BTC-USD, ETH-USD) |
| XAU/XAG | gold-api.com spot (XAU, XAG) | Yahoo Finance GC=F / SI=F (normalized to spot) |
| Forex | Yahoo Finance candles last close | Yahoo Finance |
| Stocks/Indices | Yahoo Finance candles last close | Yahoo Finance |

## Metals specifics

**Stooq is fully blocked** as of June 2026 — CloudFlare JS challenge on ALL stooq endpoints (`/q/l/` and `/q/d/l/`). Do not use stooq for anything.

**Price (market watch)**: `https://api.gold-api.com/price/XAU` and `/price/XAG`
- Returns JSON: `{ price: 4357, symbol: "XAU", ... }` — no change_percentage field
- changePct computed from Yahoo Finance GC=F/SI=F daily candles (`range=5d&interval=1d`)
- Must use `range=5d` not `range=2d` to ensure ≥2 closes even on Mondays/post-holiday

**Candles (chart)**: Yahoo Finance `GC=F` (gold) and `SI=F` (silver)
- After fetching, apply spot normalization: `offset = goldApiSpotPrice - lastCandleClose`
- Only apply if offset < 3% of price (safety guard)
- Spot price cached 30s in `spotCache` Map to avoid hammering gold-api.com

**Binance:** returns HTTP 451 (geo-blocked) from Replit servers — do not use.
**Kraken:** not geo-blocked, real-time, used only for BTC/ETH price display.
