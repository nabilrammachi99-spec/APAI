import { Link } from "react-router-dom";
import PageLayout from "./PageLayout";

const FEATURES = [
  { icon: "⚡", title: "Real-Time Market Data", desc: "Live prices for 15+ assets — crypto, forex, commodities, and equities — updated every second via multi-source feeds." },
  { icon: "🤖", title: "AI-Powered Analysis", desc: "Multi-timeframe signal analysis powered by large language models. STRONG BUY / SELL signals with confidence scoring." },
  { icon: "🧠", title: "Deep Analysis Engine", desc: "Comprehensive breakdown across 1H, 4H, and 1D timeframes with RSI, MACD, EMA confluence detection." },
  { icon: "💬", title: "AI Trading Chat", desc: "Ask anything about a chart. Get instant AI answers on patterns, entries, stop-losses, and risk management." },
  { icon: "📡", title: "Signal Scanner", desc: "Automated scanning across all watched instruments. Alerts when high-confidence setups emerge on any timeframe." },
  { icon: "🎯", title: "AI Chart Agent", desc: "Autonomous markup agent that draws support/resistance levels, trend lines, and key zones directly on the chart." },
];

const TEAM = [
  { name: "Trading Intelligence Team", role: "Quant Research & AI Models", avatar: "⬡" },
  { name: "Platform Engineering", role: "Real-time Systems & Infrastructure", avatar: "◈" },
  { name: "Product Design", role: "UX & Terminal Interface", avatar: "✦" },
];

export default function AboutPage() {
  return (
    <PageLayout>
      {/* Hero */}
      <section className="about-hero">
        <div className="about-hero-badge">APPLICATION ANALYSIS PRO AI</div>
        <h1 className="about-hero-title">
          AI-Powered Trading<br />
          <span className="about-hero-gold">Intelligence</span>
        </h1>
        <p className="about-hero-sub">
          Bloomberg-level analysis. AI precision. Available to every trader.
        </p>
        <div className="about-hero-cta">
          <Link to="/" className="about-cta-btn">Open Terminal</Link>
          <Link to="/pricing" className="about-cta-outline">See Pricing</Link>
        </div>

        <div className="about-stats-row">
          <div className="about-stat"><span className="about-stat-n">15+</span><span className="about-stat-l">Live Assets</span></div>
          <div className="about-stat"><span className="about-stat-n">5</span><span className="about-stat-l">Timeframes</span></div>
          <div className="about-stat"><span className="about-stat-n">AI</span><span className="about-stat-l">Signal Engine</span></div>
          <div className="about-stat"><span className="about-stat-n">24/7</span><span className="about-stat-l">Live Market Data</span></div>
        </div>
      </section>

      {/* Features */}
      <section className="about-section">
        <div className="about-section-label">CAPABILITIES</div>
        <h2 className="about-section-title">Everything you need to trade with precision</h2>
        <div className="about-features-grid">
          {FEATURES.map(f => (
            <div key={f.title} className="about-feature-card">
              <div className="about-feature-icon">{f.icon}</div>
              <div className="about-feature-title">{f.title}</div>
              <div className="about-feature-desc">{f.desc}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Mission */}
      <section className="about-mission">
        <div className="about-mission-inner">
          <div className="about-section-label">MISSION</div>
          <h2 className="about-section-title">Professional tools for every trader</h2>
          <p className="about-mission-text">
            Institutional-grade trading intelligence was once reserved for hedge funds and 
            professional trading desks. APAI changes that. We combine real-time market data,
            quantitative signal analysis, and large language models into a single terminal 
            accessible to any trader — from beginners to professionals.
          </p>
          <p className="about-mission-text" style={{ marginTop: 16 }}>
            Our AI doesn't just read indicators — it understands market context, multi-timeframe 
            confluence, and generates actionable insights in plain language.
          </p>
        </div>
      </section>

      {/* Team */}
      <section className="about-section">
        <div className="about-section-label">TEAM</div>
        <h2 className="about-section-title">Built by trading professionals</h2>
        <div className="about-team-grid">
          {TEAM.map(m => (
            <div key={m.name} className="about-team-card">
              <div className="about-team-avatar">{m.avatar}</div>
              <div className="about-team-name">{m.name}</div>
              <div className="about-team-role">{m.role}</div>
            </div>
          ))}
        </div>
      </section>

      {/* CTA */}
      <section className="about-cta-section">
        <h2 className="about-cta-title">Start trading with AI today</h2>
        <p className="about-cta-sub">Free plan available. No credit card required.</p>
        <Link to="/" className="about-cta-btn" style={{ marginTop: 24 }}>Open Terminal — Free</Link>
      </section>
    </PageLayout>
  );
}
