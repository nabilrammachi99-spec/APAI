import { Router, type IRouter } from 'express';
import { getUncachableStripeClient } from '../stripeClient.js';

const router: IRouter = Router();

// Plan amounts in cents (USD)
const PLAN_AMOUNTS: Record<string, number> = {
  basic:      999,   // $9.99 / month
  pro:       2999,   // $29.99 / month
  enterprise: 9999,  // $99.99 / month
};

// POST /api/create-payment-intent
// Body: { amount?: number, currency?: string, plan?: 'basic' | 'pro' | 'enterprise' }
// Returns: { clientSecret }
router.post('/create-payment-intent', async (req, res) => {
  try {
    const { amount, currency = 'usd', plan } = req.body as {
      amount?: number;
      currency?: string;
      plan?: string;
    };

    let resolvedAmount: number;

    if (plan) {
      const planAmount = PLAN_AMOUNTS[plan];
      if (!planAmount) {
        return res.status(400).json({
          error: `Unknown plan "${plan}". Valid plans: ${Object.keys(PLAN_AMOUNTS).join(', ')}`,
        });
      }
      resolvedAmount = planAmount;
    } else if (typeof amount === 'number' && amount > 0) {
      // amount should already be in cents; if < 100 assume dollars and convert
      resolvedAmount = amount < 100 ? Math.round(amount * 100) : Math.round(amount);
    } else {
      return res.status(400).json({ error: 'Provide either a plan or an amount' });
    }

    const stripe = await getUncachableStripeClient();

    const paymentIntent = await stripe.paymentIntents.create({
      amount: resolvedAmount,
      currency: currency.toLowerCase(),
      metadata: { plan: plan ?? 'custom' },
      automatic_payment_methods: { enabled: true },
    });

    return res.json({ clientSecret: paymentIntent.client_secret });
  } catch (err: any) {
    req.log.error({ err }, 'Error creating payment intent');
    return res.status(500).json({ error: err.message ?? 'Internal error' });
  }
});

export default router;
