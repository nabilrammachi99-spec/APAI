import { useState } from "react";
import { setUserTier, startCheckout, openCustomerPortal, type Tier } from "./lib/subscription";

interface Props {
  currentTier: Tier;
  onClose: () => void;
  onTierChange: (tier: Tier) => void;
  email?: string | null;
}

const PLANS = [
  {
    tier: "free" as Tier,
    name: "FREE",
    price: "$0",
    period: "forever",
    color: "#64748b",
    borderColor: "#1e2d40",
    badge: null,
    priceId: null,
    features: [
      { text: "3 symbols (XAU/USD, BTC/USD, EUR/USD)", ok: true },
      { text: "Timeframes: 4H and 1D only", ok: true },
      { text: "Basic AI Analysis", ok: true },
      { text: "5 AI Chat messages/day", ok: true },
      { text: "Real-time signals", ok: false },
      { text: "Signal Scanner", ok: false },
      { text: "Deep Analysis", ok: false },
      { text: "All symbols", ok: false },
    ],
  },
  {
    tier: "pro" as Tier,
    name: "PRO",
    price: "$19",
    period: "/month",
    color: "#00e676",
    borderColor: "#00e67644",
    badge: "MOST POPULAR",
    priceId: "price_1TjTk3BSZUVUrN4biEOTwXfX",
    features: [
      { text: "All 15+ symbols", ok: true },
      { text: "Timeframes: 1H, 4H, 1D", ok: true },
      { text: "Real-time signals (no delay)", ok: true },
      { text: "Full AI Analysis", ok: true },
      { text: "Unlimited AI Chat", ok: true },
      { text: "Deep Analysis", ok: true },
      { text: "Signal Scanner (4H & 1D)", ok: true },
      { text: "Scalping mode (1M/5M)", ok: false },
    ],
  },
  {
    tier: "premium" as Tier,
    name: "PREMIUM",
    price: "$49",
    period: "/month",
    color: "#f59e0b",
    borderColor: "#f59e0b44",
    badge: "BEST VALUE",
    priceId: "price_1TjTk3BSZUVUrN4b13PQAlfg",
    features: [
      { text: "Everything in PRO", ok: true },
      { text: "ALL timeframes (1M → 1W)", ok: true },
      { text: "Scalping Mode (1M, 5M, 15M)", ok: true },
      { text: "Signal Scanner — ALL timeframes", ok: true },
      { text: "Priority AI response", ok: true },
      { text: "Custom price alerts", ok: true },
      { text: "ATR noise filter (1M/5M)", ok: true },
      { text: "BB squeeze detection (15M)", ok: true },
    ],
  },
] as const;

export default function PricingModal({ currentTier, onClose, onTierChange, email }: Props) {
  const [loading, setLoading] = useState<Tier | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSelect = async (plan: typeof PLANS[number]) => {
    setError(null);

    // Downgrade to free — no payment needed
    if (plan.tier === "free") {
      setUserTier("free");
      onTierChange("free");
      onClose();
      return;
    }

    // Paid plan — require login
    if (!email) {
      setError("Please log in with Google to subscribe.");
      return;
    }

    // Check if priceId is configured
    if (!plan.priceId || plan.priceId.startsWith("__")) {
      setError("Payment not yet configured. Run the seed-products script first.");
      return;
    }

    setLoading(plan.tier);
    try {
      await startCheckout(email, plan.priceId);
      // startCheckout redirects the browser — we won't reach here on success
    } catch (err: any) {
      setError(err.message ?? "Checkout failed. Please try again.");
      setLoading(null);
    }
  };

  const handleManageSubscription = async () => {
    if (!email) return;
    setError(null);
    try {
      await openCustomerPortal(email);
    } catch (err: any) {
      setError(err.message ?? "Could not open customer portal.");
    }
  };

  const isPaidSubscriber = currentTier === "pro" || currentTier === "premium";

  return (
    <div className="pricing-overlay" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="pricing-modal">
        {/* Header */}
        <div className="pricing-header">
          <div>
            <div className="pricing-title">CHOOSE YOUR PLAN</div>
            <div className="pricing-sub">Unlock the full power of APAI</div>
          </div>
          <button className="pricing-close" onClick={onClose}>✕</button>
        </div>

        {/* Cards */}
        <div className="pricing-cards">
          {PLANS.map(plan => {
            const isActive = currentTier === plan.tier;
            const isLoading = loading === plan.tier;
            return (
              <div
                key={plan.tier}
                className={`pricing-card ${isActive ? "pricing-card-active" : ""}`}
                style={{ "--plan-color": plan.color, "--plan-border": plan.borderColor } as React.CSSProperties}
              >
                {plan.badge && (
                  <div className="pricing-badge" style={{ background: plan.color, color: "#000" }}>
                    {plan.badge}
                  </div>
                )}
                <div className="pricing-plan-name" style={{ color: plan.color }}>{plan.name}</div>
                <div className="pricing-price-row">
                  <span className="pricing-price">{plan.price}</span>
                  <span className="pricing-period">{plan.period}</span>
                </div>
                <div className="pricing-features">
                  {plan.features.map((f, i) => (
                    <div key={i} className={`pricing-feature ${f.ok ? "pricing-feature-ok" : "pricing-feature-no"}`}>
                      <span className="pricing-feature-icon">{f.ok ? "✓" : "✗"}</span>
                      <span>{f.text}</span>
                    </div>
                  ))}
                </div>
                <button
                  className={`pricing-cta ${isActive ? "pricing-cta-active" : ""}`}
                  style={isActive ? { borderColor: plan.color, color: plan.color } : {}}
                  onClick={() => handleSelect(plan)}
                  disabled={isActive || isLoading !== false}
                >
                  {isLoading
                    ? "Redirecting..."
                    : isActive
                      ? "Current Plan"
                      : plan.tier === "free"
                        ? "Downgrade to Free"
                        : `Subscribe — ${plan.price}/mo`}
                </button>
              </div>
            );
          })}
        </div>

        {/* Error message */}
        {error && (
          <div className="pricing-error">
            ⚠ {error}
          </div>
        )}

        {/* Manage subscription link */}
        {isPaidSubscriber && email && (
          <div className="pricing-manage">
            <button className="pricing-manage-btn" onClick={handleManageSubscription}>
              ⚙ Manage subscription / Cancel
            </button>
          </div>
        )}

        <div className="pricing-note">
          Secured by Stripe · Cancel anytime · 14-day free trial
        </div>
      </div>
    </div>
  );
}
