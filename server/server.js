// Stripe Checkout server for the website. The site itself is static (GitHub Pages), so the
// secret keys live here.
// - HypnoBirthing® class enrollment: the form on /hypnobirthing-class sends the registration
//   here, the parent pays the deposit (or the full fee) on Stripe's page, and only once Stripe
//   confirms the payment does the webhook send the registration emails.
// - HypnoBirthing® class balance: parents who paid the deposit get a personal link (in their
//   welcome email and on the thank-you page) to pay the rest by card.
// - Doula deposit: the "Pay by card" button in the Services section posts here.
import express from 'express';
import Stripe from 'stripe';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
const app = express();
const siteOrigin = new URL(process.env.DOMAIN).origin;
// This server's own public URL, for the balance links in emails. Render sets RENDER_EXTERNAL_URL;
// elsewhere set SERVER_URL. Without either, the emails leave the card link out.
const serverUrl = (process.env.RENDER_EXTERNAL_URL || process.env.SERVER_URL || '').replace(/\/$/, '');

// What can be bought, and the site page to return to if the customer backs out. An item either
// charges a Stripe product's default price (`product`; change that amount in Stripe, not here)
// or names its own `amount` in cents. Site text shows these amounts too: see
// src/utils/hypnobirthingClass.ts (class fee and deposit) and services.pay_deposit in the
// locale files (doula deposit).
const PRODUCTS = {
  hypnobirthing_class_deposit: { product: 'prod_VSAGVj9RBZjZN0', cancelPath: '/hypnobirthing-class' }, // $100
  hypnobirthing_class_full: {
    name: { en: 'HypnoBirthing® Group Class (paid in full)', es: 'Clase Grupal de HypnoBirthing® (pago completo)' },
    amount: 35000, // $350
    cancelPath: '/hypnobirthing-class',
  },
  // The full fee minus the deposit the parent paid ($250), worked out per payment
  hypnobirthing_class_balance: {
    name: { en: 'HypnoBirthing® Group Class (balance)', es: 'Clase Grupal de HypnoBirthing® (saldo)' },
    cancelPath: '/hypnobirthing-class',
  },
  doula_deposit: { product: 'prod_VSA1tUBSJ6cZdH', cancelPath: '/#services' }, // $1,000
};
// Class items are only sold through the enrollment form, never on their own
const CLASS_ITEMS = ['hypnobirthing_class_deposit', 'hypnobirthing_class_full'];
const BUTTON_ITEMS = ['doula_deposit'];

// Card payments carry a processing fee on top of the price, to cover Stripe's fee
// (2.9% + 30¢ on US cards). Card network rules cap surcharges at 3% (Visa), so this
// covers nearly all of it: on $100, the fee is $3 and Stripe takes $3.29.
// Must match CARD_FEE_RATE in src/utils/checkout.ts, which shows the totals on the site.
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

// A Checkout Session for one item plus the card processing fee (`amount` in cents, for items
// whose price is worked out per payment)
const createCheckoutSession = async ({ item, lang, amount: itemAmount, extra = {} }) => {
  const entry = itemAmount ? { ...PRODUCTS[item], amount: itemAmount } : PRODUCTS[item];
  const { amount, currency, lineItem } = await priceLineFor(entry, lang);
  const cardFee = Math.round(amount * CARD_FEE_RATE);
  // Back to where the customer came from, in the same language (URL keeps ?lang= ahead of any #hash)
  const cancelUrl = new URL(entry.cancelPath, siteOrigin);
  if (lang === 'es') cancelUrl.searchParams.set('lang', 'es');

  return stripe.checkout.sessions.create({
    ui_mode: 'hosted_page',
    billing_address_collection: 'auto',
    phone_number_collection: { enabled: false },
    automatic_tax: { enabled: false },
    allow_promotion_codes: false,
    submit_type: 'auto',
    integration_identifier: 'hosted_web_0001',
    origin_context: 'web',
    mode: 'payment',
    // Cards only (Apple Pay and Google Pay included): the 3% fee is sized for card fees, and
    // card payments confirm right away, so enrollment emails go out within seconds
    payment_method_types: ['card'],
    locale: lang,
    // The site's /payment-success page shows next steps for the item that was paid
    success_url: `${siteOrigin}/payment-success?item=${item}${lang === 'es' ? '&lang=es' : ''}&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: cancelUrl.href,
    line_items: [
      lineItem,
      {
        price_data: { currency, unit_amount: cardFee, product_data: { name: CARD_FEE_NAME[lang] } },
        quantity: 1,
      },
    ],
    ...extra,
    // Tells the webhook what was paid for
    metadata: { item, lang, ...extra.metadata },
  });
};

// The doula deposit button: a plain form POST, answered with a redirect to Stripe
app.post('/api/create-checkout-session', express.urlencoded({ extended: false }), async (req, res) => {
  const item = req.body?.item;
  if (!BUTTON_ITEMS.includes(item)) {
    return res.status(400).send('Unknown item');
  }
  const lang = req.body?.lang === 'es' ? 'es' : 'en';
  const session = await createCheckoutSession({ item, lang });
  res.redirect(303, session.url);
});

// ---- HypnoBirthing® class enrollment ----

// The enrollment form calls this with fetch, so the site's origin needs CORS
app.use('/api/class-registration', (req, res, next) => {
  if (req.headers.origin === siteOrigin) {
    res.set({ 'Access-Control-Allow-Origin': siteOrigin, Vary: 'Origin' });
  }
  if (req.method === 'OPTIONS') {
    res.set({ 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type' });
    return res.sendStatus(204);
  }
  next();
});

const FIRST_BABY = { yes: 'Yes, first baby', no: 'No, has given birth before' };
const BIRTH_PLACE = { hospital: 'Hospital', birth_center: 'Birth center', home: 'Home', unsure: 'Not sure yet' };

// Trimmed text, cut to Stripe's 500-character limit for metadata values (or shorter)
const text = (value, max = 500) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

app.post('/api/class-registration', express.json({ limit: '20kb' }), async (req, res) => {
  const body = req.body ?? {};
  const registration = {
    name: text(body.fullName, 100),
    email: text(body.email, 200),
    phone: text(body.phone, 30),
    due_date: text(body.dueDate, 10),
    partner: text(body.partnerName, 100),
    first_baby: Object.hasOwn(FIRST_BABY, body.firstBaby) ? body.firstBaby : '',
    birth_place: Object.hasOwn(BIRTH_PLACE, body.birthPlace) ? body.birthPlace : '',
    message: text(body.message),
  };
  // Wording for the parent's welcome email, in their language, from the site's class settings
  const classDetails = {
    subject: text(body.emailSubject, 200),
    class_dates: text(body.classDates, 200),
    class_time: text(body.classTime, 200),
    first_class: text(body.firstClass, 200),
    fee: text(body.fee, 20),
    deposit: text(body.deposit, 20),
    balance: text(body.balance, 20),
    materials: text(body.materialsNote),
  };

  const valid =
    CLASS_ITEMS.includes(body.item) &&
    body.acceptTerms === true &&
    !body.company && // honeypot: hidden from people, filled in by bots
    registration.name &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(registration.email) &&
    registration.phone.replace(/\D/g, '').length >= 10 &&
    /^\d{4}-\d{2}-\d{2}$/.test(registration.due_date) &&
    classDetails.subject &&
    classDetails.class_dates;
  if (!valid) {
    return res.status(400).json({ error: 'invalid' });
  }

  const lang = body.lang === 'es' ? 'es' : 'en';
  const session = await createCheckoutSession({
    item: body.item,
    lang,
    extra: {
      customer_email: registration.email,
      // Shows on the payment in the Stripe Dashboard
      payment_intent_data: { description: `HypnoBirthing® class: ${registration.name}` },
      // The webhook sends the registration emails from these once the payment succeeds
      // (blank answers are left out: Stripe treats an empty metadata value as "remove this key")
      metadata: Object.fromEntries(
        Object.entries({ kind: 'class_registration', ...registration, ...classDetails }).filter(([, value]) => value)
      ),
    },
  });
  res.json({ url: session.url });
});

// ---- HypnoBirthing® class balance by card ----

// What's left of the class fee after a deposit payment, in cents. The payment's total includes
// the card fee, so the deposit itself is the total without it.
const classBalanceCents = (depositSession) =>
  PRODUCTS.hypnobirthing_class_full.amount - Math.round(depositSession.amount_total / (1 + CARD_FEE_RATE));

const withCardFeeCents = (cents) => cents + Math.round(cents * CARD_FEE_RATE);

// The personal link a parent follows to pay their balance by card (the deposit payment's
// Checkout Session ID identifies them)
const classBalanceUrl = (depositSession) =>
  serverUrl ? `${serverUrl}/api/class-balance/${depositSession.id}` : '';

const balanceLinkProblemPage = `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Vio La Doula</title></head>
<body style="font-family:Lato,Helvetica,Arial,sans-serif;background:#FAF3E3;color:#7A4526;padding:40px 16px;text-align:center;line-height:1.6;">
<p>This payment link isn't working. Please email Vio at <a href="mailto:violadoula@gmail.com" style="color:#D17D44;">violadoula@gmail.com</a>.</p>
<p>Este enlace de pago no funciona. Por favor escríbele a Vio a <a href="mailto:violadoula@gmail.com" style="color:#D17D44;">violadoula@gmail.com</a>.</p>
<p><a href="${siteOrigin}" style="color:#D17D44;">www.violadoula.com</a></p>
</body></html>`;

app.get('/api/class-balance/:depositSessionId', async (req, res) => {
  const depositSessionId = req.params.depositSessionId;
  const deposit = /^cs_(live|test)_\w+$/.test(depositSessionId)
    ? await stripe.checkout.sessions.retrieve(depositSessionId).catch(() => null)
    : null;
  const m = deposit?.metadata ?? {};
  if (
    deposit?.payment_status !== 'paid' ||
    m.kind !== 'class_registration' ||
    m.item !== 'hypnobirthing_class_deposit' ||
    classBalanceCents(deposit) <= 0
  ) {
    return res.status(404).type('html').send(balanceLinkProblemPage);
  }
  const lang = m.lang === 'es' ? 'es' : 'en';

  // Already paid the balance by card? Show the "paid in full" page instead of charging again.
  // (Checkout always records the email it was given in customer_email as the customer's.)
  const earlier = await stripe.checkout.sessions.list({ customer_details: { email: m.email }, limit: 100 });
  const alreadyPaid = earlier.data.some(
    (s) => s.metadata?.kind === 'class_balance' && s.metadata.deposit_session === deposit.id && s.payment_status === 'paid'
  );
  if (alreadyPaid) {
    return res.redirect(303, `${siteOrigin}/payment-success?item=hypnobirthing_class_balance${lang === 'es' ? '&lang=es' : ''}`);
  }

  const session = await createCheckoutSession({
    item: 'hypnobirthing_class_balance',
    lang,
    amount: classBalanceCents(deposit),
    extra: {
      customer_email: m.email,
      payment_intent_data: { description: `HypnoBirthing® class balance: ${m.name}` },
      metadata: { kind: 'class_balance', deposit_session: deposit.id, name: m.name, email: m.email },
    },
  });
  res.redirect(303, session.url);
});

// Emails go through EmailJS's REST API with the account's private key (EmailJS → Account →
// Security → API settings: Hybrid, private key required server-side). Templates: email-templates/
const EMAILJS = {
  serviceId: 'service_kd7nnoj',
  publicKey: '9l2ro5MAeErk2Bug4',
  vioTemplate: 'class_signup_template',
  welcomeTemplate: 'class_welcome_template',
};

const sendEmail = async (templateId, params) => {
  const response = await fetch('https://api.emailjs.com/api/v1.0/email/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      service_id: EMAILJS.serviceId,
      template_id: templateId,
      user_id: EMAILJS.publicKey,
      accessToken: process.env.EMAILJS_PRIVATE_KEY,
      template_params: params,
    }),
  });
  if (!response.ok) {
    throw new Error(`EmailJS ${templateId} failed: ${response.status} ${await response.text()}`);
  }
};

// $103, $360.50
const formatUsd = (cents) =>
  `$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;

const formatDueDate = (isoDate) =>
  new Date(`${isoDate}T12:00:00Z`).toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });

const sendClassRegistrationEmails = async (session) => {
  const m = session.metadata;
  const paidInFull = m.item === 'hypnobirthing_class_full';
  const amountPaid = formatUsd(session.amount_total);
  const paymentUrl = `https://dashboard.stripe.com/${session.livemode ? '' : 'test/'}payments/${session.payment_intent}`;
  // The balance by card, card fee included ($257.50)
  const balanceCardTotal = paidInFull ? '' : formatUsd(withCardFeeCents(classBalanceCents(session)));

  // Vio first: if this fails, the webhook answers with an error and Stripe retries it later
  await sendEmail(EMAILJS.vioTemplate, {
    student_name: m.name,
    student_email: m.email,
    student_phone: m.phone,
    due_date: formatDueDate(m.due_date),
    partner_name: m.partner || '—',
    first_baby: FIRST_BABY[m.first_baby] ?? '—',
    birth_place: BIRTH_PLACE[m.birth_place] ?? '—',
    message: m.message || '—',
    language: m.lang === 'es' ? 'Spanish' : 'English',
    amount_paid: amountPaid,
    payment_label: paidInFull ? 'paid in full' : 'deposit',
    paid_in_full: paidInFull,
    balance: m.balance,
    balance_card_total: balanceCardTotal,
    payment_url: paymentUrl,
  });

  // A failed welcome email is logged rather than retried, so Vio doesn't get a second copy
  // of her email. The parent still sees the thank-you page, and Vio can reply to them.
  try {
    await sendEmail(EMAILJS.welcomeTemplate, {
      to_email: m.email,
      to_name: m.name.split(/\s+/)[0],
      is_spanish: m.lang === 'es',
      subject: m.subject,
      student_name: m.name,
      class_dates: m.class_dates,
      class_time: m.class_time,
      first_class: m.first_class,
      fee: m.fee,
      deposit: m.deposit,
      balance: m.balance,
      materials_note: m.materials,
      amount_paid: amountPaid,
      paid_in_full: paidInFull,
      // The "Pay the balance by card" button; left out when paid in full
      balance_url: paidInFull ? '' : classBalanceUrl(session),
      balance_card_total: balanceCardTotal,
    });
  } catch (err) {
    console.error(`Welcome email to ${m.email} failed (session ${session.id}):`, err.message);
  }
};

// Stripe can deliver the same event more than once; remember what this process already handled
const handledSessions = new Set();

// Stripe needs the raw request body to verify the webhook signature
app.post('/api/webhook', express.raw({ type: 'application/json' }), async (req, res) => {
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
      if (session.payment_status === 'unpaid' || handledSessions.has(session.id)) break;
      console.log('Payment received:', session.metadata?.item, session.id, session.customer_details?.email);
      if (session.metadata?.kind === 'class_registration') {
        await sendClassRegistrationEmails(session);
      }
      // Balance payments send no emails of their own: Stripe's receipt goes to the parent, and
      // the payment shows in the Stripe Dashboard as "HypnoBirthing® class balance: <name>"
      if (session.metadata?.kind === 'class_balance') {
        console.log('Class balance paid:', session.metadata.name, 'deposit', session.metadata.deposit_session);
      }
      handledSessions.add(session.id);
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
