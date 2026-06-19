import { useState, useEffect } from "react";
import { useNavigate, Link, Navigate } from "react-router-dom";
import PageLayout from "./PageLayout";
import { useSession } from "../context/SessionContext";
import { getUserTier, openCustomerPortal, type Tier } from "../lib/subscription";

type Section = "personal" | "security" | "privacy" | "subscription" | "referral";

const SECTIONS: { id: Section; label: string; icon: string }[] = [
  { id: "personal",     label: "Personal Info",          icon: "👤" },
  { id: "security",     label: "Security",               icon: "🔒" },
  { id: "privacy",      label: "Privacy & Notifications", icon: "🛡" },
  { id: "subscription", label: "Subscription & Billing", icon: "💳" },
  { id: "referral",     label: "Referral Program",       icon: "🤝" },
];

const TIER_COLORS: Record<Tier, string> = {
  free: "#64748b", pro: "#FFB300", premium: "#FF8C00",
};
const TIER_LABELS: Record<Tier, string> = {
  free: "FREE", pro: "PRO", premium: "PREMIUM",
};

const COUNTRIES = [
  "Morocco", "Afghanistan", "Albania", "Algeria", "Andorra", "Angola",
  "Argentina", "Armenia", "Australia", "Austria", "Azerbaijan", "Bahrain",
  "Bangladesh", "Belarus", "Belgium", "Bolivia", "Brazil", "Bulgaria",
  "Canada", "Chile", "China", "Colombia", "Croatia", "Cyprus",
  "Czech Republic", "Denmark", "Ecuador", "Egypt", "Estonia", "Finland",
  "France", "Georgia", "Germany", "Ghana", "Greece", "Hungary",
  "India", "Indonesia", "Iran", "Iraq", "Ireland", "Israel", "Italy",
  "Japan", "Jordan", "Kazakhstan", "Kenya", "Kuwait", "Lebanon",
  "Libya", "Malaysia", "Mexico", "Netherlands", "New Zealand", "Nigeria",
  "Norway", "Oman", "Pakistan", "Peru", "Philippines", "Poland",
  "Portugal", "Qatar", "Romania", "Russia", "Saudi Arabia", "Serbia",
  "Singapore", "South Africa", "South Korea", "Spain", "Sweden",
  "Switzerland", "Tunisia", "Turkey", "Ukraine", "United Arab Emirates",
  "United Kingdom", "United States", "Uzbekistan", "Vietnam", "Yemen",
];

function Toast({ message, onDone }: { message: string; onDone: () => void }) {
  useEffect(() => {
    const t = setTimeout(onDone, 2500);
    return () => clearTimeout(t);
  }, [onDone]);
  return <div className="profile-toast">{message}</div>;
}

function Initials({ name, size = 56 }: { name: string; size?: number }) {
  const parts = name.trim().split(/\s+/);
  const text = (parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "");
  return (
    <div
      className="profile-initials-avatar"
      style={{ width: size, height: size, fontSize: size * 0.36 }}
    >
      {text.toUpperCase() || "?"}
    </div>
  );
}

export default function ProfilePage() {
  const navigate = useNavigate();
  const { user, loading, refreshSession, signOut } = useSession();
  const [section, setSection] = useState<Section>("personal");

  // Toast state
  const [toast, setToast] = useState<string | null>(null);
  const showToast = (msg: string) => setToast(msg);

  // ── Personal info form ────────────────────────────────────────────────
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [country, setCountry] = useState("Morocco");
  const [personalSaving, setPersonalSaving] = useState(false);

  useEffect(() => {
    if (user) {
      setFullName(user.fullName ?? user.name ?? "");
      setPhone(user.phone ?? "");
      setCountry(user.country ?? "Morocco");
    }
  }, [user]);

  const savePersonal = async () => {
    setPersonalSaving(true);
    try {
      const res = await fetch("/api/user/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ fullName, phone, country }),
      });
      if (res.ok) {
        await refreshSession();
        showToast("Profile updated successfully");
      } else {
        showToast("Failed to save profile");
      }
    } catch {
      showToast("Network error — please try again");
    } finally {
      setPersonalSaving(false);
    }
  };

  // ── Change password ────────────────────────────────────────────────────
  const [oldPw, setOldPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [pwSaving, setPwSaving] = useState(false);
  const [pwError, setPwError] = useState("");

  const changePassword = async () => {
    setPwError("");
    if (newPw.length < 8) { setPwError("New password must be at least 8 characters."); return; }
    if (newPw !== confirmPw) { setPwError("Passwords do not match."); return; }
    setPwSaving(true);
    try {
      const res = await fetch("/api/user/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ oldPassword: oldPw, newPassword: newPw }),
      });
      if (res.ok) {
        setOldPw(""); setNewPw(""); setConfirmPw("");
        showToast("Password changed successfully");
      } else {
        const d = await res.json() as { error?: string };
        setPwError(d.error ?? "Failed to change password");
      }
    } catch {
      setPwError("Network error — please try again");
    } finally {
      setPwSaving(false);
    }
  };

  // ── Privacy toggles (localStorage) ───────────────────────────────────
  const [emailSignals, setEmailSignals] = useState(() => localStorage.getItem("pref_emailSignals") !== "false");
  const [emailNews, setEmailNews]   = useState(() => localStorage.getItem("pref_emailNews") !== "false");
  const [emailUpdates, setEmailUpdates] = useState(() => localStorage.getItem("pref_emailUpdates") !== "false");

  const toggle = (key: string, val: boolean, setter: (v: boolean) => void) => {
    setter(val);
    localStorage.setItem(key, String(val));
    showToast("Preference saved");
  };

  // ── Delete account ──────────────────────────────────────────────────
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteInput, setDeleteInput] = useState("");
  const [deleteLoading, setDeleteLoading] = useState(false);

  const deleteAccount = async () => {
    if (deleteInput !== "DELETE") return;
    setDeleteLoading(true);
    try {
      const res = await fetch("/api/user/account", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ confirm: "DELETE" }),
      });
      if (res.ok) {
        await signOut();
        navigate("/");
      } else {
        showToast("Delete failed — please try again");
      }
    } catch {
      showToast("Network error");
    } finally {
      setDeleteLoading(false);
      setShowDeleteModal(false);
    }
  };

  // ── Subscription — server is authoritative ────────────────────────────
  const localTier = getUserTier(); // fallback for non-subscription sections
  const [apiTier, setApiTier] = useState<Tier>(localTier);
  const [nextBillingDate, setNextBillingDate] = useState<string | null>(null);
  const [subLoaded, setSubLoaded] = useState(false);
  const [portalLoading, setPortalLoading] = useState(false);
  const [cancelLoading, setCancelLoading] = useState(false);

  useEffect(() => {
    if (section !== "subscription") return;
    const email = user?.email;
    if (!email) return;
    // Always fetch from API — not guarded by localStorage tier
    fetch(`/api/stripe/subscription?email=${encodeURIComponent(email)}`, { credentials: "include" })
      .then(r => r.json() as Promise<{ status?: string; tier?: string; currentPeriodEnd?: number }>)
      .then(d => {
        const fetchedTier = (d.tier as Tier | undefined) ?? "free";
        setApiTier(fetchedTier);
        if (d.currentPeriodEnd) {
          setNextBillingDate(
            new Date(d.currentPeriodEnd * 1000).toLocaleDateString("en-US", {
              year: "numeric", month: "long", day: "numeric",
            })
          );
        }
        setSubLoaded(true);
      })
      .catch(() => { setSubLoaded(true); });
  }, [section, user?.email]);

  const handlePortal = async () => {
    if (!user?.email) return;
    setPortalLoading(true);
    try { await openCustomerPortal(user.email); }
    catch { setPortalLoading(false); }
  };

  const handleCancelPlan = async () => {
    if (!user?.email) return;
    setCancelLoading(true);
    try { await openCustomerPortal(user.email); }
    catch { setCancelLoading(false); }
  };

  // ── Referral ──────────────────────────────────────────────────────────
  const [copied, setCopied] = useState(false);
  const referralCode = user?.referralCode ?? null;
  const referralLink = referralCode
    ? `${window.location.origin}/?ref=${referralCode}`
    : null;
  const copyLink = async () => {
    if (!referralLink) return;
    try {
      await navigator.clipboard.writeText(referralLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* ignore */ }
  };

  // ── Sign out ──────────────────────────────────────────────────────────
  const handleSignOut = async () => {
    await signOut();
    navigate("/");
  };

  // Redirect to terminal if session has resolved and no authenticated user
  if (!loading && (!user || !user.isAuthenticated)) {
    return <Navigate to="/" replace />;
  }

  if (loading || !user) {
    return (
      <PageLayout>
        <div className="profile-loading">Loading profile…</div>
      </PageLayout>
    );
  }

  return (
    <PageLayout>
      {toast && <Toast message={toast} onDone={() => setToast(null)} />}

      {/* Delete account modal */}
      {showDeleteModal && (
        <div className="profile-modal-overlay" onClick={() => setShowDeleteModal(false)}>
          <div className="profile-modal" onClick={e => e.stopPropagation()}>
            <h3 className="profile-modal-title">Delete Account</h3>
            <p className="profile-modal-body">
              This action is <strong>permanent</strong>. All your data will be soft-deleted
              and you will be signed out immediately. Type <strong>DELETE</strong> to confirm.
            </p>
            <input
              className="profile-input"
              placeholder="Type DELETE to confirm"
              value={deleteInput}
              onChange={e => setDeleteInput(e.target.value)}
            />
            <div style={{ display: "flex", gap: 10, marginTop: 12 }}>
              <button className="profile-btn-secondary" onClick={() => setShowDeleteModal(false)}>
                Cancel
              </button>
              <button
                className="profile-btn-danger"
                onClick={deleteAccount}
                disabled={deleteInput !== "DELETE" || deleteLoading}
              >
                {deleteLoading ? "Deleting…" : "Delete Account"}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="profile-root">
        {/* ── Profile header ── */}
        <div className="profile-hero">
          {user.avatarUrl
            ? <img src={user.avatarUrl} alt={user.name} className="profile-hero-avatar" />
            : <Initials name={user.name} size={64} />
          }
          <div>
            <div className="profile-hero-name">{user.name}</div>
            <div className="profile-hero-email">{user.email}</div>
            <div className="profile-hero-meta">
              <span
                className="profile-plan-badge"
                style={{ background: TIER_COLORS[localTier] + "22", color: TIER_COLORS[localTier] }}
              >
                {TIER_LABELS[localTier]}
              </span>
              {user.createdAt && (
                <span className="profile-hero-since">
                  Member since {new Date(user.createdAt).toLocaleDateString("en-US", { month: "long", year: "numeric" })}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="profile-layout">
          {/* ── Sidebar nav ── */}
          <nav className="profile-sidebar">
            {SECTIONS.map(s => (
              <button
                key={s.id}
                className={`profile-nav-item ${section === s.id ? "profile-nav-active" : ""}`}
                onClick={() => setSection(s.id)}
              >
                <span className="profile-nav-icon">{s.icon}</span>
                {s.label}
              </button>
            ))}
          </nav>

          {/* ── Section content ── */}
          <div className="profile-content">

            {/* ─── Personal Info ─────────────────────────────────────── */}
            {section === "personal" && (
              <div className="profile-section">
                <h2 className="profile-section-title">Personal Information</h2>
                <p className="profile-section-sub">Update your name, phone, and country.</p>

                <div className="profile-field-group">
                  <label className="profile-label">Full Name</label>
                  <input
                    className="profile-input"
                    value={fullName}
                    onChange={e => setFullName(e.target.value)}
                    placeholder="Your full name"
                  />
                </div>

                <div className="profile-field-group">
                  <label className="profile-label">Email Address</label>
                  <input
                    className="profile-input profile-input-readonly"
                    value={user.email}
                    readOnly
                    title="Email cannot be changed"
                  />
                  <span className="profile-hint">Email address cannot be changed.</span>
                </div>

                <div className="profile-field-group">
                  <label className="profile-label">Phone <span className="profile-optional">(optional)</span></label>
                  <input
                    className="profile-input"
                    type="tel"
                    value={phone}
                    onChange={e => setPhone(e.target.value)}
                    placeholder="+1 555 000 0000"
                  />
                </div>

                <div className="profile-field-group">
                  <label className="profile-label">Country</label>
                  <select
                    className="profile-input profile-select"
                    value={country}
                    onChange={e => setCountry(e.target.value)}
                  >
                    {COUNTRIES.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>

                <div className="profile-field-group">
                  <label className="profile-label">Sign-in Method</label>
                  <div className="profile-provider-badge">
                    {user.provider === "google" ? "🔵 Google" : user.provider === "local" ? "🔑 Email & Password" : "👤 Guest"}
                  </div>
                </div>

                <button
                  className="profile-btn-primary"
                  onClick={savePersonal}
                  disabled={personalSaving}
                >
                  {personalSaving ? "Saving…" : "Save Changes"}
                </button>
              </div>
            )}

            {/* ─── Security ──────────────────────────────────────────── */}
            {section === "security" && (
              <div className="profile-section">
                <h2 className="profile-section-title">Security</h2>
                <p className="profile-section-sub">Manage your password and connected accounts.</p>

                {user.provider === "local" ? (
                  <div className="profile-card">
                    <div className="profile-card-title">Change Password</div>
                    {pwError && <div className="profile-error">{pwError}</div>}
                    <div className="profile-field-group">
                      <label className="profile-label">Current Password</label>
                      <input
                        className="profile-input"
                        type="password"
                        value={oldPw}
                        onChange={e => setOldPw(e.target.value)}
                        placeholder="Current password"
                      />
                    </div>
                    <div className="profile-field-group">
                      <label className="profile-label">New Password</label>
                      <input
                        className="profile-input"
                        type="password"
                        value={newPw}
                        onChange={e => setNewPw(e.target.value)}
                        placeholder="Minimum 8 characters"
                      />
                    </div>
                    <div className="profile-field-group">
                      <label className="profile-label">Confirm New Password</label>
                      <input
                        className="profile-input"
                        type="password"
                        value={confirmPw}
                        onChange={e => setConfirmPw(e.target.value)}
                        placeholder="Repeat new password"
                      />
                    </div>
                    <button className="profile-btn-primary" onClick={changePassword} disabled={pwSaving}>
                      {pwSaving ? "Updating…" : "Update Password"}
                    </button>
                  </div>
                ) : (
                  <div className="profile-info-row">
                    <span>Password change is not available for Google-linked accounts.</span>
                  </div>
                )}

                <div className="profile-card" style={{ marginTop: 20 }}>
                  <div className="profile-card-title">Connected Accounts</div>
                  <div className="profile-connected-row">
                    {user.provider === "google" ? (
                      <div className="profile-connected-item profile-connected-active">
                        <span style={{ fontSize: 18 }}>G</span>
                        <div>
                          <div className="profile-connected-name">Google</div>
                          <div className="profile-connected-sub">Connected · {user.email}</div>
                        </div>
                        <span className="profile-connected-check">✓</span>
                      </div>
                    ) : (
                      <div className="profile-connected-item">
                        <span style={{ fontSize: 18 }}>G</span>
                        <div>
                          <div className="profile-connected-name">Google</div>
                          <div className="profile-connected-sub">Not connected</div>
                        </div>
                        <a href="/auth/google" className="profile-btn-outline" style={{ fontSize: 9, padding: "4px 10px" }}>
                          Connect
                        </a>
                      </div>
                    )}
                  </div>
                </div>

                <div className="profile-card" style={{ marginTop: 20 }}>
                  <div className="profile-card-title">Session</div>
                  <button className="profile-btn-secondary" onClick={handleSignOut}>
                    Sign Out
                  </button>
                </div>
              </div>
            )}

            {/* ─── Privacy & Notifications ──────────────────────────── */}
            {section === "privacy" && (
              <div className="profile-section">
                <h2 className="profile-section-title">Privacy & Notifications</h2>
                <p className="profile-section-sub">Manage your notification preferences and data.</p>

                <div className="profile-card">
                  <div className="profile-card-title">Email Notifications</div>
                  {[
                    { key: "pref_emailSignals", label: "Trading Signals", sub: "Receive high-confidence signal alerts", val: emailSignals, setter: setEmailSignals },
                    { key: "pref_emailNews",    label: "Market News",    sub: "Receive market news digests",       val: emailNews,    setter: setEmailNews },
                    { key: "pref_emailUpdates", label: "Product Updates", sub: "Receive APAI feature announcements", val: emailUpdates, setter: setEmailUpdates },
                  ].map(item => (
                    <div key={item.key} className="profile-toggle-row">
                      <div>
                        <div className="profile-toggle-label">{item.label}</div>
                        <div className="profile-toggle-sub">{item.sub}</div>
                      </div>
                      <button
                        className={`profile-toggle ${item.val ? "profile-toggle-on" : ""}`}
                        onClick={() => toggle(item.key, !item.val, item.setter)}
                      >
                        <span className="profile-toggle-knob" />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="profile-card" style={{ marginTop: 20 }}>
                  <div className="profile-card-title">Your Data</div>
                  <button
                    className="profile-btn-secondary"
                    onClick={() => showToast("Data export coming soon")}
                  >
                    Download My Data
                  </button>
                </div>

                <div className="profile-card profile-card-danger" style={{ marginTop: 20 }}>
                  <div className="profile-card-title" style={{ color: "#ef4444" }}>Danger Zone</div>
                  <p className="profile-danger-desc">
                    Permanently delete your account and all associated data. This action cannot be undone.
                  </p>
                  <button className="profile-btn-danger" onClick={() => setShowDeleteModal(true)}>
                    Delete Account
                  </button>
                </div>
              </div>
            )}

            {/* ─── Subscription & Billing ───────────────────────────── */}
            {section === "subscription" && (
              <div className="profile-section">
                <h2 className="profile-section-title">Subscription & Billing</h2>
                <p className="profile-section-sub">Manage your plan and payment details.</p>

                <div className="profile-card">
                  <div className="profile-card-title">
                    Current Plan
                    {!subLoaded && <span style={{ color: "#475569", fontWeight: 400, marginLeft: 8 }}>Loading…</span>}
                  </div>
                  <div className="profile-plan-row">
                    <span
                      className="profile-plan-badge"
                      style={{ background: TIER_COLORS[apiTier] + "22", color: TIER_COLORS[apiTier], fontSize: 14 }}
                    >
                      {TIER_LABELS[apiTier]}
                    </span>
                    <span className="profile-plan-price">
                      {apiTier === "free" ? "$0 / forever" : apiTier === "pro" ? "$19 / month" : "$49 / month"}
                    </span>
                  </div>

                  {/* Next billing date — from Stripe API */}
                  {apiTier !== "free" && nextBillingDate && (
                    <div className="profile-billing-row">
                      <span className="profile-billing-label">Next billing date</span>
                      <span className="profile-billing-date">{nextBillingDate}</span>
                    </div>
                  )}

                  {apiTier === "free" && subLoaded && (
                    <Link to="/pricing" className="profile-btn-upgrade">
                      ⚡ Upgrade to PRO — $19/mo
                    </Link>
                  )}
                  {apiTier === "pro" && subLoaded && (
                    <Link to="/pricing" className="profile-btn-upgrade profile-btn-upgrade-premium">
                      ★ Upgrade to PREMIUM — $49/mo
                    </Link>
                  )}
                  {apiTier !== "free" && subLoaded && (
                    <>
                      <button
                        className="profile-btn-secondary"
                        onClick={handlePortal}
                        disabled={portalLoading}
                        style={{ marginTop: 10, marginBottom: 8, display: "block", width: "100%" }}
                      >
                        {portalLoading ? "Opening portal…" : "⚙ Manage Billing & Invoices"}
                      </button>
                      <button
                        className="profile-btn-cancel"
                        onClick={handleCancelPlan}
                        disabled={cancelLoading}
                      >
                        {cancelLoading ? "Opening portal…" : "✕ Cancel Plan"}
                      </button>
                    </>
                  )}
                </div>

                <div className="profile-card" style={{ marginTop: 16 }}>
                  <div className="profile-card-title">Plan Features</div>
                  <div className="profile-feature-list">
                    <div className="profile-feature">
                      <span className="profile-feature-check" style={{ color: "#22c55e" }}>✓</span>
                      Real-time prices — 15 instruments
                    </div>
                    <div className="profile-feature">
                      <span className="profile-feature-check" style={{ color: apiTier !== "free" ? "#22c55e" : "#334155" }}>
                        {apiTier !== "free" ? "✓" : "🔒"}
                      </span>
                      All timeframes (1m–1W)
                    </div>
                    <div className="profile-feature">
                      <span className="profile-feature-check" style={{ color: apiTier !== "free" ? "#22c55e" : "#334155" }}>
                        {apiTier !== "free" ? "✓" : "🔒"}
                      </span>
                      Live signals (no delay)
                    </div>
                    <div className="profile-feature">
                      <span className="profile-feature-check" style={{ color: apiTier === "premium" ? "#22c55e" : "#334155" }}>
                        {apiTier === "premium" ? "✓" : "🔒"}
                      </span>
                      Deep AI multi-timeframe analysis
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ─── Referral Program ─────────────────────────────────── */}
            {section === "referral" && (
              <div className="profile-section">
                <h2 className="profile-section-title">Referral Program</h2>
                <p className="profile-section-sub">Invite friends and earn rewards.</p>

                <div className="profile-card">
                  <div className="profile-card-title">Your Referral Link</div>
                  {referralLink ? (
                    <>
                      <div className="profile-ref-row">
                        <div className="profile-ref-link">{referralLink}</div>
                        <button className="profile-copy-btn" onClick={copyLink}>
                          {copied ? "✓ Copied" : "Copy"}
                        </button>
                      </div>
                      <div className="profile-ref-code">
                        Code: <strong style={{ color: "#FFB300" }}>{referralCode}</strong>
                      </div>
                    </>
                  ) : (
                    <div className="profile-hint">Referral code not yet generated. Sign in with an account to get yours.</div>
                  )}
                </div>

                <div className="profile-stats-grid" style={{ marginTop: 16 }}>
                  <div className="profile-stat">
                    <div className="profile-stat-value">{user.referralCount ?? 0}</div>
                    <div className="profile-stat-label">Referrals</div>
                  </div>
                  <div className="profile-stat">
                    <div className="profile-stat-value">0</div>
                    <div className="profile-stat-label">Rewards Earned</div>
                  </div>
                  <div className="profile-stat">
                    <div className="profile-stat-value">$0</div>
                    <div className="profile-stat-label">Total Savings</div>
                  </div>
                </div>

                <div className="profile-card" style={{ marginTop: 16, borderColor: "#f59e0b22" }}>
                  <div className="profile-reward-icon">🎁</div>
                  <div className="profile-card-title" style={{ color: "#f59e0b" }}>How It Works</div>
                  <div className="profile-reward-desc">
                    Share your referral link. When a friend subscribes to PRO or PREMIUM using your link,
                    they get <strong style={{ color: "#f59e0b" }}>1 week free</strong>, and you earn
                    <strong style={{ color: "#f59e0b" }}> 1 month credit</strong> after their first payment.
                  </div>
                </div>
              </div>
            )}

          </div>
        </div>
      </div>
    </PageLayout>
  );
}
