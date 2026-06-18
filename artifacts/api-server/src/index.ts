import app from "./app.js";
import { logger } from "./lib/logger.js";
import { runMigrations } from "stripe-replit-sync";
import { getStripeSync } from "./stripeClient.js";
import { pool } from "@workspace/db";

// ── Session table provisioning ─────────────────────────────────────────────────
// connect-pg-simple reads a SQL file from disk which isn't available in esbuild
// bundles, so we provision the table ourselves on every startup (idempotent).
async function provisionSessionTable() {
  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS user_sessions (
        sid     VARCHAR     NOT NULL COLLATE "default",
        sess    JSON        NOT NULL,
        expire  TIMESTAMP(6) NOT NULL,
        CONSTRAINT user_sessions_pkey PRIMARY KEY (sid) NOT DEFERRABLE INITIALLY IMMEDIATE
      ) WITH (OIDS=FALSE)
    `);
    await client.query(
      `CREATE INDEX IF NOT EXISTS idx_user_sessions_expire ON user_sessions (expire)`
    );
    logger.info("Session table ready");
  } catch (err) {
    // Surface clearly so the operator knows auth is broken
    logger.error({ err }, "FATAL: could not provision user_sessions table — auth will fail");
    throw err;
  } finally {
    client.release();
  }
}

async function initStripe() {
  const databaseUrl = process.env["DATABASE_URL"];
  if (!databaseUrl) {
    logger.warn("DATABASE_URL not set — skipping Stripe init");
    return;
  }

  try {
    logger.info("Initializing Stripe schema...");
    await runMigrations({ databaseUrl });
    logger.info("Stripe schema ready");

    const stripeSync = await getStripeSync();

    const domain = process.env["REPLIT_DOMAINS"]?.split(",")[0];
    if (domain) {
      const webhookUrl = `https://${domain}/api/stripe/webhook`;
      logger.info({ webhookUrl }, "Setting up managed webhook...");
      await stripeSync.findOrCreateManagedWebhook(webhookUrl);
      logger.info("Webhook configured");
    }

    // Run backfill in background — don't block server startup
    stripeSync.syncBackfill()
      .then(() => logger.info("Stripe data synced"))
      .catch((err: unknown) => logger.warn({ err }, "Stripe backfill warning"));
  } catch (err: unknown) {
    logger.warn({ err }, "Stripe init failed — payments unavailable until integration is connected");
  }
}

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error("PORT environment variable is required but was not provided.");
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

await provisionSessionTable();
await initStripe();

app.listen(port, (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  logger.info({ port }, "Server listening");
});
