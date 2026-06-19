import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from "react";
import type { UserProfile } from "../AuthModal";

interface ServerUser {
  id: string;
  fullName: string | null;
  email: string | null;
  avatarUrl: string | null;
  country: string | null;
  phone: string | null;
  provider: string | null;
  referralCode: string | null;
  referralCount: number | null;
  createdAt: string | null;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
}

interface SessionContextValue {
  user: UserProfile | null;
  loading: boolean;
  refreshSession: () => Promise<void>;
  signOut: () => Promise<void>;
}

const SessionContext = createContext<SessionContextValue>({
  user: null,
  loading: true,
  refreshSession: async () => {},
  signOut: async () => {},
});

export function useSession() {
  return useContext(SessionContext);
}

function avatarUrl(u: ServerUser): string {
  if (u.avatarUrl) return u.avatarUrl;
  const name = u.fullName || u.email || "U";
  return `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&background=1A1000&color=FFB300&size=96`;
}

function serverToProfile(u: ServerUser): UserProfile {
  return {
    name: u.fullName || u.email || u.id || "User",
    email: u.email || u.id,
    picture: avatarUrl(u),
    provider: (u.provider as "google" | "local" | "guest") || "local",
    fullName: u.fullName,
    avatarUrl: u.avatarUrl,
    country: u.country,
    phone: u.phone,
    referralCode: u.referralCode,
    referralCount: u.referralCount,
    createdAt: u.createdAt,
    stripeCustomerId: u.stripeCustomerId,
    stripeSubscriptionId: u.stripeSubscriptionId,
    isAuthenticated: true,
  };
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshSession = useCallback(async () => {
    try {
      const res = await fetch("/api/user/session", { credentials: "include" });
      if (res.ok) {
        const data = await res.json() as ServerUser;
        const profile = serverToProfile(data);
        setUser(profile);
        localStorage.setItem("tradeai_user", JSON.stringify(profile));
        localStorage.setItem("apai_entered", "1");
      } else {
        // 401 — no active server session; keep whatever is in localStorage
        setUser(null);
      }
    } catch {
      setUser(null);
    }
  }, []);

  const signOut = useCallback(async () => {
    try {
      await fetch("/api/user/logout", { method: "POST", credentials: "include" });
    } catch { /* ignore */ }
    setUser(null);
    localStorage.removeItem("tradeai_user");
    localStorage.removeItem("apai_entered");
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function init() {
      try {
        const res = await fetch("/api/user/session", { credentials: "include" });
        if (cancelled) return;
        if (res.ok) {
          const data = await res.json() as ServerUser;
          const profile = serverToProfile(data);
          setUser(profile);
          localStorage.setItem("tradeai_user", JSON.stringify(profile));
          localStorage.setItem("apai_entered", "1");
        } else {
          setUser(null);
        }
      } catch {
        if (!cancelled) setUser(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    init();
    return () => { cancelled = true; };
  }, []);

  return (
    <SessionContext.Provider value={{ user, loading, refreshSession, signOut }}>
      {children}
    </SessionContext.Provider>
  );
}
