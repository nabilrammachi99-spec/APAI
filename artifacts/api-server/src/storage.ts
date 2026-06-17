import { db, users } from '@workspace/db';
import { eq, sql } from 'drizzle-orm';

export class Storage {
  async getUserByEmail(email: string) {
    const [user] = await db.select().from(users).where(eq(users.id, email));
    return user ?? null;
  }

  async getOrCreateUser(email: string) {
    let user = await this.getUserByEmail(email);
    if (!user) {
      const [created] = await db.insert(users).values({ id: email }).returning();
      user = created;
    }
    return user;
  }

  async updateUserStripe(email: string, data: { stripeCustomerId?: string | null; stripeSubscriptionId?: string | null }) {
    const [updated] = await db.update(users).set(data).where(eq(users.id, email)).returning();
    return updated;
  }

  async getSubscriptionByCustomer(customerId: string) {
    try {
      const result = await db.execute(sql`
        SELECT
          s.id,
          s.status,
          s.current_period_end,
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
          p.id as product_id,
          p.name as product_name,
          p.description as product_description,
          p.metadata as product_metadata,
          pr.id as price_id,
          pr.unit_amount,
          pr.currency,
          pr.recurring,
          pr.metadata as price_metadata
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
