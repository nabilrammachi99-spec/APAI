import { createRoot } from "react-dom/client";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { SessionProvider } from "./context/SessionContext";
import App from "./App";
import AboutPage from "./pages/AboutPage";
import PricingPage from "./pages/PricingPage";
import LegalPage from "./pages/LegalPage";
import DashboardPage from "./pages/DashboardPage";
import ProfilePage from "./pages/ProfilePage";
import "./index.css";

createRoot(document.getElementById("root")!).render(
  <BrowserRouter basename={import.meta.env.BASE_URL}>
    <SessionProvider>
      <Routes>
        <Route path="/about"    element={<AboutPage />} />
        <Route path="/pricing"  element={<PricingPage />} />
        <Route path="/legal"    element={<LegalPage />} />
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/profile"  element={<ProfilePage />} />
        <Route path="/*"        element={<App />} />
      </Routes>
    </SessionProvider>
  </BrowserRouter>
);
