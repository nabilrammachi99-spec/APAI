import { Router } from "express";
import { readFileSync, writeFileSync, existsSync } from "fs";
import { join } from "path";

const router = Router();

const STORE_PATH = join(process.cwd(), "registrations.json");

interface Registration {
  name: string;
  email: string;
  picture?: string;
  provider: string;
  registeredAt: string;
  userAgent?: string;
}

function load(): Registration[] {
  try {
    if (!existsSync(STORE_PATH)) return [];
    return JSON.parse(readFileSync(STORE_PATH, "utf8")) as Registration[];
  } catch { return []; }
}

function save(list: Registration[]) {
  try { writeFileSync(STORE_PATH, JSON.stringify(list, null, 2)); } catch { /* ignore */ }
}

// POST /api/auth/register — record a new sign-in
router.post("/auth/register", (req, res) => {
  const { name, email, picture, provider } = req.body as Partial<Registration>;
  if (!name || !email) { res.status(400).json({ error: "name and email required" }); return; }

  const list = load();
  const existing = list.findIndex(r => r.email === email);
  const entry: Registration = {
    name: String(name),
    email: String(email),
    picture: picture ? String(picture) : undefined,
    provider: provider ? String(provider) : "google",
    registeredAt: new Date().toISOString(),
    userAgent: req.headers["user-agent"]?.slice(0, 100),
  };

  if (existing >= 0) {
    list[existing] = entry; // update existing
  } else {
    list.push(entry);
  }
  save(list);

  req.log.info({ email, provider }, "user registered");
  res.json({ ok: true, total: list.length });
});

// GET /api/auth/registrations — admin view (no auth for now — internal use)
router.get("/auth/registrations", (_req, res) => {
  const list = load();
  res.json({
    total: list.length,
    registrations: list.sort((a, b) => b.registeredAt.localeCompare(a.registeredAt)),
  });
});

export default router;
