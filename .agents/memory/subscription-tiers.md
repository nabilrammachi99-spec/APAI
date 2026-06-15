---
name: Subscription tiers
description: Free/Pro/Premium tier system using localStorage; DEV override; tier gates in both frontend and backend signals.
---

# Subscription Tier System

**Tier logic:** `artifacts/ticker/src/lib/subscription.ts`
- `getUserTier()` checks `apai_dev_tier` first (DEV override), then `apai_user_tier`, defaults to `"free"`
- `setUserTier(tier)` writes to `apai_user_tier`
- `canAccessSymbol(symbol, tier)` — free: only XAUUSD/BTCUSD/EURUSD
- `canAccessTimeframe(tf, tier)` — free: 4h/1d; pro: 1h/4h/1d; premium: all
- `getTierRequired(tf)` — 1m/5m/15m → premium; 30m/1h → pro; 4h/1d → free

**Backend tier_required:** `allsignals.ts` adds `tier_required` field to every signal row.

**ATR noise filter (1m/5m):** if candle body < 30% of ATR, cap confidence at 40% and mark `weak: true`.
**BB squeeze (15m/30m):** if BB width < 1% of price, force HOLD, cap confidence at 45%, mark `consolidating: true`.

**UI:**
- `PricingModal.tsx` — 3-card dark modal; clicking Subscribe writes tier to localStorage (no payment yet)
- `tier-banner` in App.tsx — shown when tier="free", dismissable per session
- `sp-lock-overlay` in SignalsPage.tsx — blurred overlay with UPGRADE button on locked signal cards
- `sp-tf-tabs` — timeframe filter tabs with lock icons on premium/pro tabs

**DEV testing:** Set `localStorage.setItem("apai_dev_tier", "premium")` in browser console to test all features.

**Why localStorage only:** Stripe integration is planned for later; for now this allows UX/tier testing without payment infrastructure.
