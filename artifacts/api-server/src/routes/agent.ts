import { Router, Request, Response } from "express";
import fs from "fs";
import path from "path";

const router = Router();

// List all files in project
router.get("/list", (req: Request, res: Response) => {
  try {
    const rootPath = path.resolve(process.cwd(), "../..");
    const files: string[] = [];
    const scan = (dir: string, base = "") => {
      const items = fs.readdirSync(dir);
      for (const item of items) {
        if (["node_modules", ".git", "dist", ".cache", ".upm"].includes(item)) continue;
        const full = path.join(dir, item);
        const rel = path.join(base, item);
        if (fs.statSync(full).isDirectory()) scan(full, rel);
        else files.push(rel);
      }
    };
    scan(rootPath);
    res.json({ success: true, files });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Read a file
router.post("/files", (req: Request, res: Response) => {
  const { filePath } = req.body;
  try {
    const fullPath = path.resolve(process.cwd(), "../..", filePath);
    const content = fs.readFileSync(fullPath, "utf-8");
    res.json({ success: true, content, filePath });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Write/patch a file
router.post("/patch", (req: Request, res: Response) => {
  const { filePath, content } = req.body;
  try {
    const fullPath = path.resolve(process.cwd(), "../..", filePath);
    fs.writeFileSync(fullPath, content, "utf-8");
    res.json({ success: true, message: `${filePath} updated successfully` });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;