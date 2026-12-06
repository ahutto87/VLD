# Stripe Checkout — How It Works and How to Change It

Customers pay on a Stripe-hosted Checkout page. The website is static (GitHub Pages), so it can't hold
Stripe's secret key. A small Node/Express server in [server/](server/), hosted on Render, creates the
Checkout Sessions and receives Stripe's webhook.

| Item | Stripe product | Where it's sold |
|---|---|---|
| `hypnobirthing_class_deposit` — $100 | `prod_VSAGVj9RBZjZN0` (default price) | The enrollment form on [/hypnobirthing-class](src/components/HypnobirthingClassPage.tsx) |
| `hypnobirthing_class_full` — $350 | none: amount and name are in `PRODUCTS` in [server/server.js](server/server.js) | Same form |
| `hypnobirthing_class_balance` — $250 | none: the full fee minus the deposit the parent paid | The parent's personal balance link (welcome email and thank-you page) |
| `doula_deposit` — $1,000 | `prod_VSA1tUBSJ6cZdH` (default price) | "Payment Plans" card in the [Services section](src/components/Services.tsx) |

**Card processing fee:** every payment adds a second line, "Card processing fee (3%)", so customers
cover Stripe's fee: $103 for the class deposit, $360.50 for the class in full, $1,030 for the doula
deposit. Stripe charges 2.9% + 30¢ per US card payment, so 3% covers nearly all of it (Stripe takes
$3.29 of $103). 3% is the most Visa allows as a card surcharge. Checkout accepts cards only (Apple Pay
and Google Pay included), since the fee is sized for card fees. To change the rate, edit `CARD_FEE_RATE`
(and `CARD_FEE_NAME`) in [server/server.js](server/server.js) **and** `CARD_FEE_RATE` in
[src/utils/checkout.ts](src/utils/checkout.ts), which shows the totals on the site. Card networks have
surcharge rules (for example, no surcharges on debit or prepaid cards); if one becomes a problem, the
fee can be reworded as a discount for Zelle/Venmo with the same amounts.

## HypnoBirthing® class enrollment (paid at sign-up)

A parent can't enroll without paying at least the deposit by card:

1. They fill in the form and choose the **$100 deposit** or **$350 in full**, then click **Continue to
   secure payment**.
2. The site sends the registration to `POST <server>/api/class-registration` (JSON, allowed only from the
   `DOMAIN` origin). The server checks it, creates a Checkout Session with the registration in its
   metadata and the parent's email prefilled, and answers with Stripe's page URL. Nothing is emailed yet.
3. The parent pays. If they back out, they return to the form with their answers still filled in (saved
   in the browser tab's `sessionStorage`).
4. Stripe calls `/api/webhook` with `checkout.session.completed`. The server sends two emails through
   EmailJS ([email-templates/](email-templates/)): Vio's "new paid registration" and the parent's
   "You're in" confirmation, with Zelle/Venmo details for the $250 balance if they paid the deposit.
5. The parent lands on `/payment-success`, which says they're in, gives the balance instructions, and
   shows the materials note.

Registrations that are never paid send nothing.

### Paying the class balance by card

Parents who paid the deposit can pay the $250 balance by Zelle/Venmo ($250) or by card ($257.50 with
the 3% fee). The card option is a personal link, `<server>/api/class-balance/<deposit session ID>`,
shown as a **Pay the balance by card** button in the "You're in" email and on the thank-you page. The
server looks up the deposit payment, prefills the parent's email, and opens Stripe for the full fee
minus what they paid as a deposit. If their balance was already paid by card, the link shows the
"paid in full" page instead of charging again. A link that isn't for a paid deposit shows a short
"this link isn't working, email Vio" page.

A balance payment sends no EmailJS email: the parent gets Stripe's receipt, and the payment appears in
the Stripe Dashboard as "HypnoBirthing® class balance: <name>" (Vio's "new paid registration" email
says so). The server builds the link from `RENDER_EXTERNAL_URL`, which Render sets on its own (or
`SERVER_URL` elsewhere); without either, the email leaves the button out. Each paid registration's details are also stored on
the payment in Stripe (Payments → the payment → Metadata).

If Vio's email fails (for example, a wrong EmailJS private key), the webhook answers Stripe with an
error and Stripe retries for up to 3 days; check Render's logs and the webhook's event deliveries in
Stripe. If only the parent's email fails, it's logged and not retried, so Vio doesn't get duplicates.

## Server environment variables (Render → Environment)

| Variable | What it is |
|---|---|
| `STRIPE_SECRET_KEY` | Restricted live key (`rk_live_…`) with **Checkout Sessions: Write**, **Products: Read**, **Prices: Read** |
| `STRIPE_WEBHOOK_SECRET` | The webhook destination's signing secret (`whsec_…`) |
| `DOMAIN` | `https://www.violadoula.com` exactly: builds the return URLs and is the only site allowed to call the enrollment endpoint |
| `EMAILJS_PRIVATE_KEY` | EmailJS private key, for the class emails. EmailJS → Account → Security → API settings must be **Hybrid**, with **Require Private Key for server-side requests** ticked |

Render runs the `server/` folder (Root Directory `server`, build `npm install`, start `npm start`).
The webhook destination in Stripe points to `https://<render-server>/api/webhook` with snapshot payloads
and the events `checkout.session.completed`, `checkout.session.async_payment_succeeded`, and
`checkout.session.async_payment_failed`.

On the website side, the GitHub Actions variable `VITE_CHECKOUT_SERVER_URL` holds the Render URL. Without
it, the doula deposit button is hidden and the class page says online enrollment isn't available.

## Changing amounts

- **Class deposit or doula deposit:** add a new price to the product in Stripe and make it the default.
- **Class in full:** change `amount` for `hypnobirthing_class_full` in `PRODUCTS`.
- Then update the site's copy: `fee` and `deposit` in `src/utils/hypnobirthingClass.ts` for the class;
  `DOULA_DEPOSIT` in `src/components/Services.tsx` plus the "$1,000" text in the locale files
  (`services.pay_deposit`, `payment_success.doula`) for the doula deposit.

## New class cohort

Update `src/utils/hypnobirthingClass.ts` (dates, first class start time, materials note, and fee/deposit
if they change) and the dates in the `hypnobirthing-class` entry of `src/utils/seo.ts`. The emails and
the server pick up the new wording automatically.

## Testing locally

```bash
# Terminal 1 — checkout server (port 4242); copy .env.example to .env and fill in test keys
cd server && npm install && npm run dev

# Terminal 2 — forward webhooks; prints the whsec_... value for STRIPE_WEBHOOK_SECRET
stripe listen --forward-to localhost:4242/api/webhook

# Terminal 3 — the website, pointed at the local server (set DOMAIN=http://localhost:5173 in .env)
VITE_CHECKOUT_SERVER_URL=http://localhost:4242 npm run dev
```

Product IDs only exist in the mode they were created in, so test keys need test-mode products with
their IDs in `PRODUCTS` while testing. Test cards (any future expiry, any CVC, any ZIP):
4242 4242 4242 4242 succeeds, 4000 0025 0000 3155 asks for 3D Secure, 4000 0000 0000 9995 is declined.
More: https://docs.stripe.com/testing

## Possible next steps

- **Card payment for the doula balance:** the doula balance is paid by Zelle or Venmo. A card option
  would work like the class balance link.
- **Doula deposit emails:** doula deposits are only logged by the webhook; Stripe's own payment
  notification tells Vio about them.

## Resources

- Stripe support: https://support.stripe.com
- Checkout docs: https://docs.stripe.com/payments/checkout
- Go-live checklist: https://docs.stripe.com/get-started/checklist/go-live.md
