import { getUncachableStripeClient } from './stripeClient.js';

async function createProducts() {
  try {
    const stripe = await getUncachableStripeClient();
    console.log('Creating APAI subscription products in Stripe...\n');

    // ── PRO PLAN ($19/mo) ─────────────────────────────────────────
    const existingPro = await stripe.products.search({
      query: "name:'APAI Pro' AND active:'true'",
    });

    if (existingPro.data.length > 0) {
      const p = existingPro.data[0];
      console.log(`✓ PRO plan already exists: ${p.id}`);
      const prices = await stripe.prices.list({ product: p.id, active: true });
      prices.data.forEach(pr => console.log(`  price: ${pr.id}  ($${(pr.unit_amount ?? 0) / 100}/mo)`));
    } else {
      const proProduct = await stripe.products.create({
        name: 'APAI Pro',
        description: 'All 15+ symbols, real-time signals, full AI Analysis, unlimited AI chat, Deep Analysis.',
        metadata: { tier: 'pro' },
      });

      const proPrice = await stripe.prices.create({
        product: proProduct.id,
        unit_amount: 1900,
        currency: 'usd',
        recurring: { interval: 'month' },
        metadata: { tier: 'pro' },
      });
      console.log(`✓ Created PRO plan`);
      console.log(`  product: ${proProduct.id}`);
      console.log(`  price:   ${proPrice.id}  ($19/mo)`);
    }

    console.log('');

    // ── PREMIUM PLAN ($49/mo) ─────────────────────────────────────
    const existingPremium = await stripe.products.search({
      query: "name:'APAI Premium' AND active:'true'",
    });

    if (existingPremium.data.length > 0) {
      const p = existingPremium.data[0];
      console.log(`✓ PREMIUM plan already exists: ${p.id}`);
      const prices = await stripe.prices.list({ product: p.id, active: true });
      prices.data.forEach(pr => console.log(`  price: ${pr.id}  ($${(pr.unit_amount ?? 0) / 100}/mo)`));
    } else {
      const premiumProduct = await stripe.products.create({
        name: 'APAI Premium',
        description: 'Everything in Pro + all timeframes (1M scalping), priority AI, custom alerts, ATR filter.',
        metadata: { tier: 'premium' },
      });

      const premiumPrice = await stripe.prices.create({
        product: premiumProduct.id,
        unit_amount: 4900,
        currency: 'usd',
        recurring: { interval: 'month' },
        metadata: { tier: 'premium' },
      });
      console.log(`✓ Created PREMIUM plan`);
      console.log(`  product: ${premiumProduct.id}`);
      console.log(`  price:   ${premiumPrice.id}  ($49/mo)`);
    }

    console.log('\n✓ Done! Products will sync to the database automatically via webhooks.');
  } catch (error: any) {
    console.error('Error:', error.message);
    process.exit(1);
  }
}

createProducts();
