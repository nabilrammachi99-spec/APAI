import passport from "passport";
import { Strategy as GoogleStrategy } from "passport-google-oauth20";
import { storage } from "../storage.js";
import { logger } from "./logger.js";
import type { User } from "@workspace/db";

// ── Serialize / Deserialize ───────────────────────────────────────────────────
passport.serializeUser((user, done) => {
  done(null, (user as User).id);
});

passport.deserializeUser(async (id: string, done) => {
  try {
    const user = await storage.getUserByEmail(id);
    // Reject soft-deleted accounts
    if (!user || user.deletedAt) return done(null, false);
    done(null, user);
  } catch (err) {
    done(err);
  }
});

// ── Google OAuth Strategy ─────────────────────────────────────────────────────
// Callback is at /auth/google/callback (top-level, not under /api)
const rawDomains = process.env.REPLIT_DOMAINS ?? "";
const primaryDomain = rawDomains.split(",")[0]?.trim();
const callbackURL = primaryDomain
  ? `https://${primaryDomain}/auth/google/callback`
  : "http://localhost:8080/auth/google/callback";

if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
  logger.warn("GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET not set — Google OAuth disabled");
} else {
  passport.use(
    new GoogleStrategy(
      {
        clientID: process.env.GOOGLE_CLIENT_ID,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET,
        callbackURL,
        scope: ["profile", "email"],
      },
      async (_accessToken, _refreshToken, profile, done) => {
        try {
          const email = profile.emails?.[0]?.value;
          if (!email) return done(new Error("No email in Google profile"));

          const user = await storage.upsertGoogleUser({
            googleId: profile.id,
            email,
            fullName: profile.displayName ?? "",
            avatarUrl: profile.photos?.[0]?.value ?? null,
          });

          return done(null, user);
        } catch (err) {
          return done(err as Error);
        }
      }
    )
  );
}

export default passport;
