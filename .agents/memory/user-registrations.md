---
name: User registrations
description: Track who signs in via Google — stored in registrations.json on the server.
---

# User Registration Tracking

**Backend:** `artifacts/api-server/src/routes/auth.ts`
- POST `/api/auth/register` — upserts by email into `registrations.json` in the API server's cwd
- GET `/api/auth/registrations` — returns all registrations sorted newest-first (no auth — internal use only)

**Frontend:** `artifacts/ticker/src/LandingPage.tsx`
- After Google sign-in callback, POSTs `{name, email, picture, provider}` to `/api/auth/register`

**Why:** Admin (nabilrammachi8@gmail.com) wants to see who signs in with Google. No email service on free tier, so data is stored server-side and accessible via the registrations endpoint.

**How to apply:** Any new auth provider (e.g. future OAuth2) should also POST to `/api/auth/register` after successful sign-in. The admin can check https://[domain]/api/auth/registrations to see all users.

**To fully activate Google OAuth:** User must set `VITE_GOOGLE_CLIENT_ID` in Replit Secrets with a valid Google Cloud OAuth 2.0 client ID.
