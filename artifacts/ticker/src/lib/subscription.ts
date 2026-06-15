export type Tier = "free" | "pro" | "premium";

// Symbols accessible on the free plan
export const FREE_SYMBOLS = ["XAUUSD", "BTCUSD", "EURUSD"];

// Timeframes accessible per tier
const FREE_TFS  = ["4h", "1d"];
const PRO_TFS   = ["1h", "4h", "1d"];
// premium = all timeframes

export function getUserTier(): Tier {
  // DEV override — set localStorage apai_dev_tier to test without payment
  const dev = localStorage.getItem("apai_dev_tier") as Tier | null;
  if (dev === "pro" || dev === "premium") return dev;
  return (localStorage.getItem("apai_user_tier") as Tier | null) ?? "free";
}

export function setUserTier(tier: Tier) {
  localStorage.setItem("apai_user_tier", tier);
}

export function canAccessSymbol(symbol: string, tier: Tier): boolean {
  if (tier === "pro" || tier === "premium") return true;
  return FREE_SYMBOLS.includes(symbol);
}

export function canAccessTimeframe(tf: string, tier: Tier): boolean {
  if (tier === "premium") return true;
  if (tier === "pro") return PRO_TFS.includes(tf);
  return FREE_TFS.includes(tf);
}

export function getTierRequired(tf: string): Tier {
  if (["1m", "5m", "15m"].includes(tf)) return "premium";
  if (["30m", "1h"].includes(tf)) return "pro";
  return "free";
}

export function tierLabel(tier: Tier): string {
  return tier === "premium" ? "PREMIUM" : tier === "pro" ? "PRO" : "FREE";
}

export function isSignalDelayed(tier: Tier): boolean {
  return tier === "free";
}
