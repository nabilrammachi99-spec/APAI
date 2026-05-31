---
name: RSI Wilder warmup
description: Proper Wilder's RSI requires 2× period (28 candles) before emitting values — otherwise RSI reads 4-8 pts too high.
---

# RSI Wilder Smoothing Fix

**Rule:** Require `gains.length >= period * 2` before calculating any RSI value.

**Why:** Seeding Wilder's with just a 14-bar SMA produces an inflated first RSI value. The smoothing needs a full additional 14-bar warmup to converge toward the true value. Without this, a downtrending asset shows RSI 44-58 instead of <40.

**How to apply:**
1. Seed avgG/avgL with SMA of first `period` gains/losses.
2. Loop from `period` to `period*2`, applying Wilder's formula but NOT emitting to result.
3. Start writing to `result[period*2]` and continue normally.
4. Return NaN (null after `nn()`) for any asset with < 28 data points.
