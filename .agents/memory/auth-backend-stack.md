---
name: Auth backend stack
description: Architecture decisions for APAI's Passport/session/Google OAuth auth system.
---

## Decisions

**Session cookie name:** `apai.sid` — must be used in both the session config (`name: "apai.sid"`) and `res.clearCookie("apai.sid")` on logout/account delete.

**OAuth routes at /auth, NOT /api:** Google OAuth lives at `/auth/google` and `/auth/google/callback`. The artifact.toml must expose both `/api` and `/auth` paths. Callback URL is built from `REPLIT_DOMAINS` env var (first domain) → `https://{domain}/auth/google/callback`.

**Soft-delete:** Users are never hard-deleted. `softDeleteUser()` sets `deletedAt = now()`. `getUserByEmail()` and `getUserByGoogleId()` return null for soft-deleted rows. Passport `deserializeUser` also rejects soft-deleted sessions.

**Account deletion:** `DELETE /api/user/account` requires body `{ confirm: "DELETE" }` as an explicit confirmation guard.

**SESSION_SECRET guard:** In production (`NODE_ENV=production`), missing `SESSION_SECRET` throws immediately at startup. In dev, falls back to a local-only default string.

**DB schema:** `users.id` is the PK (email string, legacy). Separate `email` column mirrors it (unique). `deletedAt` column for soft-delete. All new profile columns added: `googleId`, `fullName`, `passwordHash`, `phone`, `country`, `avatarUrl`, `provider`, `referralCode`, `referralCount`.

**connect-pg-simple:** `createTableIfMissing: false` — session table pre-created via raw SQL (see connect-pg-simple-esbuild.md).
