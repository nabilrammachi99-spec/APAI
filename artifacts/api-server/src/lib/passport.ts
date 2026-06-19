import passport from "passport";
import { Strategy as GoogleStrategy } from "passport-google-oauth20";
import { storage } from "../storage.js";
import { logger } from "./logger.js";
import type { User } from "@workspace/db";

passport.serializeUser((user, done) => {
  done(null, (user as User).id);
});

passport.deserializeUser(async (id: string, done) => {
  try {
    const user = await storage.getUserByEmail(id);
    if (!user || user.deletedAt) return done(null, false);
    done(null, user);
  } catch (err) {
    done(err);
  }
});

const callbackURL =
  "https://95f17e76-08c8-4d7e-a7cc-7486d6b50a74-00-2251kb8sttxjj.spock.replit.dev/auth/google/callback";

if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
  logger.warn("GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET not set");
} else {
  passport.use(
    new GoogleStrategy(
      {
        clientID: process.env.GOOGLE_CLIENT_ID,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET,
        callbackURL,
        scope: ["profile", "email"],
      },
      async (_at, _rt, profile, done) => {
        try {
          const email = profile.emails?.[0]?.value;
          if (!email) return done(new Error("No email"));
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
      },
    ),
  );
}

export default passport;
