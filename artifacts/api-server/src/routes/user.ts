import { Router, type RequestHandler } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { storage } from "../storage.js";

const router = Router();

// ── Auth guard middleware ──────────────────────────────────────────────────────
const requireAuth: RequestHandler = (req, res, next) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Not authenticated" });
    return;
  }
  next();
};

/** Strip sensitive fields before sending to client */
function publicUser(user: Express.User) {
  return {
    id:            user.id,
    fullName:      user.fullName,
    email:         user.id,
    avatarUrl:     user.avatarUrl,
    country:       user.country,
    phone:         user.phone,
    provider:      user.provider,
    referralCode:  user.referralCode,
    referralCount: user.referralCount,
    createdAt:     user.createdAt,
    stripeCustomerId:     user.stripeCustomerId,
    stripeSubscriptionId: user.stripeSubscriptionId,
  };
}

// ── GET /api/user/session ─────────────────────────────────────────────────────
router.get("/user/session", requireAuth, (req, res) => {
  res.json(publicUser(req.user!));
});

// ── GET /api/user/profile ─────────────────────────────────────────────────────
router.get("/user/profile", requireAuth, async (req, res) => {
  const fresh = await storage.getUserByEmail(req.user!.id);
  if (!fresh) { res.status(404).json({ error: "User not found" }); return; }
  res.json(publicUser(fresh));
});

// ── PUT /api/user/profile ─────────────────────────────────────────────────────
const UpdateProfileSchema = z.object({
  fullName: z.string().min(1).optional(),
  phone:    z.string().optional(),
  country:  z.string().optional(),
});

router.put("/user/profile", requireAuth, async (req, res) => {
  const parsed = UpdateProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Validation failed", details: parsed.error.issues });
    return;
  }
  const updated = await storage.updateUserProfile(req.user!.id, parsed.data);
  res.json(publicUser(updated));
});

// ── POST /api/user/change-password ────────────────────────────────────────────
const ChangePasswordSchema = z.object({
  oldPassword: z.string(),
  newPassword: z.string().min(8),
});

router.post("/user/change-password", requireAuth, async (req, res) => {
  const parsed = ChangePasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Validation failed", details: parsed.error.issues });
    return;
  }

  const user = await storage.getUserByEmail(req.user!.id);
  if (!user) { res.status(404).json({ error: "User not found" }); return; }

  // Google-only users have no password
  if (!user.passwordHash) {
    res.status(400).json({ error: "No password set — sign in with Google" });
    return;
  }

  const match = await bcrypt.compare(parsed.data.oldPassword, user.passwordHash);
  if (!match) { res.status(400).json({ error: "Current password is incorrect" }); return; }

  const newHash = await bcrypt.hash(parsed.data.newPassword, 12);
  await storage.updatePassword(user.id, newHash);
  res.json({ ok: true });
});

// ── POST /api/user/logout ─────────────────────────────────────────────────────
router.post("/user/logout", requireAuth, (req, res) => {
  req.logout((err) => {
    if (err) { res.status(500).json({ error: "Logout failed" }); return; }
    req.session.destroy(() => {
      res.clearCookie("connect.sid");
      res.json({ ok: true });
    });
  });
});

// ── DELETE /api/user/account ──────────────────────────────────────────────────
router.delete("/user/account", requireAuth, async (req, res) => {
  const email = req.user!.id;
  req.logout((err) => {
    if (err) { res.status(500).json({ error: "Could not delete account" }); return; }
    req.session.destroy(async () => {
      try {
        await storage.deleteUser(email);
        res.json({ ok: true });
      } catch (e) {
        res.status(500).json({ error: "Delete failed" });
      }
    });
  });
});

export default router;
