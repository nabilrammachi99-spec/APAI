import { pgTable, text, timestamp, integer } from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id:                    text("id").primaryKey(),                        // email address (PK, legacy)
  email:                 text("email").unique(),                         // explicit email column
  stripeCustomerId:      text("stripe_customer_id"),
  stripeSubscriptionId:  text("stripe_subscription_id"),
  createdAt:             timestamp("created_at").defaultNow(),
  deletedAt:             timestamp("deleted_at"),                        // soft-delete
  // ── Extended profile fields ────────────────────────────────────────────
  googleId:              text("google_id").unique(),
  fullName:              text("full_name"),
  passwordHash:          text("password_hash"),
  phone:                 text("phone"),
  country:               text("country"),
  avatarUrl:             text("avatar_url"),
  provider:              text("provider").default("local"),
  referralCode:          text("referral_code").unique(),
  referralCount:         integer("referral_count").default(0),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;
