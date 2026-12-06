// Card payments go through the Stripe checkout server (server/), which sends people to
// Stripe's hosted payment page. The doula deposit button and the class enrollment form
// need its URL, set at build time; without it the button is hidden and enrollment is off.

const serverUrl = (import.meta.env.VITE_CHECKOUT_SERVER_URL as string | undefined)?.replace(/\/$/, '');

// Must match the PRODUCTS keys in server/server.js
export type CheckoutItem =
  | 'hypnobirthing_class_deposit'
  | 'hypnobirthing_class_full'
  | 'hypnobirthing_class_balance'
  | 'doula_deposit';

export const isCardPaymentEnabled = !!serverUrl;

export const checkoutFormAction = `${serverUrl}/api/create-checkout-session`;

// The class enrollment form sends the registration here and gets back Stripe's payment page URL
export const classRegistrationUrl = `${serverUrl}/api/class-registration`;

// A parent's personal link to pay the class balance by card, from their deposit payment
// (the same link is in their welcome email)
export const classBalanceUrl = (depositSessionId: string) =>
  `${serverUrl}/api/class-balance/${encodeURIComponent(depositSessionId)}`;

// Card payments carry a processing fee on top of the price to cover Stripe's fee.
// The server adds it to the Stripe payment; this copy only shows the totals on the site.
// Must match CARD_FEE_RATE in server/server.js
export const CARD_FEE_RATE = 0.03;
export const CARD_FEE_PERCENT = `${CARD_FEE_RATE * 100}%`;

// Rounded to the cent the same way the server rounds it
export const withCardFee = (amount: number) => Math.round(amount * 100 * (1 + CARD_FEE_RATE)) / 100;

// "$103", "$360.50", "$1,030"
export const formatUsd = (amount: number) =>
  `$${amount.toLocaleString('en-US', {
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    maximumFractionDigits: 2
  })}`;
