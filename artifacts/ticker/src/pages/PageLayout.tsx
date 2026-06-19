import { Link, useLocation } from "react-router-dom";

const NAV_LINKS = [
  { href: "/", label: "Terminal" },
  { href: "/about", label: "About" },
  { href: "/pricing", label: "Pricing" },
  { href: "/dashboard", label: "Dashboard" },
  { href: "/profile", label: "Profile" },
  { href: "/legal", label: "Legal" },
];

export default function PageLayout({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();
  return (
    <div className="page-root">
      <nav className="page-nav">
        <Link to="/" className="page-nav-logo">
          <span className="page-nav-logo-text">APAI</span>
        </Link>
        <div className="page-nav-links">
          {NAV_LINKS.map(l => (
            <Link
              key={l.href}
              to={l.href}
              className={`page-nav-link${pathname === l.href ? " page-nav-link-active" : ""}`}
            >
              {l.label}
            </Link>
          ))}
        </div>
      </nav>
      <main className="page-main">{children}</main>
      <footer className="page-footer">
        <div className="page-footer-inner">
          <span className="page-footer-brand">APAI © 2026</span>
          <div className="page-footer-links">
            <Link to="/about" className="page-footer-link">About</Link>
            <Link to="/pricing" className="page-footer-link">Pricing</Link>
            <Link to="/legal" className="page-footer-link">Legal</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
