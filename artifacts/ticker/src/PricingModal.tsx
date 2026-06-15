import { setUserTier, type Tier } from "./lib/subscription";

interface Props {
  currentTier: Tier;
  onClose: () => void;
  onTierChange: (tier: Tier) => void;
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

export default function PricingModal({ currentTier, onClose, onTierChange }: Props) {
  const handleSelect = (tier: Tier) => {
    setUserTier(tier);
    onTierChange(tier);
    onClose();
  };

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
            return (
              <div
                key={plan.tier}
                className={`pricing-card ${isActive ? "pricing-card-active" : ""}`}
                style={{ "--plan-color": plan.color, "--plan-border": plan.borderColor } as React.CSSProperties}
              >
                {plan.badge && (
                  <div className="pricing-badge" style={{ background: plan.color, color: plan.tier === "premium" ? "#000" : "#000" }}>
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
                  onClick={() => handleSelect(plan.tier)}
                  disabled={isActive}
                >
                  {isActive ? "Current Plan" : plan.tier === "free" ? "Downgrade" : "Subscribe"}
                </button>
              </div>
            );
          })}
        </div>

        <div className="pricing-note">
          Payment integration coming soon — test any plan for free now
        </div>
      </div>
    </div>
  );
}
