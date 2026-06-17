import { Router, type IRouter } from 'express';
import { storage } from '../storage.js';
import { stripeService } from '../stripeService.js';
import { logger } from '../lib/logger.js';

const router: IRouter = Router();

// GET /api/stripe/subscription?email=...
router.get('/stripe/subscription', async (req, res) => {
  try {
    const email = req.query['email'] as string;
    if (!email) return res.status(400).json({ error: 'email required' });

    const user = await storage.getUserByEmail(email);
    if (!user?.stripeCustomerId) {
      return res.json({ status: 'none', tier: 'free' });
    }

    const sub = await storage.getSubscriptionByCustomer(user.stripeCustomerId);
    if (!sub) {
      return res.json({ status: 'none', tier: 'free' });
    }

    const tier = (sub.tier as string) || 'pro';
    const isActive = sub.status === 'active' || sub.status === 'trialing';
    return res.json({
      status: sub.status,
      tier: isActive ? tier : 'free',
      currentPeriodEnd: sub.current_period_end,
    });
  } catch (err) {
    req.log.error({ err }, 'Error fetching subscription');
    return res.status(500).json({ error: 'Internal error' });
  }
});

// POST /api/stripe/checkout  { email, priceId }
router.post('/stripe/checkout', async (req, res) => {
  try {
    const { email, priceId } = req.body as { email: string; priceId: string };
    if (!email || !priceId) return res.status(400).json({ error: 'email and priceId required' });

    const user = await storage.getOrCreateUser(email);

    let customerId = user.stripeCustomerId;
    if (!customerId) {
      const customer = await stripeService.createCustomer(email);
      await storage.updateUserStripe(email, { stripeCustomerId: customer.id });
      customerId = customer.id;
    }

    const domain = process.env['REPLIT_DOMAINS']?.split(',')[0];
    const baseUrl = domain ? `https://${domain}` : `${req.protocol}://${req.get('host')}`;

    const session = await stripeService.createCheckoutSession(
      customerId,
      priceId,
      `${baseUrl}/?payment=success`,
      `${baseUrl}/?payment=cancel`
    );

    return res.json({ url: session.url });
  } catch (err) {
    req.log.error({ err }, 'Error creating checkout session');
    return res.status(500).json({ error: 'Internal error' });
  }
});

// POST /api/stripe/portal  { email }
router.post('/stripe/portal', async (req, res) => {
  try {
    const { email } = req.body as { email: string };
    if (!email) return res.status(400).json({ error: 'email required' });

    const user = await storage.getUserByEmail(email);
    if (!user?.stripeCustomerId) {
      return res.status(404).json({ error: 'No subscription found for this email' });
    }

    const domain = process.env['REPLIT_DOMAINS']?.split(',')[0];
    const baseUrl = domain ? `https://${domain}` : `${req.protocol}://${req.get('host')}`;

    const portalSession = await stripeService.createPortalSession(
      user.stripeCustomerId,
      `${baseUrl}/`
    );

    return res.json({ url: portalSession.url });
  } catch (err) {
    req.log.error({ err }, 'Error creating portal session');
    return res.status(500).json({ error: 'Internal error' });
  }
});

// GET /api/stripe/products-with-prices
router.get('/stripe/products-with-prices', async (req, res) => {
  try {
    const rows = await storage.listProductsWithPrices();
    const productsMap = new Map<string, { id: unknown; name: unknown; description: unknown; prices: unknown[] }>();
    for (const row of rows) {
      const pid = row['product_id'] as string;
      if (!productsMap.has(pid)) {
        productsMap.set(pid, {
          id: row['product_id'],
          name: row['product_name'],
          description: row['product_description'],
          prices: [],
        });
      }
      if (row['price_id']) {
        productsMap.get(pid)!.prices.push({
          id: row['price_id'],
          unitAmount: row['unit_amount'],
          currency: row['currency'],
          recurring: row['recurring'],
          tier: (row['price_metadata'] as Record<string, string> | null)?.['tier'],
        });
      }
    }
    return res.json({ data: Array.from(productsMap.values()) });
  } catch (err) {
    req.log.error({ err }, 'Error fetching products');
    return res.status(500).json({ error: 'Internal error' });
  }
});

export default router;
