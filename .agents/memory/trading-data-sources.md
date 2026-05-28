---
name: Trading terminal data sources
description: Data source decisions for the trading terminal — Binance is blocked, Yahoo Finance works for all symbols.
---

## Rule
All 8 trading symbols fetch OHLCV data from Yahoo Finance via the backend proxy. Binance is geo-blocked (HTTP 451) on Replit servers.

**Why:** Binance blocks Replit IP ranges with a 451 status. Discovered during build — both WebSocket and REST API fail.

**How to apply:** In `candleFetcher.ts`, keep `BINANCE_MAP = {}` empty. All symbols go through `YAHOO_MAP`:
- BTCUSD → `BTC-USD`
- ETHUSD → `ETH-USD`
- EURUSD → `EURUSD=X`
- GBPUSD → `GBPUSD=X`
- USDJPY → `USDJPY=X`
- USDCAD → `USDCAD=X`
- XAUUSD → `GC=F`
- XAGUSD → `SI=F`

Yahoo Finance 4h interval is aggregated from 1h candles (4-candle grouping).
Live prices poll `/api/prices` every 12s (backend fetches 1d candle from Yahoo to get price + change%).
