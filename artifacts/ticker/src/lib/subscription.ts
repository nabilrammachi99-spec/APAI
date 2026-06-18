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

/**
 * Fetches real subscription status from the API and updates localStorage.
 * Returns the resolved tier.
 */
export async function syncSubscriptionFromApi(email: string): Promise<Tier> {
  try {
    const res = await fetch(`/api/stripe/subscription?email=${encodeURIComponent(email)}`);
    if (!res.ok) return getUserTier();
    const data = await res.json() as { tier?: string; status?: string };
    const tier = (data.tier as Tier | undefined) ?? "free";
    setUserTier(tier);
    return tier;
  } catch {
    return getUserTier();
  }
}

/**
 * Starts a Stripe Checkout session for the given email + priceId.
 * Opens Stripe's hosted checkout page in a new tab (works inside iframes too).
 */
export async function startCheckout(email: string, priceId: string): Promise<void> {
  // Open a blank window synchronously (before await) so popup-blockers don't fire
  const win = window.open('', '_blank');
  try {
    const res = await fetch('/api/stripe/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, priceId }),
    });
    if (!res.ok) {
      win?.close();
      const err = await res.json().catch(() => ({})) as { error?: string };
      throw new Error(err.error ?? 'Checkout failed');
    }
    const data = await res.json() as { url?: string };
    if (data.url && win) {
      win.location.href = data.url;
    } else {
      win?.close();
    }
  } catch (err) {
    win?.close();
    throw err;
  }
}

/**
 * Opens Stripe Customer Portal for the given email.
 */
export async function openCustomerPortal(email: string): Promise<void> {
  const win = window.open('', '_blank');
  try {
    const res = await fetch('/api/stripe/portal', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    if (!res.ok) {
      win?.close();
      const err = await res.json().catch(() => ({})) as { error?: string };
      throw new Error(err.error ?? 'Portal unavailable');
    }
    const data = await res.json() as { url?: string };
    if (data.url && win) {
      win.location.href = data.url;
    } else {
      win?.close();
    }
  } catch (err) {
    win?.close();
    throw err;
  }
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
