import { useState } from "react";
import { Link } from "react-router-dom";
import PageLayout from "./PageLayout";
import { getUserTier, type Tier } from "../lib/subscription";

const PLANS = [
  {
    tier: "free" as Tier,
    name: "FREE",
    price: "$0",
    period: "forever",
    color: "#64748b",
    badge: null,
    priceId: null,
    desc: "Get started with essential trading tools.",
    features: [
      { text: "3 symbols (XAU, BTC, EUR)", ok: true },
      { text: "4H and 1D timeframes", ok: true },
      { text: "Basic AI Analysis", ok: true },
      { text: "5 AI Chat messages/day", ok: true },
      { text: "Real-time signals", ok: false },
      { text: "Signal Scanner", ok: false },
      { text: "Deep Analysis", ok: false },
    ],
  },
  {
    tier: "pro" as Tier,
    name: "PRO",
    price: "$19",
    period: "/month",
    color: "#FFB300",
    badge: "MOST POPULAR",
    priceId: "price_1TjTk3BSZUVUrN4biEOTwXfX",
    desc: "Full access for active traders.",
    features: [
      { text: "All 15+ symbols", ok: true },
      { text: "1H, 4H, 1D timeframes", ok: true },
      { text: "Real-time signals (no delay)", ok: true },
      { text: "Full AI Analysis", ok: true },
      { text: "Unlimited AI Chat", ok: true },
      { text: "Deep Analysis", ok: true },
      { text: "Signal Scanner (4H & 1D)", ok: true },
    ],
  },
  {
    tier: "premium" as Tier,
    name: "PREMIUM",
    price: "$49",
    period: "/month",
    color: "#FF8C00",
    badge: "BEST VALUE",
    priceId: "price_1TjTk3BSZUVUrN4b13PQAlfg",
    desc: "Maximum precision for scalpers & pros.",
    features: [
      { text: "Everything in PRO", ok: true },
      { text: "ALL timeframes (1M → 1W)", ok: true },
      { text: "Scalping Mode (1M/5M/15M)", ok: true },
      { text: "Signal Scanner — ALL timeframes", ok: true },
      { text: "Priority AI response", ok: true },
      { text: "Custom price alerts", ok: true },
      { text: "ATR noise filter (1M/5M)", ok: true },
    ],
  },
];

const FAQ = [
  { q: "Can I cancel anytime?", a: "Yes. Cancel anytime from the Account panel or the Stripe billing portal. You keep access until the end of your billing period." },
  { q: "What payment methods are accepted?", a: "All major credit/debit cards via Stripe. Apple Pay and Google Pay supported on compatible devices." },
  { q: "Is there a free trial?", a: "The FREE plan is available forever with no credit card required. You can upgrade to PRO or PREMIUM at any time." },
  { q: "What's the referral reward?", a: "Refer a new user and they get 1 free week of PRO. Go to Account → Affiliate to get your referral link." },
  { q: "What AI model powers the analysis?", a: "APAI uses the latest large language models combined with proprietary quantitative signal processing and real-time market data." },
];

export default function PricingPage() {
  const [openFaq, setOpenFaq] = useState<number | null>(null);
  const currentTier = getUserTier();

  const handleSelect = (plan: typeof PLANS[number]) => {
    if (plan.tier === "free" || !plan.priceId) {
      window.location.href = "/";
      return;
    }
    window.location.href = "/";
  };

  return (
    <PageLayout>
      {/* Hero */}
      <section className="pricing-page-hero">
        <div className="about-section-label">TRANSPARENT PRICING</div>
        <h1 className="about-hero-title">Simple plans,<br /><span className="about-hero-gold">pro-level tools</span></h1>
        <p className="about-hero-sub">Start free. Upgrade when you're ready. Cancel anytime.</p>
      </section>

      {/* Pricing Cards */}
      <section className="pricing-page-cards">
        {PLANS.map(plan => (
          <div
            key={plan.tier}
            className={`pricing-page-card${plan.tier === "pro" ? " pricing-page-card-featured" : ""}`}
            style={{ borderColor: plan.color + "44" }}
          >
            {plan.badge && (
              <div className="pricing-page-badge" style={{ background: plan.color + "22", color: plan.color }}>
                {plan.badge}
              </div>
            )}
            <div className="pricing-page-plan-name" style={{ color: plan.color }}>{plan.name}</div>
            <div className="pricing-page-plan-desc">{plan.desc}</div>
            <div className="pricing-page-price">
              <span className="pricing-page-amount">{plan.price}</span>
              <span className="pricing-page-period">{plan.period}</span>
            </div>
            <ul className="pricing-page-features">
              {plan.features.map(f => (
                <li key={f.text} className={`pricing-page-feature${f.ok ? "" : " pricing-page-feature-no"}`}>
                  <span>{f.ok ? "✓" : "✗"}</span> {f.text}
                </li>
              ))}
            </ul>
            <button
              className={`pricing-page-btn${plan.tier === "pro" ? " pricing-page-btn-gold" : ""}`}
              onClick={() => handleSelect(plan)}
              disabled={currentTier === plan.tier}
            >
              {currentTier === plan.tier ? "Current Plan" : plan.tier === "free" ? "Get Started Free" : `Upgrade to ${plan.name}`}
            </button>
          </div>
        ))}
      </section>

      {/* Feature comparison table */}
      <section className="about-section" style={{ maxWidth: 760, margin: "0 auto" }}>
        <div className="about-section-label">FEATURE COMPARISON</div>
        <h2 className="about-section-title">Everything included in each plan</h2>
        <div className="pricing-table-wrap">
          <table className="pricing-table">
            <thead>
              <tr>
                <th className="pricing-th">Feature</th>
                <th className="pricing-th" style={{ color: "#64748b" }}>FREE</th>
                <th className="pricing-th" style={{ color: "#FFB300" }}>PRO</th>
                <th className="pricing-th" style={{ color: "#FF8C00" }}>PREMIUM</th>
              </tr>
            </thead>
            <tbody>
              {[
                ["Live prices", "3 symbols", "All 15+", "All 15+"],
                ["Timeframes", "4H, 1D", "1H, 4H, 1D", "1M → 1W"],
                ["AI Analysis", "Basic", "Full", "Priority"],
                ["AI Chat", "5/day", "Unlimited", "Unlimited"],
                ["Signal Scanner", "✗", "4H & 1D", "All TFs"],
                ["Deep Analysis", "✗", "✓", "✓"],
                ["Scalping Mode", "✗", "✗", "✓"],
                ["Custom Alerts", "✗", "✗", "✓"],
              ].map(([feature, free, pro, premium]) => (
                <tr key={feature} className="pricing-tr">
                  <td className="pricing-td pricing-td-feature">{feature}</td>
                  <td className="pricing-td pricing-td-center">{free}</td>
                  <td className="pricing-td pricing-td-center" style={{ color: "#FFB300" }}>{pro}</td>
                  <td className="pricing-td pricing-td-center" style={{ color: "#FF8C00" }}>{premium}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* FAQ */}
      <section className="about-section" style={{ maxWidth: 680, margin: "0 auto 60px" }}>
        <div className="about-section-label">FAQ</div>
        <h2 className="about-section-title">Frequently asked questions</h2>
        <div className="faq-list">
          {FAQ.map((item, i) => (
            <div key={i} className="faq-item">
              <button className="faq-q" onClick={() => setOpenFaq(openFaq === i ? null : i)}>
                <span>{item.q}</span>
                <span className="faq-caret">{openFaq === i ? "▴" : "▾"}</span>
              </button>
              {openFaq === i && <div className="faq-a">{item.a}</div>}
            </div>
          ))}
        </div>
      </section>

      {/* CTA */}
      <section className="about-cta-section">
        <h2 className="about-cta-title">Ready to trade smarter?</h2>
        <p className="about-cta-sub">Open the terminal and start for free — no card required.</p>
        <Link to="/" className="about-cta-btn" style={{ marginTop: 24 }}>Open Terminal Free</Link>
      </section>
    </PageLayout>
  );
}
