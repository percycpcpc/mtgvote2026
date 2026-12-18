import type { Prisma } from "@prisma/client";
import type Stripe from "stripe";
import {
  PAST_DUE_GRACE_WINDOW_MS,
  invalidateDefaultBoardSeasonCache,
} from "./board-context";
import { prisma } from "./prisma";
import {
  StripeNotConfiguredError,
  getStripeClient,
  getStripePriceId,
  getStripeWebhookSecret,
} from "./stripe";

export class StripeBillingError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "StripeBillingError";
    this.status = status;
    this.code = code;
  }
}

/**
 * Minimal Stripe client surface used by billing operations so unit/integration tests
 * can inject a lightweight mocked client without requiring a live `STRIPE_SECRET_KEY`.
 */
export interface StripeClientLike {
  customers: {
    create: (params: Stripe.CustomerCreateParams) => Promise<{ id: string }>;
  };
  checkout: {
    sessions: {
      create: (
        params: Stripe.Checkout.SessionCreateParams
      ) => Promise<{ id: string; url: string | null }>;
    };
  };
  billingPortal: {
    sessions: {
      create: (
        params: Stripe.BillingPortal.SessionCreateParams
      ) => Promise<{ id: string; url: string }>;
    };
  };
  subscriptions?: {
    retrieve: (id: string) => Promise<StripeSubscriptionLike>;
  };
  webhooks: {
    constructEvent: (
      payload: string | Buffer,
      header: string | Buffer | Array<string>,
      secret: string
    ) => Stripe.Event;
  };
}

export interface StripeSubscriptionLike {
  id: string;
  customer: string | { id: string } | null;
  status: string;
  cancel_at_period_end?: boolean;
  current_period_end?: number | null;
  trial_end?: number | null;
  metadata?: Record<string, string> | null;
  items?: {
    data?: Array<{
      current_period_end?: number | null;
      price?: { id?: string | null } | null;
    }>;
  };
}

export interface StripeCheckoutSessionLike {
  id: string;
  mode?: string | null;
  payment_status?: string | null;
  customer?: string | { id: string } | null;
  subscription?: string | { id: string } | null;
  metadata?: Record<string, string> | null;
}

export interface StripeInvoiceLike {
  id: string;
  customer?: string | { id: string } | null;
  subscription?: string | { id: string } | null;
  billing_reason?: string | null;
  amount_paid?: number | null;
  period_end?: number | null;
  metadata?: Record<string, string> | null;
  subscription_details?: {
    metadata?: Record<string, string> | null;
  } | null;
  parent?: {
    subscription_details?: {
      subscription?: string | { id: string } | null;
      metadata?: Record<string, string> | null;
    } | null;
  } | null;
  lines?: {
    data?: Array<{
      period?: { end?: number | null } | null;
      pricing?: { price_details?: { price?: string | null } | null } | null;
    }>;
  };
}

function extractStripeId(ref: string | { id: string } | null | undefined): string | null {
  if (!ref) return null;
  if (typeof ref === "string") return ref.trim() || null;
  if (typeof ref === "object" && typeof ref.id === "string") {
    return ref.id.trim() || null;
  }
  return null;
}

function unixSecondsToDate(sec: number | null | undefined): Date | null {
  if (typeof sec !== "number" || !Number.isFinite(sec) || sec <= 0) return null;
  return new Date(sec * 1000);
}

function extractSubscriptionPeriodEnd(sub: StripeSubscriptionLike): Date | null {
  const itemEnd = sub.items?.data?.[0]?.current_period_end;
  if (typeof itemEnd === "number" && itemEnd > 0) {
    return new Date(itemEnd * 1000);
  }
  return unixSecondsToDate(sub.current_period_end);
}

function extractSubscriptionPriceId(sub: StripeSubscriptionLike): string | null {
  return sub.items?.data?.[0]?.price?.id ?? null;
}

function extractInvoiceSubscriptionId(invoice: StripeInvoiceLike): string | null {
  return (
    extractStripeId(invoice.subscription) ??
    extractStripeId(invoice.parent?.subscription_details?.subscription)
  );
}

function extractInvoicePeriodEnd(invoice: StripeInvoiceLike): Date | null {
  const lineEnd = invoice.lines?.data?.[0]?.period?.end;
  if (typeof lineEnd === "number" && lineEnd > 0) {
    return new Date(lineEnd * 1000);
  }
  return unixSecondsToDate(invoice.period_end);
}

function extractBoardIdFromEventObject(obj: Record<string, unknown>): string | null {
  const direct = (obj.metadata as Record<string, unknown> | undefined)?.boardId;
  if (typeof direct === "string" && direct.trim()) return direct.trim();

  const subDetails = (
    obj.subscription_details as { metadata?: Record<string, unknown> } | undefined
  )?.metadata?.boardId;
  if (typeof subDetails === "string" && subDetails.trim()) return subDetails.trim();

  const parentSubDetails = (
    obj.parent as
      | { subscription_details?: { metadata?: Record<string, unknown> } }
      | undefined
  )?.subscription_details?.metadata?.boardId;
  if (typeof parentSubDetails === "string" && parentSubDetails.trim()) {
    return parentSubDetails.trim();
  }

  return null;
}

function isUniqueConstraintError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code = (err as { code?: unknown }).code;
  return code === "P2002";
}

export interface CreateCheckoutResult {
  url: string;
  sessionId: string;
  customerId: string;
  trialIncluded: boolean;
}

/**
 * Owner-only Stripe Checkout Session creation ($5/month per board).
 * - Reuses or creates a board-isolated Stripe Customer (`metadata.boardId`, `metadata.userId`).
 * - Prevents duplicate active Stripe subscriptions.
 * - Includes `trial_period_days: 7` ONLY if the host/board has never used a trial and
 *   opening Season 1 hasn't already started one; otherwise subscribes immediately.
 */
export async function createBoardCheckoutSession(params: {
  boardId: string;
  userId: string;
  userEmail: string;
  userName?: string | null;
  baseUrl: string;
  priceId?: string;
  stripeClient?: StripeClientLike;
  now?: Date;
}): Promise<CreateCheckoutResult> {
  const priceId = (params.priceId ?? getStripePriceId()).trim();
  const stripe = params.stripeClient ?? getStripeClient();
  if (!priceId) {
    throw new StripeNotConfiguredError(
      "Stripe price ID (STRIPE_PRICE_ID) is not configured yet."
    );
  }

  const now = params.now ?? new Date();
  const board = await prisma.board.findUnique({
    where: { id: params.boardId },
    include: {
      billing: true,
      owner: { select: { id: true, trialUsedAt: true } },
      seasons: { select: { id: true, number: true, status: true, openedAt: true } },
    },
  });

  if (!board || board.disabledAt !== null || board.ownerUserId !== params.userId) {
    throw new StripeBillingError(404, "BOARD_NOT_FOUND", "Board not found.");
  }

  if (board.billing?.source === "internal") {
    throw new StripeBillingError(
      409,
      "ALREADY_INTERNAL",
      "This board is internally sponsored and does not need a Stripe subscription."
    );
  }

  // Prevent duplicate active Stripe subscriptions on the same board
  if (board.billing?.source === "stripe" && board.billing.stripeSubscriptionId) {
    const status = board.billing.effectiveStatus;
    const periodNotEnded =
      !board.billing.paidThrough || now.getTime() < board.billing.paidThrough.getTime();
    const trialNotEnded =
      !board.billing.trialEndsAt || now.getTime() < board.billing.trialEndsAt.getTime();

    if (
      (status === "active" && (!board.billing.cancelAtPeriodEnd || periodNotEnded)) ||
      (status === "trialing" && trialNotEnded)
    ) {
      throw new StripeBillingError(
        409,
        "SUBSCRIPTION_ALREADY_ACTIVE",
        "This board already has an active subscription. Use Manage Billing to update payment details or cancellation."
      );
    }

    if (status === "past_due") {
      throw new StripeBillingError(
        409,
        "SUBSCRIPTION_PAST_DUE",
        "This board has a past-due subscription. Open Manage Billing to update your payment method."
      );
    }
  }

  // Reuse or create board-scoped Stripe Customer (one customer per board isolates Portal access)
  let stripeCustomerId = board.billing?.stripeCustomerId ?? null;
  if (!stripeCustomerId) {
    const customer = await stripe.customers.create({
      email: params.userEmail,
      ...(params.userName ? { name: params.userName } : {}),
      metadata: {
        boardId: board.id,
        userId: params.userId,
        boardSlug: board.slug,
      },
    });
    stripeCustomerId = customer.id;

    await prisma.boardBilling.upsert({
      where: { boardId: board.id },
      update: {
        stripeCustomerId,
      },
      create: {
        boardId: board.id,
        source: board.billing?.source ?? "trial",
        effectiveStatus: board.billing?.effectiveStatus ?? "pending",
        stripeCustomerId,
      },
    });
  }

  // Only pass trial_period_days: 7 if host/board has NEVER used a trial AND Season 1 hasn't opened yet
  const seasonAlreadyOpened = board.seasons.some(
    (s) => s.openedAt !== null || s.status !== "DRAFT"
  );
  const trialAlreadyUsed =
    board.owner.trialUsedAt !== null ||
    board.billing?.trialEndsAt !== null ||
    board.billing?.effectiveStatus === "trialing" ||
    board.billing?.effectiveStatus === "expired" ||
    Boolean(board.billing?.stripeSubscriptionId) ||
    seasonAlreadyOpened;

  const shouldGrantTrial = !trialAlreadyUsed;
  const cleanBase = params.baseUrl.replace(/\/+$/, "");
  const boardPath = `/host/boards/${encodeURIComponent(board.id)}`;

  const checkoutSession = await stripe.checkout.sessions.create({
    mode: "subscription",
    customer: stripeCustomerId,
    line_items: [{ price: priceId, quantity: 1 }],
    metadata: {
      boardId: board.id,
      userId: params.userId,
    },
    subscription_data: {
      metadata: {
        boardId: board.id,
        userId: params.userId,
      },
      ...(shouldGrantTrial ? { trial_period_days: 7 } : {}),
    },
    success_url: `${cleanBase}${boardPath}?billing=success`,
    cancel_url: `${cleanBase}${boardPath}?billing=canceled`,
  });

  if (!checkoutSession.url) {
    throw new StripeBillingError(
      502,
      "CHECKOUT_URL_MISSING",
      "Stripe Checkout session did not return a redirect URL."
    );
  }

  return {
    url: checkoutSession.url,
    sessionId: checkoutSession.id,
    customerId: stripeCustomerId,
    trialIncluded: shouldGrantTrial,
  };
}

/**
 * Owner-only Stripe Billing Portal session creation for updating payment methods,
 * viewing invoices, or scheduling/resuming cancellation.
 */
export async function createBoardPortalSession(params: {
  boardId: string;
  userId: string;
  baseUrl: string;
  stripeClient?: StripeClientLike;
}): Promise<{ url: string }> {
  const stripe = params.stripeClient ?? getStripeClient();

  const board = await prisma.board.findUnique({
    where: { id: params.boardId },
    include: { billing: true },
  });

  if (!board || board.disabledAt !== null || board.ownerUserId !== params.userId) {
    throw new StripeBillingError(404, "BOARD_NOT_FOUND", "Board not found.");
  }

  const stripeCustomerId = board.billing?.stripeCustomerId;
  if (!stripeCustomerId) {
    throw new StripeBillingError(
      400,
      "NO_BILLING_CUSTOMER",
      "No Stripe customer exists for this board yet. Upgrade to Pro first."
    );
  }

  const cleanBase = params.baseUrl.replace(/\/+$/, "");
  const returnUrl = `${cleanBase}/host/boards/${encodeURIComponent(board.id)}`;

  const portalSession = await stripe.billingPortal.sessions.create({
    customer: stripeCustomerId,
    return_url: returnUrl,
  });

  return { url: portalSession.url };
}

export interface WebhookProcessResult {
  received: true;
  eventId: string;
  eventType: string;
  duplicate: boolean;
  ignored: boolean;
  ignoreReason?: string;
  boardId: string | null;
}

async function resolveBoardIdForEvent(
  event: Stripe.Event
): Promise<{
  boardId: string | null;
  customerId: string | null;
  subscriptionId: string | null;
}> {
  const obj = (event.data?.object ?? {}) as unknown as Record<string, unknown>;
  let boardId = extractBoardIdFromEventObject(obj);
  const customerId = extractStripeId(obj.customer as string | { id: string } | null);

  let subscriptionId: string | null = null;
  if (event.type.startsWith("customer.subscription.")) {
    subscriptionId = typeof obj.id === "string" ? obj.id : null;
  } else if (event.type.startsWith("invoice.")) {
    subscriptionId = extractInvoiceSubscriptionId(obj as unknown as StripeInvoiceLike);
  } else if (event.type === "checkout.session.completed") {
    subscriptionId = extractStripeId(obj.subscription as string | { id: string } | null);
  }

  if (!boardId && subscriptionId) {
    const bySub = await prisma.boardBilling.findUnique({
      where: { stripeSubscriptionId: subscriptionId },
      select: { boardId: true },
    });
    boardId = bySub?.boardId ?? null;
  }

  if (!boardId && customerId) {
    const byCust = await prisma.boardBilling.findUnique({
      where: { stripeCustomerId: customerId },
      select: { boardId: true },
    });
    boardId = byCust?.boardId ?? null;
  }

  return { boardId, customerId, subscriptionId };
}

function shouldIgnoreStaleOrOldSub(params: {
  billing: {
    source: string;
    effectiveStatus: string;
    stripeSubscriptionId: string | null;
    lastSyncedAt: Date | null;
  };
  eventCreatedAt: Date;
  incomingSubId: string | null;
  isReplacementActivation: boolean;
}): string | null {
  const { billing, eventCreatedAt, incomingSubId, isReplacementActivation } = params;

  if (billing.source === "internal") {
    return "internal_board";
  }

  // Strict out-of-order stale event guard (comparing Stripe Unix timestamps when already Stripe-synced)
  if (
    billing.source === "stripe" &&
    billing.lastSyncedAt &&
    eventCreatedAt.getTime() < billing.lastSyncedAt.getTime()
  ) {
    return "stale_out_of_order_event";
  }

  // Ignore events belonging to a replaced/older subscription after a board reactivated on a new one
  if (
    billing.source === "stripe" &&
    billing.stripeSubscriptionId &&
    incomingSubId &&
    billing.stripeSubscriptionId !== incomingSubId
  ) {
    if (!isReplacementActivation) {
      return "superseded_subscription";
    }
    if (billing.effectiveStatus === "active" && billing.lastSyncedAt && eventCreatedAt.getTime() <= billing.lastSyncedAt.getTime()) {
      return "superseded_subscription";
    }
  }

  return null;
}

function mapSubscriptionStatusToUpdate(params: {
  sub: StripeSubscriptionLike;
  billing: {
    source: string;
    effectiveStatus: string;
    trialEndsAt: Date | null;
    paidThrough: Date | null;
    firstFailedAt: Date | null;
    graceEndsAt: Date | null;
  };
  customerId: string | null;
  eventCreatedAt: Date;
  now: Date;
}): {
  data: Prisma.BoardBillingUpdateInput;
  markUserTrialUsed: boolean;
} {
  const { sub, billing, customerId, eventCreatedAt, now } = params;
  const periodEnd = extractSubscriptionPeriodEnd(sub);
  const priceId = extractSubscriptionPriceId(sub);
  const cancelAtPeriodEnd = Boolean(sub.cancel_at_period_end);

  const base: Prisma.BoardBillingUpdateInput = {
    source: "stripe",
    ...(customerId ? { stripeCustomerId: customerId } : {}),
    stripeSubscriptionId: sub.id,
    ...(priceId ? { priceId } : {}),
    rawStatus: sub.status,
    cancelAtPeriodEnd,
    lastSyncedAt: eventCreatedAt,
  };

  if (sub.status === "active") {
    return {
      data: {
        ...base,
        effectiveStatus: "active",
        paidThrough: periodEnd ?? billing.paidThrough,
        firstFailedAt: null,
        graceEndsAt: null,
      },
      markUserTrialUsed: false,
    };
  }

  if (sub.status === "trialing") {
    const trialEndsAt = unixSecondsToDate(sub.trial_end) ?? billing.trialEndsAt;
    return {
      data: {
        ...base,
        effectiveStatus: "trialing",
        trialEndsAt,
        paidThrough: periodEnd ?? trialEndsAt ?? billing.paidThrough,
        firstFailedAt: null,
        graceEndsAt: null,
      },
      markUserTrialUsed: true,
    };
  }

  if (sub.status === "past_due") {
    // Preserve the initial failure timestamp & 72h grace window — never extend grace on retries
    const hadPaidCoverage =
      billing.source === "stripe" &&
      (billing.effectiveStatus === "active" ||
        billing.effectiveStatus === "past_due" ||
        billing.paidThrough !== null);

    const firstFailedAt = hadPaidCoverage ? (billing.firstFailedAt ?? now) : null;
    const graceEndsAt =
      hadPaidCoverage && firstFailedAt
        ? (billing.graceEndsAt ?? new Date(firstFailedAt.getTime() + PAST_DUE_GRACE_WINDOW_MS))
        : null;

    return {
      data: {
        ...base,
        effectiveStatus: "past_due",
        paidThrough: periodEnd ?? billing.paidThrough,
        firstFailedAt,
        graceEndsAt,
      },
      markUserTrialUsed: false,
    };
  }

  if (
    sub.status === "canceled" ||
    sub.status === "unpaid" ||
    sub.status === "incomplete_expired"
  ) {
    return {
      data: {
        ...base,
        effectiveStatus: "canceled",
        paidThrough: periodEnd ?? billing.paidThrough,
      },
      markUserTrialUsed: false,
    };
  }

  // incomplete / paused: never grant active privileges; retain unexpired local trial if applicable
  const hasUnexpiredTrial =
    billing.source === "trial" &&
    billing.effectiveStatus === "trialing" &&
    billing.trialEndsAt !== null &&
    billing.trialEndsAt.getTime() > now.getTime();

  return {
    data: {
      ...base,
      source: hasUnexpiredTrial ? "trial" : "stripe",
      effectiveStatus: hasUnexpiredTrial ? "trialing" : "canceled",
      paidThrough: periodEnd ?? billing.paidThrough,
    },
    markUserTrialUsed: false,
  };
}

/**
 * Processes an already signature-verified Stripe event with strict idempotency
 * (`StripeEvent` table), retry tracking, per-board serialization, and out-of-order protection.
 */
export async function handleVerifiedStripeEvent(
  event: Stripe.Event,
  options?: {
    stripeClient?: StripeClientLike;
    now?: Date;
  }
): Promise<WebhookProcessResult> {
  const now = options?.now ?? new Date();
  const eventCreatedAt = unixSecondsToDate(event.created) ?? now;

  // 1. Idempotency check
  const existingEvent = await prisma.stripeEvent.findUnique({
    where: { id: event.id },
  });

  if (existingEvent && existingEvent.status === "processed") {
    return {
      received: true,
      eventId: event.id,
      eventType: event.type,
      duplicate: true,
      ignored: false,
      boardId: existingEvent.boardId,
    };
  }

  const resolved = await resolveBoardIdForEvent(event);
  let boardId = resolved.boardId ?? existingEvent?.boardId ?? null;

  if (!existingEvent) {
    try {
      await prisma.stripeEvent.create({
        data: {
          id: event.id,
          boardId,
          type: event.type,
          status: "received",
          payload: event as unknown as Prisma.InputJsonValue,
          attempts: 1,
        },
      });
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        const raced = await prisma.stripeEvent.findUnique({
          where: { id: event.id },
        });
        if (raced?.status === "processed") {
          return {
            received: true,
            eventId: event.id,
            eventType: event.type,
            duplicate: true,
            ignored: false,
            boardId: raced.boardId,
          };
        }
        await prisma.stripeEvent.update({
          where: { id: event.id },
          data: {
            attempts: { increment: 1 },
            status: "received",
            ...(boardId ? { boardId } : {}),
          },
        });
      } else {
        throw err;
      }
    }
  } else {
    await prisma.stripeEvent.update({
      where: { id: event.id },
      data: {
        attempts: { increment: 1 },
        status: "received",
        ...(boardId ? { boardId } : {}),
      },
    });
  }

  try {
    let ignored = false;
    let ignoreReason: string | undefined;
    let touchedDefaultBoard = false;

    const handledTypes = new Set([
      "checkout.session.completed",
      "customer.subscription.created",
      "customer.subscription.updated",
      "customer.subscription.deleted",
      "invoice.paid",
      "invoice.payment_failed",
    ]);

    if (!handledTypes.has(event.type)) {
      ignored = true;
      ignoreReason = "unhandled_event_type";
    } else if (!boardId) {
      ignored = true;
      ignoreReason = "board_not_found";
    } else {
      // Optional fresh subscription lookup for checkout.session.completed
      let retrievedSub: StripeSubscriptionLike | null = null;
      if (
        event.type === "checkout.session.completed" &&
        resolved.subscriptionId &&
        typeof options?.stripeClient?.subscriptions?.retrieve === "function"
      ) {
        try {
          retrievedSub = await options.stripeClient.subscriptions.retrieve(
            resolved.subscriptionId
          );
        } catch (retrieveErr) {
          console.warn(
            `[stripe-webhook] Could not retrieve subscription ${resolved.subscriptionId}:`,
            retrieveErr
          );
        }
      }

      const txOutcome = await prisma.$transaction(async (tx) => {
        if (typeof tx.$queryRaw === "function") {
          await tx.$queryRaw`SELECT "boardId" FROM "BoardBilling" WHERE "boardId" = ${boardId} FOR UPDATE`;
        }

        const board = await tx.board.findUnique({
          where: { id: boardId! },
          include: { billing: true },
        });

        if (!board) {
          return { ignored: true, ignoreReason: "board_not_found", isDefault: false };
        }

        const billing =
          board.billing ??
          (await tx.boardBilling.create({
            data: {
              boardId: board.id,
              source: "trial",
              effectiveStatus: "pending",
            },
          }));

        if (event.type === "checkout.session.completed") {
          const session = event.data.object as unknown as StripeCheckoutSessionLike;
          if (session.mode && session.mode !== "subscription") {
            return { ignored: true, ignoreReason: "non_subscription_checkout", isDefault: false };
          }

          const customerId = extractStripeId(session.customer) ?? resolved.customerId;
          const subId = extractStripeId(session.subscription) ?? resolved.subscriptionId;

          if (retrievedSub) {
            const isActivation =
              retrievedSub.status === "active" || retrievedSub.status === "trialing";
            const staleReason = shouldIgnoreStaleOrOldSub({
              billing,
              eventCreatedAt,
              incomingSubId: retrievedSub.id,
              isReplacementActivation: isActivation,
            });
            if (staleReason) {
              return { ignored: true, ignoreReason: staleReason, isDefault: false };
            }

            const mapped = mapSubscriptionStatusToUpdate({
              sub: retrievedSub,
              billing,
              customerId,
              eventCreatedAt,
              now,
            });
            await tx.boardBilling.update({
              where: { boardId: board.id },
              data: mapped.data,
            });
            if (mapped.markUserTrialUsed && typeof tx.user?.updateMany === "function") {
              await tx.user.updateMany({
                where: { id: board.ownerUserId, trialUsedAt: null },
                data: { trialUsedAt: now },
              });
            }
            return { ignored: false, isDefault: board.isDefault };
          }

          const paymentStatus = session.payment_status ?? "";
          const isPaid = paymentStatus === "paid";
          const isNoPaymentRequired = paymentStatus === "no_payment_required";

          const staleReason = shouldIgnoreStaleOrOldSub({
            billing,
            eventCreatedAt,
            incomingSubId: subId,
            isReplacementActivation: isPaid || isNoPaymentRequired,
          });
          if (staleReason) {
            return { ignored: true, ignoreReason: staleReason, isDefault: false };
          }

          if (isPaid) {
            await tx.boardBilling.update({
              where: { boardId: board.id },
              data: {
                source: "stripe",
                ...(customerId ? { stripeCustomerId: customerId } : {}),
                ...(subId ? { stripeSubscriptionId: subId } : {}),
                rawStatus: "active",
                effectiveStatus: "active",
                cancelAtPeriodEnd: false,
                firstFailedAt: null,
                graceEndsAt: null,
                lastSyncedAt: eventCreatedAt,
              },
            });
          } else if (isNoPaymentRequired) {
            await tx.boardBilling.update({
              where: { boardId: board.id },
              data: {
                source: "stripe",
                ...(customerId ? { stripeCustomerId: customerId } : {}),
                ...(subId ? { stripeSubscriptionId: subId } : {}),
                rawStatus: "trialing",
                effectiveStatus: "trialing",
                trialEndsAt:
                  billing.trialEndsAt ?? new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
                firstFailedAt: null,
                graceEndsAt: null,
                lastSyncedAt: eventCreatedAt,
              },
            });
            if (typeof tx.user?.updateMany === "function") {
              await tx.user.updateMany({
                where: { id: board.ownerUserId, trialUsedAt: null },
                data: { trialUsedAt: now },
              });
            }
          } else if (customerId || subId) {
            // Unpaid / awaiting 3DS: record customer/subscription IDs without unlocking
            await tx.boardBilling.update({
              where: { boardId: board.id },
              data: {
                ...(customerId ? { stripeCustomerId: customerId } : {}),
                ...(subId ? { stripeSubscriptionId: subId } : {}),
                rawStatus: "incomplete",
              },
            });
          }

          return { ignored: false, isDefault: board.isDefault };
        }

        if (
          event.type === "customer.subscription.created" ||
          event.type === "customer.subscription.updated"
        ) {
          const sub = event.data.object as unknown as StripeSubscriptionLike;
          const customerId = extractStripeId(sub.customer) ?? resolved.customerId;
          const isActivation = sub.status === "active" || sub.status === "trialing";
          const staleReason = shouldIgnoreStaleOrOldSub({
            billing,
            eventCreatedAt,
            incomingSubId: sub.id,
            isReplacementActivation: isActivation,
          });
          if (staleReason) {
            return { ignored: true, ignoreReason: staleReason, isDefault: false };
          }

          const mapped = mapSubscriptionStatusToUpdate({
            sub,
            billing,
            customerId,
            eventCreatedAt,
            now,
          });
          await tx.boardBilling.update({
            where: { boardId: board.id },
            data: mapped.data,
          });
          if (mapped.markUserTrialUsed && typeof tx.user?.updateMany === "function") {
            await tx.user.updateMany({
              where: { id: board.ownerUserId, trialUsedAt: null },
              data: { trialUsedAt: now },
            });
          }
          return { ignored: false, isDefault: board.isDefault };
        }

        if (event.type === "customer.subscription.deleted") {
          const sub = event.data.object as unknown as StripeSubscriptionLike;
          const customerId = extractStripeId(sub.customer) ?? resolved.customerId;
          const staleReason = shouldIgnoreStaleOrOldSub({
            billing,
            eventCreatedAt,
            incomingSubId: sub.id,
            isReplacementActivation: false,
          });
          if (staleReason) {
            return { ignored: true, ignoreReason: staleReason, isDefault: false };
          }

          const periodEnd = extractSubscriptionPeriodEnd(sub);
          await tx.boardBilling.update({
            where: { boardId: board.id },
            data: {
              source: "stripe",
              ...(customerId ? { stripeCustomerId: customerId } : {}),
              stripeSubscriptionId: sub.id,
              rawStatus: "canceled",
              effectiveStatus: "canceled",
              cancelAtPeriodEnd: false,
              paidThrough: periodEnd ?? billing.paidThrough,
              lastSyncedAt: eventCreatedAt,
            },
          });
          return { ignored: false, isDefault: board.isDefault };
        }

        if (event.type === "invoice.paid") {
          const invoice = event.data.object as unknown as StripeInvoiceLike;
          const customerId = extractStripeId(invoice.customer) ?? resolved.customerId;
          const subId = extractInvoiceSubscriptionId(invoice) ?? resolved.subscriptionId;
          const staleReason = shouldIgnoreStaleOrOldSub({
            billing,
            eventCreatedAt,
            incomingSubId: subId,
            isReplacementActivation: true,
          });
          if (staleReason) {
            return { ignored: true, ignoreReason: staleReason, isDefault: false };
          }

          const periodEnd = extractInvoicePeriodEnd(invoice);
          const isZeroTrialInvoice =
            (invoice.amount_paid ?? 0) === 0 &&
            invoice.billing_reason === "subscription_create" &&
            billing.rawStatus === "trialing" &&
            billing.trialEndsAt !== null &&
            billing.trialEndsAt.getTime() > now.getTime();

          if (isZeroTrialInvoice) {
            await tx.boardBilling.update({
              where: { boardId: board.id },
              data: {
                source: "stripe",
                ...(customerId ? { stripeCustomerId: customerId } : {}),
                ...(subId ? { stripeSubscriptionId: subId } : {}),
                paidThrough: periodEnd ?? billing.paidThrough,
                lastSyncedAt: eventCreatedAt,
              },
            });
            return { ignored: false, isDefault: board.isDefault };
          }

          await tx.boardBilling.update({
            where: { boardId: board.id },
            data: {
              source: "stripe",
              ...(customerId ? { stripeCustomerId: customerId } : {}),
              ...(subId ? { stripeSubscriptionId: subId } : {}),
              rawStatus: "active",
              effectiveStatus: "active",
              paidThrough: periodEnd ?? billing.paidThrough,
              firstFailedAt: null,
              graceEndsAt: null,
              lastSyncedAt: eventCreatedAt,
            },
          });
          return { ignored: false, isDefault: board.isDefault };
        }

        if (event.type === "invoice.payment_failed") {
          const invoice = event.data.object as unknown as StripeInvoiceLike;
          const customerId = extractStripeId(invoice.customer) ?? resolved.customerId;
          const subId = extractInvoiceSubscriptionId(invoice) ?? resolved.subscriptionId;
          const staleReason = shouldIgnoreStaleOrOldSub({
            billing,
            eventCreatedAt,
            incomingSubId: subId,
            isReplacementActivation: false,
          });
          if (staleReason) {
            return { ignored: true, ignoreReason: staleReason, isDefault: false };
          }

          const isInitialNonpayment =
            invoice.billing_reason === "subscription_create" &&
            billing.effectiveStatus !== "active" &&
            billing.effectiveStatus !== "past_due";

          if (isInitialNonpayment) {
            const keepTrial =
              billing.source === "trial" &&
              billing.effectiveStatus === "trialing" &&
              billing.trialEndsAt !== null &&
              billing.trialEndsAt.getTime() > now.getTime();

            await tx.boardBilling.update({
              where: { boardId: board.id },
              data: {
                source: keepTrial ? "trial" : "stripe",
                ...(customerId ? { stripeCustomerId: customerId } : {}),
                ...(subId ? { stripeSubscriptionId: subId } : {}),
                rawStatus: "past_due",
                effectiveStatus: keepTrial ? "trialing" : "past_due",
                firstFailedAt: null,
                graceEndsAt: null,
                lastSyncedAt: eventCreatedAt,
              },
            });
            return { ignored: false, isDefault: board.isDefault };
          }

          // Renewal failure: start one 72h grace window from first failure, never extend on retries
          const firstFailedAt = billing.firstFailedAt ?? now;
          const graceEndsAt =
            billing.graceEndsAt ??
            new Date(firstFailedAt.getTime() + PAST_DUE_GRACE_WINDOW_MS);

          await tx.boardBilling.update({
            where: { boardId: board.id },
            data: {
              source: "stripe",
              ...(customerId ? { stripeCustomerId: customerId } : {}),
              ...(subId ? { stripeSubscriptionId: subId } : {}),
              rawStatus: "past_due",
              effectiveStatus: "past_due",
              firstFailedAt,
              graceEndsAt,
              lastSyncedAt: eventCreatedAt,
            },
          });
          return { ignored: false, isDefault: board.isDefault };
        }

        return { ignored: true, ignoreReason: "unhandled_event_type", isDefault: false };
      });

      ignored = txOutcome.ignored;
      ignoreReason = txOutcome.ignoreReason;
      touchedDefaultBoard = txOutcome.isDefault;
    }

    await prisma.stripeEvent.update({
      where: { id: event.id },
      data: {
        status: "processed",
        processedAt: now,
        lastError: null,
        ...(boardId ? { boardId } : {}),
      },
    });

    if (touchedDefaultBoard) {
      invalidateDefaultBoardSeasonCache();
    }

    return {
      received: true,
      eventId: event.id,
      eventType: event.type,
      duplicate: false,
      ignored,
      ...(ignoreReason ? { ignoreReason } : {}),
      boardId,
    };
  } catch (err) {
    const message =
      err instanceof Error ? err.message.slice(0, 1000) : String(err).slice(0, 1000);
    try {
      await prisma.stripeEvent.update({
        where: { id: event.id },
        data: {
          status: "failed",
          lastError: message,
        },
      });
    } catch {
      // ignore secondary error while recording failure state
    }
    throw err;
  }
}

/**
 * Verifies the raw Stripe webhook payload signature and reconciles the event idempotently.
 */
export async function verifyAndHandleStripeWebhook(params: {
  rawBody: string;
  signature: string | null;
  webhookSecret?: string;
  stripeClient?: StripeClientLike;
  now?: Date;
}): Promise<WebhookProcessResult> {
  const secret = (params.webhookSecret ?? getStripeWebhookSecret()).trim();
  const stripe = params.stripeClient ?? getStripeClient();
  if (!secret) {
    throw new StripeNotConfiguredError(
      "Stripe webhook secret (STRIPE_WEBHOOK_SECRET) is not configured."
    );
  }
  if (!params.signature || !params.signature.trim()) {
    throw new StripeBillingError(
      400,
      "MISSING_STRIPE_SIGNATURE",
      "Missing Stripe-Signature header."
    );
  }

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(
      params.rawBody,
      params.signature.trim(),
      secret
    );
  } catch (err) {
    throw new StripeBillingError(
      400,
      "INVALID_STRIPE_SIGNATURE",
      err instanceof Error ? err.message : "Invalid Stripe webhook signature."
    );
  }

  return handleVerifiedStripeEvent(event, {
    stripeClient: stripe,
    now: params.now,
  });
}
