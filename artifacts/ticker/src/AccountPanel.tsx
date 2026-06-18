import { useState, useMemo } from "react";
import type { UserProfile } from "./AuthModal";
import type { Lang } from "./i18n";
import { getUserTier, syncSubscriptionFromApi, openCustomerPortal, type Tier } from "./lib/subscription";

interface Props {
  user: UserProfile | null;
  lang: Lang;
  tier: Tier;
  onClose: () => void;
  onChangeLang: (l: Lang) => void;
  onUpgrade: () => void;
  onSignOut: () => void;
}

type Tab = "payment" | "profile" | "affiliation";

const TIER_LABELS: Record<Tier, string> = {
  free: "FREE",
  pro: "PRO",
  premium: "PREMIUM",
};
const TIER_COLORS: Record<Tier, string> = {
  free: "#64748b",
  pro: "#00e676",
  premium: "#f59e0b",
};

const PLAN_PRICES: Record<Tier, string> = {
  free: "$0 / forever",
  pro: "$19 / month",
  premium: "$49 / month",
};

export default function AccountPanel({ user, lang, tier, onClose, onChangeLang, onUpgrade, onSignOut }: Props) {
  const [activeTab, setActiveTab] = useState<Tab>("payment");
  const [copied, setCopied] = useState(false);
  const [portalLoading, setPortalLoading] = useState(false);

  // Generate referral code from user email
  const referralCode = useMemo(() => {
    if (!user?.email) return "APAI-GUEST";
    const hash = Array.from(user.email).reduce((acc, c) => acc + c.charCodeAt(0), 0);
    return `APAI-${hash.toString(36).toUpperCase().slice(-6)}`;
  }, [user?.email]);

  const referralLink = `${window.location.origin}/?ref=${referralCode}`;

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(referralLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // fallback
    }
  };

  const handlePortal = async () => {
    if (!user?.email) return;
    setPortalLoading(true);
    try {
      await openCustomerPortal(user.email);
    } catch {
      setPortalLoading(false);
    }
  };

  return (
    <div className="acct-overlay" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="acct-panel">
        {/* Header */}
        <div className="acct-header">
          <div className="acct-header-info">
            {user?.picture && <img src={user.picture} alt={user.name} className="acct-avatar" />}
            <div>
              <div className="acct-username">{user?.name ?? "Guest"}</div>
              <div className="acct-email">{user?.email ?? "No account"}</div>
            </div>
          </div>
          <button className="acct-close" onClick={onClose}>✕</button>
        </div>

        {/* Tabs */}
        <div className="acct-tabs">
          <button className={`acct-tab ${activeTab === "payment" ? "acct-tab-active" : ""}`} onClick={() => setActiveTab("payment")}>
            💳 Payment
          </button>
          <button className={`acct-tab ${activeTab === "profile" ? "acct-tab-active" : ""}`} onClick={() => setActiveTab("profile")}>
            👤 Profile
          </button>
          <button className={`acct-tab ${activeTab === "affiliation" ? "acct-tab-active" : ""}`} onClick={() => setActiveTab("affiliation")}>
            🤝 Affiliate
          </button>
        </div>

        {/* ── Tab: Payment & Subscription ───────────────────────────────────── */}
        {activeTab === "payment" && (
          <div className="acct-body">
            <div className="acct-section-title">Current Plan</div>
            <div className="acct-plan-card" style={{ borderColor: TIER_COLORS[tier] + "55" }}>
              <div className="acct-plan-badge" style={{ background: TIER_COLORS[tier] + "22", color: TIER_COLORS[tier] }}>
                {TIER_LABELS[tier]}
              </div>
              <div className="acct-plan-price">{PLAN_PRICES[tier]}</div>
              {tier === "free" && (
                <div className="acct-plan-desc">Basic access · 3 symbols · 4H & 1D only</div>
              )}
              {tier === "pro" && (
                <div className="acct-plan-desc">All symbols · 1H/4H/1D · Full AI Analysis</div>
              )}
              {tier === "premium" && (
                <div className="acct-plan-desc">All symbols · All timeframes · 1M scalping</div>
              )}
            </div>

            {tier === "free" && (
              <button className="acct-upgrade-btn" onClick={() => { onClose(); onUpgrade(); }}>
                ⚡ Upgrade to PRO — $19/mo
              </button>
            )}
            {tier === "pro" && (
              <button className="acct-upgrade-btn acct-upgrade-premium" onClick={() => { onClose(); onUpgrade(); }}>
                ★ Upgrade to PREMIUM — $49/mo
              </button>
            )}
            {(tier === "pro" || tier === "premium") && user?.email && (
              <button
                className="acct-portal-btn"
                onClick={handlePortal}
                disabled={portalLoading}
              >
                {portalLoading ? "Opening..." : "⚙ Manage subscription / Cancel"}
              </button>
            )}

            <div className="acct-section-title" style={{ marginTop: 20 }}>Billing History</div>
            <div className="acct-billing-placeholder">
              <span>📋</span>
              <span>Billing history available after first payment</span>
            </div>
          </div>
        )}

        {/* ── Tab: Profile & Privacy ────────────────────────────────────────── */}
        {activeTab === "profile" && (
          <div className="acct-body">
            <div className="acct-section-title">Account Info</div>
            <div className="acct-field">
              <span className="acct-field-label">Name</span>
              <span className="acct-field-value">{user?.name ?? "—"}</span>
            </div>
            <div className="acct-field">
              <span className="acct-field-label">Email</span>
              <span className="acct-field-value">{user?.email ?? "—"}</span>
            </div>

            <div className="acct-section-title" style={{ marginTop: 20 }}>Language</div>
            <div className="acct-lang-row">
              {(["en", "fr", "ar"] as Lang[]).map(l => (
                <button
                  key={l}
                  className={`acct-lang-btn ${lang === l ? "acct-lang-active" : ""}`}
                  onClick={() => onChangeLang(l)}
                >
                  {l === "en" ? "🇺🇸 English" : l === "fr" ? "🇫🇷 Français" : "🇸🇦 العربية"}
                </button>
              ))}
            </div>

            <div className="acct-section-title" style={{ marginTop: 20 }}>Session</div>
            <button className="acct-signout-btn" onClick={() => { onSignOut(); onClose(); }}>
              Sign Out
            </button>

            <div className="acct-section-title" style={{ marginTop: 20, color: "#ef4444" }}>Danger Zone</div>
            <button className="acct-delete-btn" onClick={() => alert("Contact support to delete your account.")}>
              🗑 Delete Account
            </button>
          </div>
        )}

        {/* ── Tab: Affiliation Program ──────────────────────────────────────── */}
        {activeTab === "affiliation" && (
          <div className="acct-body">
            <div className="acct-affiliate-hero">
              <div className="acct-affiliate-icon">🤝</div>
              <div className="acct-affiliate-title">Referral Program</div>
              <div className="acct-affiliate-sub">Refer a user → they get 1 FREE week of PRO</div>
            </div>

            <div className="acct-section-title">Your Referral Link</div>
            <div className="acct-ref-row">
              <div className="acct-ref-link">{referralLink}</div>
              <button className="acct-copy-btn" onClick={handleCopyLink}>
                {copied ? "✓ Copied!" : "Copy"}
              </button>
            </div>

            <div className="acct-section-title" style={{ marginTop: 20 }}>Your Stats</div>
            <div className="acct-stats-grid">
              <div className="acct-stat">
                <div className="acct-stat-value">0</div>
                <div className="acct-stat-label">Referrals</div>
              </div>
              <div className="acct-stat">
                <div className="acct-stat-value">0</div>
                <div className="acct-stat-label">Rewards Earned</div>
              </div>
              <div className="acct-stat">
                <div className="acct-stat-value">—</div>
                <div className="acct-stat-label">Last Referral</div>
              </div>
            </div>

            <div className="acct-reward-rule">
              <div className="acct-reward-icon">⭐</div>
              <div>
                <div className="acct-reward-title">Reward Rule</div>
                <div className="acct-reward-desc">
                  For every user who signs up with your link, they get <strong>1 week of PRO free</strong>. You earn credit toward your own subscription.
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
