import Stripe from "stripe";

/**
 * Pinned to the installed Stripe SDK default API version (`stripe@23.4.0`).
 */
export const STRIPE_API_VERSION: Stripe.LatestApiVersion = "2026-12-16.endive";

export class StripeNotConfiguredError extends Error {
  readonly status = 501 as const;
  readonly code = "STRIPE_NOT_CONFIGURED" as const;

  constructor(
    message = "Stripe billing is not configured on this server yet ($5/month per board)."
  ) {
    super(message);
    this.name = "StripeNotConfiguredError";
  }
}

export function getStripeSecretKey(): string {
  return (process.env.STRIPE_SECRET_KEY || "").trim();
}

export function getStripePriceId(): string {
  return (process.env.STRIPE_PRICE_ID || "").trim();
}

export function getStripeWebhookSecret(): string {
  return (process.env.STRIPE_WEBHOOK_SECRET || "").trim();
}

export function isStripeConfigured(): boolean {
  return Boolean(getStripeSecretKey());
}

export function isStripeCheckoutConfigured(): boolean {
  return Boolean(getStripeSecretKey() && getStripePriceId());
}

export function isStripeWebhookConfigured(): boolean {
  return Boolean(getStripeSecretKey() && getStripeWebhookSecret());
}

let cachedClient: Stripe | null = null;
let cachedSecretKey: string | null = null;

/**
 * Lazily initializes and caches the server-only Stripe SDK client.
 * Recreates automatically if `STRIPE_SECRET_KEY` changes (e.g., across tests).
 */
export function getStripeClient(): Stripe {
  const secretKey = getStripeSecretKey();
  if (!secretKey) {
    throw new StripeNotConfiguredError();
  }
  if (cachedClient && cachedSecretKey === secretKey) {
    return cachedClient;
  }
  cachedClient = new Stripe(secretKey, {
    apiVersion: STRIPE_API_VERSION,
    typescript: true,
  });
  cachedSecretKey = secretKey;
  return cachedClient;
}

export function resetStripeClientCache(): void {
  cachedClient = null;
  cachedSecretKey = null;
}
