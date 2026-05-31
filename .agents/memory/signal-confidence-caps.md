---
name: Confidence caps + counter-trend
description: Hard confidence caps prevent showing 100% or 92%+ confidence; counter-trend logic prevents contradictions between signal and EMA trend.
---

# Signal Confidence Caps & Counter-Trend Logic

**Caps (in scoreSignal, patterns.ts):**
- BUY / SELL → max 75%
- HOLD → max 65%
- Counter-trend signal → max 60%
- STRONG BUY / SELL cap (in deep-analysis.ts) → max 82% (implicit from 4+/5 TFs requirement)

**Counter-trend rule:**
- If signal = BUY and emaTrend = "bearish" → counterTrend = true
- If signal = SELL and emaTrend = "bullish" → counterTrend = true
- counterTrend flag returned from scoreSignal along with emaTrend

**STRONG BUY criteria (in deep-analysis.ts):**
- bullRatio >= 0.75 AND
- 4+ out of 5 TFs = BUY AND
- primary EMA trend = "bullish" AND
- RSI between 40-65 (not overbought)

**Why:** Showing 92-100% confidence is dangerous for real traders and misleading. Counter-trend signals need explicit disclosure.

**How to apply:** scoreSignal now returns `{ signal, confidence, counterTrend, emaTrend }`. deep-analysis.ts adds `isCounterTrend`, `emaTrend`, `positionSize`, `slPct`, `riskColor`, `invalidation` to the `overall` response object.
