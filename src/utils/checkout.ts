// "Pay by card" buttons post to the Stripe checkout server (server/), which redirects to
// Stripe's hosted payment page. They stay hidden until the server URL is set at build time.

const serverUrl: string | undefined = import.meta.env.VITE_CHECKOUT_SERVER_URL;

// Must match the PRODUCTS keys in server/server.js
export type CheckoutItem = 'hypnobirthing_class_deposit' | 'hypnobirthing_class_full' | 'doula_deposit';

export const isCardPaymentEnabled = !!serverUrl;

export const checkoutFormAction = `${serverUrl?.replace(/\/$/, '')}/api/create-checkout-session`;

// Card payments carry a processing fee on top of the price to cover Stripe's fee.
// The server adds it to the Stripe payment; this copy only shows the total on the buttons.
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
