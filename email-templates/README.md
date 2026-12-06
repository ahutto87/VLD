# EmailJS templates: HypnoBirthing® group class

Parents enroll on `/hypnobirthing-class` by paying the $100 deposit or the full
$350 by card. Once Stripe confirms the payment, the checkout server
([server/server.js](../server/server.js)) sends two emails through EmailJS
(service `service_kd7nnoj`):

| Template ID | Sent to | Purpose | File |
|---|---|---|---|
| `class_signup_template` | Vio | New paid registration: amount paid, balance to watch for, registration details | `class-registration.html` |
| `class_welcome_template` | Registrant | "You're in" confirmation: class details, payment received, Zelle/Venmo or a card button for any balance, materials note | `class-welcome.html` |

A balance paid by card through the button sends no EmailJS email; it shows in
Stripe as "HypnoBirthing® class balance: <name>".

Nothing is sent for someone who fills in the form but doesn't pay.

**The server needs EmailJS's private key to send these.**

1. In EmailJS → **Account → Security → API settings**, choose **Hybrid** and
   tick **Require Private Key for server-side requests**. Hybrid keeps the
   website's contact forms working (they send from the browser with the public
   key) while allowing the server to send. Don't choose **Server-side**: it
   requires the private key for every request and would break those forms.
2. Copy the **Private Key** from Account → General (API keys) into the checkout
   server's `EMAILJS_PRIVATE_KEY` environment variable (on Render: Environment).

If the private key is missing or wrong, Vio's email fails, the webhook answers
Stripe with an error, and Stripe retries it for up to 3 days. The failure shows
in the server logs and under the webhook's event deliveries in Stripe.

These bring the account to 5 templates. The EmailJS Free plan allows 2 and
Personal allows 6.

## Setup

In the [EmailJS dashboard](https://dashboard.emailjs.com) → Email Templates →
Create New Template, then for each template:

1. In **Settings**, set the Template ID exactly as shown below. (EmailJS caps
   Template IDs at 24 characters.)
2. In **Content**, fill in the fields below.
3. For the body, copy the file's code straight to the clipboard from Terminal
   (from the project folder):

   ```bash
   pbcopy < email-templates/class-registration.html
   ```

   Don't copy from a text editor or browser tab. Those can show the rendered
   page instead of the code (macOS TextEdit does this with `.html` files).
4. In EmailJS, click **Edit Content → Code Editor**, select everything already
   in the editor, and paste. Pasting HTML into the regular text editor shows
   the raw code in the email instead of the design.

The Code Editor preview of the welcome template shows the Spanish and English
versions stacked, with `{{#is_spanish}}` markers between them. That's expected,
because each email sent contains only one of them. Use **Test It** to see a
real email.

### `class_signup_template` (to Vio)

| Field | Value |
|---|---|
| Subject | `Paid class registration: {{student_name}} ({{amount_paid}} {{payment_label}})` |
| To Email | `violadoula@gmail.com` |
| From Name | `Vio La Doula Website` |
| Reply To | `{{student_email}}` |
| Content | `class-registration.html` |

Reply To is the registrant, so Vio can hit Reply to send them the Zoom link.
The email links to the payment in the Stripe Dashboard.

### `class_welcome_template` (to the registrant)

| Field | Value |
|---|---|
| Subject | `{{subject}}` |
| To Email | `{{to_email}}` |
| From Name | `Vio La Doula` |
| Reply To | `violadoula@gmail.com` |
| Content | `class-welcome.html` |

The template holds both languages. The server sends `is_spanish` (`true` or
`false`), which picks the Spanish or English half, and `paid_in_full`, which
picks the "paid in full" or "deposit + balance" payment box. In the deposit box,
`balance_url` (the parent's personal link) and `balance_card_total` ($257.50)
make the **Pay the balance by card** button; the button is left out when
`balance_url` is empty. In the dashboard's
"Test It" form, leave a flag empty for false, or enter any text for true.

## Things to know

- **Payment details live in the welcome template itself.** The Zelle address
  and Venmo handle/link are typed into `class-welcome.html` rather than sent as
  variables, so no request to EmailJS can point balances somewhere else. If they
  change, update `class-welcome.html` (and re-paste it into EmailJS) **and**
  `src/utils/hypnobirthingClass.ts`.
- **Where the wording comes from:** class dates, time, fee, deposit, balance,
  the materials note, and the welcome subject come from the site
  (`src/utils/hypnobirthingClass.ts` and `hb_class.email.welcome_subject` in
  the locale files), in the parent's language. The form passes them to the
  server with the payment, and they're stored on the Stripe payment.
  `amount_paid` is what Stripe actually charged.
- **New cohort:** update `src/utils/hypnobirthingClass.ts` (dates, first class
  start time, fee, deposit, materials note) and the dates in the
  `hypnobirthing-class` entry of `src/utils/seo.ts`. The templates don't need
  to change.
- **Security:** in EmailJS → Account → Security, you can restrict browser
  requests to the `violadoula.com` domain if the plan allows it. This keeps
  other websites from using the public key. If the class emails then stop
  arriving, check that the restriction doesn't also block the server.
- Body text uses a deeper brown (`#7A4526`) than the site's terracotta so
  payment instructions stay readable in email clients; headings and accents
  use the brand terracotta (`#D17D44`).
