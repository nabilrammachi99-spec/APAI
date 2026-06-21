import express, { type Express } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import { pool } from "@workspace/db";
import passport from "./lib/passport.js";
import router from "./routes/index.js";
import { logger } from "./lib/logger.js";
import { WebhookHandlers } from "./webhookHandlers.js";

const PgStore = connectPgSimple(session);

// ── Session secret validation ─────────────────────────────────────────────────
const sessionSecret = process.env.SESSION_SECRET;
if (!sessionSecret && process.env.NODE_ENV === "production") {
  throw new Error(
    "SESSION_SECRET environment variable must be set in production",
  );
}

// ── CORS allowlist ────────────────────────────────────────────────────────────
// Build from REPLIT_DOMAINS (comma-separated) + localhost for dev.
// credentials:true requires an explicit origin list — never use origin:true here,
// as that reflects arbitrary origins and exposes authenticated session data.
const allowedOrigins = new Set<string>([
  "http://localhost:3000",
  "http://localhost:5173",
  "http://localhost:80",
]);
const rawDomains = process.env.REPLIT_DOMAINS ?? "";
for (const d of rawDomains
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean)) {
  allowedOrigins.add(`https://${d}`);
}

const corsOptions: cors.CorsOptions = {
  origin(origin, callback) {
    // Same-origin requests (e.g. curl, server-to-server) have no Origin header
    if (!origin) return callback(null, true);
    if (allowedOrigins.has(origin)) return callback(null, true);
    callback(new Error(`CORS: origin '${origin}' not allowed`));
  },
  credentials: true,
};

const app: Express = express();

// Trust Replit's reverse proxy so secure cookies and X-Forwarded-* headers work
app.set("trust proxy", 1);

// ── Stripe webhook MUST be registered BEFORE express.json() ───────────────────
app.post(
  "/api/stripe/webhook",
  express.raw({ type: "application/json" }),
  async (req, res) => {
    const signature = req.headers["stripe-signature"];
    if (!signature) {
      return res.status(400).json({ error: "Missing stripe-signature header" });
    }
    try {
      const sig = Array.isArray(signature) ? signature[0] : signature;
      if (!Buffer.isBuffer(req.body)) {
        logger.error(
          "Stripe webhook: req.body is not a Buffer — express.json() ran first",
        );
        return res.status(500).json({ error: "Webhook processing error" });
      }
      await WebhookHandlers.processWebhook(req.body as Buffer, sig);
      return res.status(200).json({ received: true });
    } catch (err: unknown) {
      logger.error({ err }, "Stripe webhook error");
      return res.status(400).json({ error: "Webhook processing error" });
    }
  },
);

// ── Standard middleware ───────────────────────────────────────────────────────
app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return { id: req.id, method: req.method, url: req.url?.split("?")[0] };
      },
      res(res) {
        return { statusCode: res.statusCode };
      },
    },
  }),
);

app.use(cors(corsOptions));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// ── Session middleware ────────────────────────────────────────────────────────
app.use(
  session({
    store: new PgStore({
      pool,
      // Table is pre-created via SQL migration to avoid esbuild file-read issue
      // (connect-pg-simple reads table.sql from disk which isn't available in bundles)
      createTableIfMissing: false,
      tableName: "user_sessions",
    }),
    secret: sessionSecret ?? "apai-dev-secret-local-only",
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
    },
    name: "apai.sid",
  }),
);

// ── Passport (must come after session) ───────────────────────────────────────
app.use(passport.initialize());
app.use(passport.session());

// ── Google OAuth routes — top-level, NOT under /api ──────────────────────────
// These live at /auth/google and /auth/google/callback so they match
// the Google Console redirect URI and the artifact.toml path "/auth".
app.get(
  "/auth/google",
  passport.authenticate("google", { scope: ["profile", "email"] }),
);

app.get(
  "/auth/google/callback",
  passport.authenticate("google", { failureRedirect: "/?auth=error" }),
  (_req, res) => {
    // Successful auth — redirect user to the frontend root
    res.redirect("/");
  },
);

// ── API routes ────────────────────────────────────────────────────────────────
app.use("/api", router);
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const frontendDist = process.env.FRONTEND_DIST_PATH
  ? path.resolve(__dirname, process.env.FRONTEND_DIST_PATH)
  : path.resolve(__dirname, "../../ticker/dist");

app.use(express.static(frontendDist));

app.get("/{*path}", (_req, res) => {
  res.sendFile(path.join(frontendDist, "index.html"));
});
export default app;
