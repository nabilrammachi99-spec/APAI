import { Router, type IRouter } from 'express';

const router: IRouter = Router();

// GET /api/config — exposes safe public configuration to the frontend
router.get('/config', (_req, res) => {
  const publishableKey = process.env['STRIPE_PUBLISHABLE_KEY'] ?? '';
  return res.json({ publishableKey });
});

export default router;
