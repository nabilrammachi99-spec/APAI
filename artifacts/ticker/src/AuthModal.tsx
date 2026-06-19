import { useState } from "react";
import type { Lang } from "./i18n";
import { useSession } from "./context/SessionContext";

export interface UserProfile {
  name: string;
  email: string;
  picture: string;
  provider: "google" | "local" | "guest";
  // Extended server fields (optional — present when authenticated via server)
  fullName?: string | null;
  avatarUrl?: string | null;
  country?: string | null;
  phone?: string | null;
  referralCode?: string | null;
  referralCount?: number | null;
  createdAt?: string | null;
  stripeCustomerId?: string | null;
  stripeSubscriptionId?: string | null;
  isAuthenticated?: boolean;
}

const STORAGE_KEY = "tradeai_user";

export function getStoredUser(): UserProfile | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) as UserProfile : null;
  } catch { return null; }
}

export function clearUser() {
  localStorage.removeItem(STORAGE_KEY);
}

// Full country list sorted A-Z with Morocco first as default
const COUNTRIES = [
  "Morocco", "Afghanistan", "Albania", "Algeria", "Andorra", "Angola",
  "Argentina", "Armenia", "Australia", "Austria", "Azerbaijan", "Bahrain",
  "Bangladesh", "Belarus", "Belgium", "Bolivia", "Bosnia and Herzegovina",
  "Brazil", "Bulgaria", "Canada", "Chile", "China", "Colombia",
  "Croatia", "Cyprus", "Czech Republic", "Denmark", "Ecuador", "Egypt",
  "Estonia", "Ethiopia", "Finland", "France", "Georgia", "Germany",
  "Ghana", "Greece", "Hungary", "India", "Indonesia", "Iran", "Iraq",
  "Ireland", "Israel", "Italy", "Japan", "Jordan", "Kazakhstan",
  "Kenya", "Kuwait", "Latvia", "Lebanon", "Libya", "Lithuania",
  "Luxembourg", "Malaysia", "Malta", "Mexico", "Moldova", "Mongolia",
  "Montenegro", "Netherlands", "New Zealand", "Nigeria", "North Macedonia",
  "Norway", "Oman", "Pakistan", "Palestine", "Peru", "Philippines",
  "Poland", "Portugal", "Qatar", "Romania", "Russia", "Saudi Arabia",
  "Senegal", "Serbia", "Singapore", "Slovakia", "Slovenia", "Somalia",
  "South Africa", "South Korea", "Spain", "Sri Lanka", "Sudan",
  "Sweden", "Switzerland", "Syria", "Taiwan", "Tanzania", "Thailand",
  "Tunisia", "Turkey", "Ukraine", "United Arab Emirates", "United Kingdom",
  "United States", "Uruguay", "Uzbekistan", "Venezuela", "Vietnam",
  "Yemen", "Zimbabwe",
];

interface Props {
  lang: Lang;
  onClose: () => void;
  onSignIn: (user: UserProfile) => void;
}

function passwordStrength(pw: string): { score: number; label: string; color: string } {
  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= 12) score++;
  if (/[A-Z]/.test(pw)) score++;
  if (/[0-9]/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  if (score <= 1) return { score, label: "Weak", color: "#ef4444" };
  if (score <= 3) return { score, label: "Fair", color: "#f59e0b" };
  return { score, label: "Strong", color: "#22c55e" };
}

export default function AuthModal({ lang, onClose, onSignIn }: Props) {
  const { refreshSession } = useSession();
  const [tab, setTab] = useState<"signin" | "register">("signin");

  // Register form fields
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [country, setCountry] = useState("Morocco");
  const [phone, setPhone] = useState("");
  const [terms, setTerms] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const isRtl = lang === "ar";
  const pwStrength = passwordStrength(password);

  const handleGoogleRedirect = () => {
    window.location.href = "/auth/google";
  };

  const handleRegister = async () => {
    setError("");
    if (!fullName.trim()) { setError("Full name is required."); return; }
    if (!email.trim()) { setError("Email is required."); return; }
    if (password.length < 8) { setError("Password must be at least 8 characters."); return; }
    if (password !== confirmPassword) { setError("Passwords do not match."); return; }
    if (!terms) { setError("You must accept the Terms of Service."); return; }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          fullName: fullName.trim(),
          email: email.trim().toLowerCase(),
          password,
          country,
          phone: phone.trim() || undefined,
        }),
      });
      const data = await res.json() as { ok?: boolean; error?: string; user?: { fullName: string; email: string; avatarUrl: string | null } };
      if (!res.ok) {
        setError(data.error ?? "Registration failed. Please try again.");
        return;
      }
      // Server set cookie — refresh session to get full user
      await refreshSession();
      const stored = (() => {
        try { return JSON.parse(localStorage.getItem("tradeai_user") ?? "null"); } catch { return null; }
      })();
      onSignIn(stored ?? {
        name: fullName.trim(),
        email: email.trim().toLowerCase(),
        picture: "",
        provider: "local" as const,
      });
      onClose();
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleGuest = () => {
    if (!fullName.trim()) { setError("Enter your name to continue as guest."); return; }
    const profile: UserProfile = {
      name: fullName.trim(),
      email: email.trim() || `guest@trader.local`,
      picture: `https://ui-avatars.com/api/?name=${encodeURIComponent(fullName)}&background=0d1f30&color=38bdf8&size=96`,
      provider: "guest",
    };
    localStorage.setItem("tradeai_user", JSON.stringify(profile));
    localStorage.setItem("apai_entered", "1");
    onSignIn(profile);
    onClose();
  };

  return (
    <div className="auth-overlay" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`auth-modal auth-modal-v2 ${isRtl ? "rtl" : ""}`}>
        {/* Logo */}
        <div className="auth-logo">
          <span className="auth-logo-icon">⬡</span>
          <div className="auth-logo-text">AP<span style={{ color: "#38bdf8" }}>AI</span></div>
        </div>
        <div className="auth-logo-sub">Application Analysis Pro AI</div>

        {/* Tab switcher */}
        <div className="auth-tabs">
          <button className={`auth-tab ${tab === "signin" ? "auth-tab-active" : ""}`} onClick={() => { setTab("signin"); setError(""); }}>
            Sign In
          </button>
          <button className={`auth-tab ${tab === "register" ? "auth-tab-active" : ""}`} onClick={() => { setTab("register"); setError(""); }}>
            Create Account
          </button>
        </div>

        {/* Google button — always available */}
        <button className="auth-google-btn" onClick={handleGoogleRedirect}>
          <svg width="18" height="18" viewBox="0 0 48 48">
            <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
            <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
            <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
            <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.18 1.48-4.97 2.35-8.16 2.35-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
          </svg>
          Continue with Google
        </button>

        {error && <div className="auth-error">{error}</div>}

        {tab === "signin" ? (
          /* ── Sign In tab: Google is the primary flow ── */
          <div className="auth-divider-wrap">
            <div className="auth-divider"><span>or continue as guest</span></div>
            <div className="auth-form">
              <input
                className="auth-input"
                placeholder="Your name"
                value={fullName}
                onChange={e => setFullName(e.target.value)}
                dir={isRtl ? "rtl" : "ltr"}
              />
              <button
                className="auth-guest-btn"
                onClick={handleGuest}
                disabled={!fullName.trim()}
              >
                Continue as Guest
              </button>
            </div>
            <div className="auth-footer">
              No account?{" "}
              <button className="auth-link" onClick={() => { setTab("register"); setError(""); }}>
                Create Account
              </button>
            </div>
          </div>
        ) : (
          /* ── Register tab: full form ── */
          <>
            <div className="auth-divider"><span>or register with email</span></div>
            <div className="auth-form auth-form-register">
              <input
                className="auth-input"
                placeholder="Full Name *"
                value={fullName}
                onChange={e => setFullName(e.target.value)}
                dir={isRtl ? "rtl" : "ltr"}
              />
              <input
                className="auth-input"
                type="email"
                placeholder="Email address *"
                value={email}
                onChange={e => setEmail(e.target.value)}
                dir={isRtl ? "rtl" : "ltr"}
              />

              <div className="auth-pw-wrap">
                <input
                  className="auth-input"
                  type="password"
                  placeholder="Password (min 8 chars) *"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  style={{ marginBottom: 0 }}
                />
                {password.length > 0 && (
                  <div className="auth-pw-strength">
                    <div className="auth-pw-bar">
                      {[1, 2, 3, 4, 5].map(i => (
                        <div
                          key={i}
                          className="auth-pw-segment"
                          style={{ background: i <= pwStrength.score ? pwStrength.color : "#1A1A2A" }}
                        />
                      ))}
                    </div>
                    <span style={{ fontSize: 9, color: pwStrength.color }}>{pwStrength.label}</span>
                  </div>
                )}
              </div>

              <input
                className="auth-input"
                type="password"
                placeholder="Confirm Password *"
                value={confirmPassword}
                onChange={e => setConfirmPassword(e.target.value)}
              />

              <select
                className="auth-input auth-select"
                value={country}
                onChange={e => setCountry(e.target.value)}
              >
                {COUNTRIES.map(c => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>

              <input
                className="auth-input"
                type="tel"
                placeholder="Phone (optional)"
                value={phone}
                onChange={e => setPhone(e.target.value)}
                dir={isRtl ? "rtl" : "ltr"}
              />

              <label className="auth-terms-row">
                <input
                  type="checkbox"
                  className="auth-checkbox"
                  checked={terms}
                  onChange={e => setTerms(e.target.checked)}
                />
                <span className="auth-terms-text">
                  I agree to the{" "}
                  <a href="/legal" target="_blank" rel="noreferrer" className="auth-link">
                    Terms of Service
                  </a>
                </span>
              </label>

              <button
                className="auth-submit-btn"
                onClick={handleRegister}
                disabled={loading || !terms}
              >
                {loading ? "Creating account…" : "Create Account"}
              </button>
            </div>
            <div className="auth-footer">
              Already have an account?{" "}
              <button className="auth-link" onClick={() => { setTab("signin"); setError(""); }}>
                Sign In
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
