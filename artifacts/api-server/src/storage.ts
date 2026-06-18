import { db, users } from "@workspace/db";
import { eq, isNull, sql } from "drizzle-orm";

// ── Active-user filter (excludes soft-deleted accounts) ───────────────────────
const notDeleted = isNull(users.deletedAt);

export class Storage {
  // ── Lookups ────────────────────────────────────────────────────────────────
  async getUserByEmail(email: string) {
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.id, email));
    // Return null for soft-deleted users
    if (user?.deletedAt) return null;
    return user ?? null;
  }

  async getUserByGoogleId(googleId: string) {
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.googleId, googleId));
    if (user?.deletedAt) return null;
    return user ?? null;
  }

  // ── Legacy: get-or-create (used by Stripe flow) ────────────────────────────
  async getOrCreateUser(email: string) {
    let user = await this.getUserByEmail(email);
    if (!user) {
      const code = generateReferralCode();
      const [created] = await db
        .insert(users)
        .values({ id: email, email, referralCode: code })
        .returning();
      user = created;
    }
    return user;
  }

  // ── Google OAuth upsert ────────────────────────────────────────────────────
  async upsertGoogleUser(data: {
    googleId: string;
    email: string;
    fullName: string;
    avatarUrl: string | null;
  }) {
    // 1. Already exists by googleId
    let user = await this.getUserByGoogleId(data.googleId);
    if (user) {
      const [updated] = await db
        .update(users)
        .set({ fullName: data.fullName, avatarUrl: data.avatarUrl, provider: "google" })
        .where(eq(users.googleId, data.googleId))
        .returning();
      return updated;
    }

    // 2. Exists by email — link Google account
    user = await this.getUserByEmail(data.email);
    if (user) {
      const [updated] = await db
        .update(users)
        .set({
          googleId: data.googleId,
          fullName: data.fullName ?? user.fullName,
          avatarUrl: data.avatarUrl ?? user.avatarUrl,
          provider: "google",
          email: data.email,
        })
        .where(eq(users.id, data.email))
        .returning();
      return updated;
    }

    // 3. Brand-new user
    const code = generateReferralCode();
    const [created] = await db
      .insert(users)
      .values({
        id: data.email,
        email: data.email,
        googleId: data.googleId,
        fullName: data.fullName,
        avatarUrl: data.avatarUrl,
        provider: "google",
        referralCode: code,
      })
      .returning();
    return created;
  }

  // ── Local registration ─────────────────────────────────────────────────────
  async createLocalUser(data: {
    email: string;
    fullName: string;
    passwordHash: string;
    phone?: string;
    country?: string;
  }) {
    const existing = await this.getUserByEmail(data.email);
    if (existing) throw new Error("EMAIL_TAKEN");

    const code = generateReferralCode();
    const [created] = await db
      .insert(users)
      .values({
        id: data.email,
        email: data.email,
        fullName: data.fullName,
        passwordHash: data.passwordHash,
        phone: data.phone ?? null,
        country: data.country ?? null,
        provider: "local",
        referralCode: code,
      })
      .returning();
    return created;
  }

  // ── Profile updates ────────────────────────────────────────────────────────
  async updateUserProfile(
    email: string,
    data: { fullName?: string; phone?: string; country?: string }
  ) {
    const [updated] = await db
      .update(users)
      .set(data)
      .where(eq(users.id, email))
      .returning();
    return updated;
  }

  async updatePassword(email: string, passwordHash: string) {
    await db.update(users).set({ passwordHash }).where(eq(users.id, email));
  }

  /** Soft-delete: marks the account as deleted without removing the row. */
  async softDeleteUser(email: string) {
    await db
      .update(users)
      .set({ deletedAt: new Date() })
      .where(eq(users.id, email));
  }

  // ── Stripe ─────────────────────────────────────────────────────────────────
  async updateUserStripe(
    email: string,
    data: { stripeCustomerId?: string | null; stripeSubscriptionId?: string | null }
  ) {
    const [updated] = await db
      .update(users)
      .set(data)
      .where(eq(users.id, email))
      .returning();
    return updated;
  }

  async getSubscriptionByCustomer(customerId: string) {
    try {
      const result = await db.execute(sql`
        SELECT
          s.id, s.status, s.current_period_end,
          pr.metadata->>'tier' as tier
        FROM stripe.subscriptions s
        LEFT JOIN stripe.subscription_items si ON si.subscription = s.id
        LEFT JOIN stripe.prices pr ON pr.id = si.price
        WHERE s.customer = ${customerId}
          AND s.status IN ('active', 'trialing', 'past_due')
        ORDER BY s.created DESC
        LIMIT 1
      `);
      return result.rows[0] ?? null;
    } catch {
      return null;
    }
  }

  async listProductsWithPrices() {
    try {
      const result = await db.execute(sql`
        SELECT
          p.id as product_id, p.name as product_name,
          p.description as product_description, p.metadata as product_metadata,
          pr.id as price_id, pr.unit_amount, pr.currency,
          pr.recurring, pr.metadata as price_metadata
        FROM stripe.products p
        LEFT JOIN stripe.prices pr ON pr.product = p.id AND pr.active = true
        WHERE p.active = true
        ORDER BY pr.unit_amount ASC
      `);
      return result.rows;
    } catch {
      return [];
    }
  }
}

export const storage = new Storage();

// ── Helpers ───────────────────────────────────────────────────────────────────
function generateReferralCode(): string {
  return crypto.randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase();
}

// Suppress unused import warning — notDeleted is available for future queries
void notDeleted;
