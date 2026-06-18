import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import passport from "../lib/passport.js";
import { storage } from "../storage.js";

const router = Router();

// ── Google OAuth ──────────────────────────────────────────────────────────────

// GET /api/auth/google — redirect to Google consent screen
router.get(
  "/auth/google",
  passport.authenticate("google", { scope: ["profile", "email"] })
);

// GET /api/auth/google/callback — Google returns here
router.get(
  "/auth/google/callback",
  passport.authenticate("google", { failureRedirect: "/?auth=error" }),
  (_req, res) => {
    // Successful authentication — redirect to frontend root
    res.redirect("/");
  }
);

// ── Local Registration ────────────────────────────────────────────────────────

const RegisterSchema = z.object({
  fullName: z.string().min(2),
  email:    z.string().email(),
  password: z.string().min(8),
  country:  z.string().optional(),
  phone:    z.string().optional(),
});

// POST /api/auth/register
router.post("/auth/register", async (req, res) => {
  const parsed = RegisterSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Validation failed", details: parsed.error.issues });
    return;
  }

  const { fullName, email, password, country, phone } = parsed.data;

  try {
    const passwordHash = await bcrypt.hash(password, 12);
    const user = await storage.createLocalUser({ email, fullName, passwordHash, country, phone });

    // Auto-login via passport session
    await new Promise<void>((resolve, reject) => {
      req.login(user, (err) => (err ? reject(err) : resolve()));
    });

    req.log.info({ email }, "user registered (local)");
    res.json({
      ok: true,
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.id,
        avatarUrl: user.avatarUrl,
        country: user.country,
        phone: user.phone,
        provider: user.provider,
        referralCode: user.referralCode,
        referralCount: user.referralCount,
        createdAt: user.createdAt,
      },
    });
  } catch (err: unknown) {
    if (err instanceof Error && err.message === "EMAIL_TAKEN") {
      res.status(409).json({ error: "Email already registered" });
      return;
    }
    req.log.error({ err }, "registration error");
    res.status(500).json({ error: "Registration failed" });
  }
});

// ── Legacy admin view ─────────────────────────────────────────────────────────

// GET /api/auth/registrations — admin view
router.get("/auth/registrations", (_req, res) => {
  res.json({ message: "Migrated to database — query the users table directly." });
});

export default router;
