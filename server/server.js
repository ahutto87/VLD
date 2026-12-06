// Stripe Checkout server for the website. The site itself is static (GitHub Pages),
// so the secret key lives here: the "Pay by card" buttons on /hypnobirthing-class and in
// the Services section post to this server, which redirects the browser to a Stripe-hosted payment page.
import express from 'express';
import Stripe from 'stripe';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
const app = express();

// What the site's "Pay by card" buttons can buy (their hidden `item` field), and the site
// page to return to if the customer backs out. An item either charges a Stripe product's
// default price (`product`; change that amount in Stripe, not here) or names its own
// `amount` in cents. Site text shows these amounts too: see src/utils/hypnobirthingClass.ts
// (class fee and deposit) and services.pay_deposit in the locale files (doula deposit).
const PRODUCTS = {
  hypnobirthing_class_deposit: { product: 'prod_VSAGVj9RBZjZN0', cancelPath: '/hypnobirthing-class?pay=1' }, // $100
  hypnobirthing_class_full: {
    name: { en: 'HypnoBirthing® Group Class (paid in full)', es: 'Clase Grupal de HypnoBirthing® (pago completo)' },
    amount: 35000, // $350
    cancelPath: '/hypnobirthing-class?pay=1',
  },
  doula_deposit: { product: 'prod_VSA1tUBSJ6cZdH', cancelPath: '/#services' }, // $1,000
};

// Card payments carry a processing fee on top of the price, to cover Stripe's fee
// (2.9% + 30¢ on US cards). Card network rules cap surcharges at 3% (Visa), so this
// covers nearly all of it: on $100, the fee is $3 and Stripe takes $3.29.
// Must match CARD_FEE_RATE in src/utils/checkout.ts, which shows the totals on the buttons.
const CARD_FEE_RATE = 0.03;
const CARD_FEE_NAME = { en: 'Card processing fee (3%)', es: 'Cargo por pago con tarjeta (3%)' };

// The price line for an item: its Stripe product's default price, or its own amount
const priceLineFor = async (entry, lang) => {
  if (entry.amount) {
    return {
      amount: entry.amount,
      currency: 'usd',
      lineItem: {
        price_data: { currency: 'usd', unit_amount: entry.amount, product_data: { name: entry.name[lang] } },
        quantity: 1,
      },
    };
  }
  const { default_price: price } = await stripe.products.retrieve(entry.product, { expand: ['default_price'] });
  if (!price?.unit_amount) {
    throw new Error(`Stripe product ${entry.product} has no default price with a fixed amount`);
  }
  return {
    amount: price.unit_amount,
    currency: price.currency,
    lineItem: { price: price.id, quantity: 1 },
  };
};

app.post('/api/create-checkout-session', express.urlencoded({ extended: false }), async (req, res) => {
  const item = req.body?.item;
  if (!Object.hasOwn(PRODUCTS, item)) {
    return res.status(400).send('Unknown item');
  }
  // The buttons send the site's language, so Spanish speakers get Stripe's page in Spanish
  const lang = req.body?.lang === 'es' ? 'es' : 'en';
  const entry = PRODUCTS[item];
  const { amount, currency, lineItem } = await priceLineFor(entry, lang);
  const cardFee = Math.round(amount * CARD_FEE_RATE);
  // Back to where the button was, in the same language (URL keeps ?lang= ahead of any #hash)
  const cancelUrl = new URL(entry.cancelPath, process.env.DOMAIN);
  if (lang === 'es') cancelUrl.searchParams.set('lang', 'es');

  // TODO: Set mode to "subscription" if selling recurring products.
  const mode = 'payment';

  const sessionParams = {
    ui_mode: 'hosted_page',
    billing_address_collection: 'auto',
    phone_number_collection: { enabled: false },
    automatic_tax: { enabled: false },
    allow_promotion_codes: false,
    submit_type: 'auto',
    integration_identifier: 'hosted_web_0001',
    origin_context: 'web',
    mode,
    locale: lang,
    // The site's /payment-success page shows next steps for the item that was paid
    success_url: `${process.env.DOMAIN}/payment-success?item=${item}${lang === 'es' ? '&lang=es' : ''}&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: cancelUrl.href,
    line_items: [
      lineItem,
      {
        price_data: { currency, unit_amount: cardFee, product_data: { name: CARD_FEE_NAME[lang] } },
        quantity: 1,
      },
    ],
    // Tells the webhook what was paid for
    metadata: { item },
  };
  if (mode === 'subscription') {
    sessionParams.payment_method_collection = 'always';
  }

  const session = await stripe.checkout.sessions.create(sessionParams);
  res.redirect(303, session.url);
});

// Stripe needs the raw request body to verify the webhook signature
app.post('/api/webhook', express.raw({ type: 'application/json' }), (req, res) => {
  let event;
  try {
    event = stripe.webhooks.constructEvent(
      req.body,
      req.headers['stripe-signature'],
      process.env.STRIPE_WEBHOOK_SECRET
    );
  } catch (err) {
    console.log('Webhook signature verification failed.', err.message);
    return res.sendStatus(400);
  }

  switch (event.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded': {
      const session = event.data.object;
      // Delayed payment methods complete the session before the money arrives
      if (session.payment_status !== 'unpaid') {
        // TODO: Fulfill — e.g. email Vio and confirm the registrant's spot
        console.log('Payment received:', session.metadata?.item, session.id, session.customer_details?.email);
      }
      break;
    }
    case 'checkout.session.async_payment_failed':
      console.log('Payment failed:', event.data.object.id);
      break;
    default:
      console.log('Unhandled event type:', event.type);
  }

  res.sendStatus(200);
});

const port = process.env.PORT || 4242;
app.listen(port, () => console.log(`Checkout server running on port ${port}`));
