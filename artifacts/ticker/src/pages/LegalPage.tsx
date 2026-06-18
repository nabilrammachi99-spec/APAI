import { useState } from "react";
import PageLayout from "./PageLayout";

type Tab = "terms" | "privacy" | "cookies";

export default function LegalPage() {
  const [tab, setTab] = useState<Tab>("terms");

  return (
    <PageLayout>
      <section className="legal-hero">
        <div className="about-section-label">LEGAL</div>
        <h1 className="about-hero-title" style={{ fontSize: 36 }}>Legal & Privacy</h1>
        <p className="about-hero-sub">Last updated: June 2026</p>
      </section>

      <div className="legal-wrap">
        <div className="legal-tabs">
          <button className={`legal-tab${tab === "terms" ? " legal-tab-active" : ""}`} onClick={() => setTab("terms")}>Terms of Service</button>
          <button className={`legal-tab${tab === "privacy" ? " legal-tab-active" : ""}`} onClick={() => setTab("privacy")}>Privacy Policy</button>
          <button className={`legal-tab${tab === "cookies" ? " legal-tab-active" : ""}`} onClick={() => setTab("cookies")}>Cookie Policy</button>
        </div>

        <div className="legal-body">
          {tab === "terms" && (
            <div className="legal-content">
              <h2>Terms of Service</h2>
              <p>Welcome to APAI (Application Analysis Pro AI). By accessing or using our platform, you agree to be bound by these Terms of Service.</p>
              <h3>1. Acceptance of Terms</h3>
              <p>By accessing APAI, you acknowledge that you have read, understood, and agree to be bound by these terms. If you do not agree, please do not use our service.</p>
              <h3>2. Description of Service</h3>
              <p>APAI provides AI-powered trading analysis tools, real-time market data, and signal generation. The service is provided for informational purposes only and does not constitute financial advice.</p>
              <h3>3. Financial Disclaimer</h3>
              <p className="legal-warning">⚠ IMPORTANT: APAI is a trading analysis tool, not a financial advisor. All signals, analysis, and AI-generated content are for informational purposes only. Trading financial instruments involves significant risk of loss. Past performance does not guarantee future results. Never trade with money you cannot afford to lose.</p>
              <h3>4. User Accounts</h3>
              <p>You are responsible for maintaining the confidentiality of your account credentials and for all activities that occur under your account. You must notify us immediately of any unauthorized use.</p>
              <h3>5. Subscription & Payments</h3>
              <p>Subscription fees are billed monthly via Stripe. You may cancel at any time. No refunds are provided for partial months. Free tier access remains available after cancellation.</p>
              <h3>6. Prohibited Use</h3>
              <p>You may not use APAI to engage in market manipulation, scrape data for commercial redistribution, or violate any applicable laws or regulations.</p>
              <h3>7. Limitation of Liability</h3>
              <p>APAI and its operators shall not be liable for any trading losses, indirect, incidental, special, or consequential damages arising from the use of our service.</p>
              <h3>8. Modifications</h3>
              <p>We reserve the right to modify these terms at any time. Continued use of the service after changes constitutes acceptance of the modified terms.</p>
              <h3>9. Governing Law</h3>
              <p>These terms are governed by applicable laws. Any disputes shall be resolved through binding arbitration.</p>
              <h3>10. Contact</h3>
              <p>For questions regarding these terms, please contact us through the platform.</p>
            </div>
          )}

          {tab === "privacy" && (
            <div className="legal-content">
              <h2>Privacy Policy</h2>
              <p>This Privacy Policy describes how APAI collects, uses, and protects your personal information.</p>
              <h3>1. Information We Collect</h3>
              <p>We collect information you provide directly (name, email via Google OAuth), usage data (features used, symbols viewed), and technical data (device type, browser, IP address).</p>
              <h3>2. How We Use Your Information</h3>
              <p>We use your data to provide and improve the service, process payments via Stripe, send service-related communications, and analyze usage patterns to enhance features.</p>
              <h3>3. Data Storage</h3>
              <p>User preferences and session data are stored locally in your browser (localStorage). Account data and subscription status are stored in our secure PostgreSQL database. Payment data is processed and stored by Stripe — we never store full card numbers.</p>
              <h3>4. Third-Party Services</h3>
              <p>We use: Google OAuth (authentication), Stripe (payments), Kraken/Yahoo Finance/Stooq (market data). Each has their own privacy policies.</p>
              <h3>5. Data Sharing</h3>
              <p>We do not sell your personal data. We share data only with service providers necessary to operate the platform, or when required by law.</p>
              <h3>6. Your Rights</h3>
              <p>You have the right to access, correct, or delete your personal data. To delete your account and associated data, use the Account panel or contact us directly.</p>
              <h3>7. Cookies</h3>
              <p>We use minimal cookies for session management. See our Cookie Policy for details.</p>
              <h3>8. Security</h3>
              <p>We implement industry-standard security measures including HTTPS encryption and secure database practices. No system is 100% secure — use strong passwords and protect your account.</p>
              <h3>9. Children's Privacy</h3>
              <p>APAI is not directed to users under 18 years of age. We do not knowingly collect data from minors.</p>
              <h3>10. Changes to This Policy</h3>
              <p>We may update this policy periodically. We will notify users of significant changes via the platform.</p>
            </div>
          )}

          {tab === "cookies" && (
            <div className="legal-content">
              <h2>Cookie Policy</h2>
              <p>This Cookie Policy explains how APAI uses cookies and similar tracking technologies.</p>
              <h3>What Are Cookies?</h3>
              <p>Cookies are small text files stored on your device when you visit a website. They help websites remember information about your visit.</p>
              <h3>Cookies We Use</h3>
              <table className="pricing-table" style={{ width: "100%", marginTop: 12 }}>
                <thead>
                  <tr>
                    <th className="pricing-th">Cookie</th>
                    <th className="pricing-th">Purpose</th>
                    <th className="pricing-th">Duration</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="pricing-tr">
                    <td className="pricing-td">tradeai_user</td>
                    <td className="pricing-td">Store user session (localStorage)</td>
                    <td className="pricing-td">Until sign out</td>
                  </tr>
                  <tr className="pricing-tr">
                    <td className="pricing-td">tradeai_tier</td>
                    <td className="pricing-td">Store subscription tier (localStorage)</td>
                    <td className="pricing-td">Until changed</td>
                  </tr>
                  <tr className="pricing-tr">
                    <td className="pricing-td">tradeai_lang</td>
                    <td className="pricing-td">Store language preference (localStorage)</td>
                    <td className="pricing-td">Persistent</td>
                  </tr>
                </tbody>
              </table>
              <h3 style={{ marginTop: 20 }}>Essential vs. Optional</h3>
              <p>All cookies used by APAI are essential for the service to function correctly. We do not use advertising cookies or third-party tracking cookies.</p>
              <h3>Managing Cookies</h3>
              <p>You can clear cookies and localStorage data through your browser settings. This will sign you out and reset your preferences.</p>
              <h3>Google OAuth</h3>
              <p>If you use Google Sign-In, Google may set cookies as part of their authentication flow, subject to Google's own Cookie Policy.</p>
            </div>
          )}
        </div>
      </div>
    </PageLayout>
  );
}
