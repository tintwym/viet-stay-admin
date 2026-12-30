/** Stripe is the only payment method for now. Set to true to bring back MMQR, bank transfer, cash, and the other methods. */
export const MANUAL_PAYMENTS: boolean = false;
export const DEFAULT_METHOD = MANUAL_PAYMENTS ? "bank" : "card";
