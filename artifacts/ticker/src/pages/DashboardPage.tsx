import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import PageLayout from "./PageLayout";
import { getUserTier, openCustomerPortal, type Tier } from "../lib/subscription";
import type { UserProfile } from "../AuthModal";

const TIER_LABELS: Record<Tier, string> = { free: "FREE", pro: "PRO", premium: "PREMIUM" };
const TIER_COLORS: Record<Tier, string> = { free: "#64748b", pro: "#FFB300", premium: "#FF8C00" };
const TIER_PRICES: Record<Tier, string> = { free: "$0 / forever", pro: "$19 / month", premium: "$49 / month" };

function getUser(): UserProfile | null {
  try {
    const raw = localStorage.getItem("tradeai_user");
    return raw ? JSON.parse(raw) as UserProfile : null;
  } catch { return null; }
}

export default function DashboardPage() {
  const user = getUser();
  const tier = getUserTier();
  const [copied, setCopied] = useState(false);
  const [portalLoading, setPortalLoading] = useState(false);

  const referralCode = useMemo(() => {
    if (!user?.email) return "APAI-GUEST";
    const hash = Array.from(user.email).reduce((acc, c) => acc + c.charCodeAt(0), 0);
    return `APAI-${hash.toString(36).toUpperCase().slice(-6)}`;
  }, [user?.email]);

  const referralLink = `${window.location.origin}/?ref=${referralCode}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(referralLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* fallback */ }
  };

  const handlePortal = async () => {
    if (!user?.email) return;
    setPortalLoading(true);
    try { await openCustomerPortal(user.email); }
    catch { setPortalLoading(false); }
  };

  if (!user) {
    return (
      <PageLayout>
        <div className="dashboard-gate">
          <div className="dashboard-gate-icon">🔒</div>
          <h2 className="dashboard-gate-title">Sign in to view your dashboard</h2>
          <p className="dashboard-gate-sub">Access your account overview, subscription, and referral program.</p>
          <Link to="/" className="about-cta-btn">Go to Terminal & Sign In</Link>
        </div>
      </PageLayout>
    );
  }

  return (
    <PageLayout>
      {/* Header */}
      <section className="dashboard-hero">
        <div className="dashboard-user-row">
          {user.picture && <img src={user.picture} alt={user.name} className="dashboard-avatar" />}
          <div>
            <div className="dashboard-username">{user.name}</div>
            <div className="dashboard-email">{user.email}</div>
          </div>
        </div>
      </section>

      <div className="dashboard-grid">
        {/* Plan card */}
        <div className="dashboard-card" style={{ borderColor: TIER_COLORS[tier] + "44" }}>
          <div className="dashboard-card-title">Current Plan</div>
          <div className="dashboard-plan-badge" style={{ background: TIER_COLORS[tier] + "22", color: TIER_COLORS[tier] }}>
            {TIER_LABELS[tier]}
          </div>
          <div className="dashboard-plan-price">{TIER_PRICES[tier]}</div>

          {tier === "free" && (
            <Link to="/pricing" className="dashboard-upgrade-btn">⚡ Upgrade to PRO — $19/mo</Link>
          )}
          {tier === "pro" && (
            <Link to="/pricing" className="dashboard-upgrade-btn dashboard-upgrade-premium">★ Upgrade to PREMIUM</Link>
          )}
          {tier !== "free" && (
            <button className="dashboard-portal-btn" onClick={handlePortal} disabled={portalLoading}>
              {portalLoading ? "Opening..." : "⚙ Manage Billing"}
            </button>
          )}
        </div>

        {/* Usage stats */}
        <div className="dashboard-card">
          <div className="dashboard-card-title">Usage This Month</div>
          <div className="dashboard-stats-grid">
            <div className="dashboard-stat">
              <div className="dashboard-stat-value">—</div>
              <div className="dashboard-stat-label">AI Analyses</div>
            </div>
            <div className="dashboard-stat">
              <div className="dashboard-stat-value">—</div>
              <div className="dashboard-stat-label">Chat Messages</div>
            </div>
            <div className="dashboard-stat">
              <div className="dashboard-stat-value">—</div>
              <div className="dashboard-stat-label">Signals Viewed</div>
            </div>
            <div className="dashboard-stat">
              <div className="dashboard-stat-value">—</div>
              <div className="dashboard-stat-label">Deep Analyses</div>
            </div>
          </div>
        </div>

        {/* Profile */}
        <div className="dashboard-card">
          <div className="dashboard-card-title">Profile</div>
          <div className="dashboard-field">
            <span className="dashboard-field-label">Name</span>
            <span className="dashboard-field-value">{user.name}</span>
          </div>
          <div className="dashboard-field">
            <span className="dashboard-field-label">Email</span>
            <span className="dashboard-field-value">{user.email}</span>
          </div>
          <div className="dashboard-field">
            <span className="dashboard-field-label">Provider</span>
            <span className="dashboard-field-value">{user.provider ?? "Google"}</span>
          </div>
          <button className="dashboard-portal-btn" style={{ marginTop: 16 }}
            onClick={() => { localStorage.removeItem("tradeai_user"); window.location.href = "/"; }}>
            Sign Out
          </button>
        </div>

        {/* Referral */}
        <div className="dashboard-card">
          <div className="dashboard-card-title">🤝 Referral Program</div>
          <p className="dashboard-ref-desc">Share your link — referred users get 1 free week of PRO.</p>
          <div className="dashboard-ref-row">
            <div className="dashboard-ref-link">{referralLink}</div>
            <button className="dashboard-copy-btn" onClick={handleCopy}>
              {copied ? "✓" : "Copy"}
            </button>
          </div>
          <div className="dashboard-stats-grid" style={{ marginTop: 16 }}>
            <div className="dashboard-stat">
              <div className="dashboard-stat-value">0</div>
              <div className="dashboard-stat-label">Referrals</div>
            </div>
            <div className="dashboard-stat">
              <div className="dashboard-stat-value">0</div>
              <div className="dashboard-stat-label">Rewards</div>
            </div>
          </div>
        </div>
      </div>

      {/* Quick actions */}
      <section className="dashboard-actions">
        <Link to="/" className="dashboard-action-btn">📈 Open Terminal</Link>
        <Link to="/pricing" className="dashboard-action-btn">💳 View Plans</Link>
        <Link to="/about" className="dashboard-action-btn">ℹ About APAI</Link>
      </section>
    </PageLayout>
  );
}
