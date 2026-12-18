import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import Stripe from "stripe";

interface MockUser {
  id: string;
  email: string;
  name: string | null;
  trialUsedAt: Date | null;
}

interface MockBoard {
  id: string;
  slug: string;
  name: string;
  ownerUserId: string;
  isDefault: boolean;
  disabledAt: Date | null;
  visibility: string;
  joinMode: string;
  createdAt: Date;
  updatedAt: Date;
}

interface MockBilling {
  boardId: string;
  source: string;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  priceId: string | null;
  rawStatus: string | null;
  effectiveStatus: string;
  trialEndsAt: Date | null;
  paidThrough: Date | null;
  cancelAtPeriodEnd: boolean;
  firstFailedAt: Date | null;
  graceEndsAt: Date | null;
  lastSyncedAt: Date | null;
}

interface MockSeason {
  id: string;
  boardId: string;
  number: number;
  title: string;
  status: string;
  openedAt: Date | null;
  closedAt: Date | null;
  rulesVersion: number;
  revision: number;
  createdAt: Date;
  updatedAt: Date;
}

interface MockStripeEvent {
  id: string;
  boardId: string | null;
  type: string;
  status: string;
  payload: unknown;
  attempts: number;
  lastError: string | null;
  createdAt: Date;
  processedAt: Date | null;
}

const db = vi.hoisted(() => ({
  users: [] as MockUser[],
  boards: [] as MockBoard[],
  billings: [] as MockBilling[],
  seasons: [] as MockSeason[],
  members: [] as Array<{ id: string; boardId: string; name: string; color: string; retiredAt: Date | null; createdAt: Date }>,
  seasonMembers: [] as Array<{ boardId: string; seasonId: string; memberId: string; displayName: string; color: string; status: string; createdAt: Date }>,
  awards: [] as Array<{ id: string; boardId: string; seasonId: string; title: string; citation: string; sortOrder: number; templateKey: string | null; artKey: number | null; createdAt: Date }>,
  entries: [] as Array<{
    id: string;
    boardId: string;
    seasonId: string;
    scryfallId: string;
    commanderName: string;
    imageUrl: string;
    artCropUrl: string;
    displayImageUrl: string | null;
    artRefreshedAt: Date | null;
    setCode: string;
    colors: string[];
    deckName: string;
    tagline: string;
    ownerId: string;
    submittedById: string;
    isDemo: boolean;
    hiddenAt: Date | null;
    createdAt: Date;
  }>,
  ballots: [] as Array<{ id: string; boardId: string; seasonId: string; awardId: string; entryId: string; memberId: string; rank: number }>,
  upvotes: [] as Array<{ id: string; boardId: string; seasonId: string; awardId: string; entryId: string; memberId: string }>,
  seasonResults: [] as Array<{ id: string; boardId: string; seasonId: string; version: number; snapshotJson: unknown; closedByUserId: string | null }>,
  awardWinners: [] as Array<{ id: string; boardId: string; seasonId: string; awardId: string | null; entryId: string | null; ownerMemberId: string | null; awardTitle: string; entryCommanderName: string; deckName: string; totalScore: number; templateKey: string | null }>,
  stripeEvents: [] as MockStripeEvent[],
  failNextBillingUpdate: false,
}));

const prismaMock = vi.hoisted(() => {
  const client = {
    $queryRaw: vi.fn(async () => [{ ok: 1 }]),
    user: {
      updateMany: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string; trialUsedAt: null };
          data: { trialUsedAt: Date };
        }) => {
          let count = 0;
          for (const u of db.users) {
            if (u.id === where.id && u.trialUsedAt === null) {
              u.trialUsedAt = data.trialUsedAt;
              count += 1;
            }
          }
          return { count };
        }
      ),
    },
    board: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        const b = db.boards.find((item) => item.id === where.id);
        if (!b) return null;
        return {
          ...b,
          billing: db.billings.find((bl) => bl.boardId === b.id) ?? null,
          owner: db.users.find((u) => u.id === b.ownerUserId)!,
          seasons: db.seasons.filter((s) => s.boardId === b.id),
        };
      }),
    },
    boardBilling: {
      findUnique: vi.fn(
        async ({
          where,
        }: {
          where: {
            boardId?: string;
            stripeCustomerId?: string;
            stripeSubscriptionId?: string;
          };
        }) => {
          return (
            db.billings.find(
              (bl) =>
                (where.boardId && bl.boardId === where.boardId) ||
                (where.stripeCustomerId && bl.stripeCustomerId === where.stripeCustomerId) ||
                (where.stripeSubscriptionId &&
                  bl.stripeSubscriptionId === where.stripeSubscriptionId)
            ) ?? null
          );
        }
      ),
      create: vi.fn(async ({ data }: { data: Partial<MockBilling> & { boardId: string; source: string; effectiveStatus: string } }) => {
        const row: MockBilling = {
          stripeCustomerId: null,
          stripeSubscriptionId: null,
          priceId: null,
          rawStatus: null,
          trialEndsAt: null,
          paidThrough: null,
          cancelAtPeriodEnd: false,
          firstFailedAt: null,
          graceEndsAt: null,
          lastSyncedAt: null,
          ...data,
        };
        db.billings.push(row);
        return row;
      }),
      upsert: vi.fn(
        async ({
          where,
          update,
          create,
        }: {
          where: { boardId: string };
          update: Partial<MockBilling>;
          create: Partial<MockBilling> & { boardId: string; source: string; effectiveStatus: string };
        }) => {
          const existing = db.billings.find((b) => b.boardId === where.boardId);
          if (existing) {
            Object.assign(existing, update);
            return existing;
          }
          const created: MockBilling = {
            stripeCustomerId: null,
            stripeSubscriptionId: null,
            priceId: null,
            rawStatus: null,
            trialEndsAt: null,
            paidThrough: null,
            cancelAtPeriodEnd: false,
            firstFailedAt: null,
            graceEndsAt: null,
            lastSyncedAt: null,
            ...create,
          };
          db.billings.push(created);
          return created;
        }
      ),
      update: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { boardId: string };
          data: Partial<MockBilling>;
        }) => {
          if (db.failNextBillingUpdate) {
            db.failNextBillingUpdate = false;
            throw new Error("Simulated transient DB timeout");
          }
          const existing = db.billings.find((b) => b.boardId === where.boardId)!;
          Object.assign(existing, data);
          return existing;
        }
      ),
    },
    stripeEvent: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        return db.stripeEvents.find((e) => e.id === where.id) ?? null;
      }),
      create: vi.fn(async ({ data }: { data: Omit<MockStripeEvent, "createdAt" | "processedAt" | "lastError"> }) => {
        const row: MockStripeEvent = {
          ...data,
          lastError: null,
          createdAt: new Date(),
          processedAt: null,
        };
        db.stripeEvents.push(row);
        return row;
      }),
      update: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: {
            status?: string;
            processedAt?: Date | null;
            lastError?: string | null;
            boardId?: string | null;
            attempts?: { increment: number };
          };
        }) => {
          const row = db.stripeEvents.find((e) => e.id === where.id)!;
          if (data.status !== undefined) row.status = data.status;
          if (data.processedAt !== undefined) row.processedAt = data.processedAt;
          if (data.lastError !== undefined) row.lastError = data.lastError;
          if (data.boardId !== undefined) row.boardId = data.boardId;
          if (data.attempts?.increment) row.attempts += data.attempts.increment;
          return row;
        }
      ),
    },
    season: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
        db.seasons.find((s) => s.id === where.id) ?? null
      ),
      update: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: { status?: string; openedAt?: Date; closedAt?: Date; revision?: { increment: number } };
        }) => {
          const s = db.seasons.find((item) => item.id === where.id)!;
          if (data.status !== undefined) s.status = data.status;
          if (data.openedAt !== undefined) s.openedAt = data.openedAt;
          if (data.closedAt !== undefined) s.closedAt = data.closedAt;
          if (data.revision?.increment) s.revision += data.revision.increment;
          return s;
        }
      ),
    },
    member: {
      findMany: vi.fn(async ({ where }: { where: { boardId: string; retiredAt?: null } }) =>
        db.members.filter(
          (m) => m.boardId === where.boardId && (where.retiredAt === null ? m.retiredAt === null : true)
        )
      ),
      count: vi.fn(async ({ where }: { where: { boardId: string; retiredAt?: null } }) =>
        db.members.filter(
          (m) => m.boardId === where.boardId && (where.retiredAt === null ? m.retiredAt === null : true)
        ).length
      ),
    },
    seasonMember: {
      findMany: vi.fn(async ({ where }: { where: { boardId: string; seasonId: string } }) =>
        db.seasonMembers.filter((sm) => sm.boardId === where.boardId && sm.seasonId === where.seasonId)
      ),
      createMany: vi.fn(async ({ data }: { data: Array<Omit<typeof db.seasonMembers[number], "createdAt">> }) => {
        for (const d of data) {
          if (!db.seasonMembers.some((sm) => sm.memberId === d.memberId && sm.seasonId === d.seasonId)) {
            db.seasonMembers.push({ ...d, createdAt: new Date() });
          }
        }
        return { count: data.length };
      }),
    },
    award: {
      findMany: vi.fn(async ({ where }: { where: { boardId: string; seasonId: string } }) =>
        db.awards.filter((a) => a.boardId === where.boardId && a.seasonId === where.seasonId)
      ),
    },
    entry: {
      findMany: vi.fn(async ({ where }: { where: { boardId: string; seasonId: string; hiddenAt?: null } }) =>
        db.entries
          .filter(
            (e) =>
              e.boardId === where.boardId &&
              e.seasonId === where.seasonId &&
              (where.hiddenAt === null ? e.hiddenAt === null : true)
          )
          .map((e) => ({
            ...e,
            owner: db.members.find((m) => m.id === e.ownerId)!,
            submittedBy: db.members.find((m) => m.id === e.submittedById)!,
            _count: { comments: 0 },
          }))
      ),
    },
    ballot: {
      findMany: vi.fn(async ({ where }: { where: { boardId: string; seasonId: string } }) =>
        db.ballots.filter((b) => b.boardId === where.boardId && b.seasonId === where.seasonId)
      ),
    },
    upvote: {
      findMany: vi.fn(async ({ where }: { where: { boardId: string; seasonId: string } }) =>
        db.upvotes.filter((u) => u.boardId === where.boardId && u.seasonId === where.seasonId)
      ),
    },
    seasonResult: {
      findUnique: vi.fn(async () => null),
      create: vi.fn(async ({ data }: { data: Omit<typeof db.seasonResults[number], "id"> }) => {
        const row = { id: `sr-${db.seasonResults.length + 1}`, ...data };
        db.seasonResults.push(row);
        return row;
      }),
    },
    awardWinner: {
      createMany: vi.fn(async ({ data }: { data: Array<Omit<typeof db.awardWinners[number], "id">> }) => {
        for (const d of data) {
          db.awardWinners.push({ id: `aw-${db.awardWinners.length + 1}`, ...d });
        }
        return { count: data.length };
      }),
    },
  };

  return {
    ...client,
    $transaction: vi.fn(async (cb: (tx: typeof client) => Promise<unknown>) => cb(client)),
  };
});

const getHostSessionMock = vi.hoisted(() => vi.fn());

vi.mock("./prisma", () => ({ prisma: prismaMock }));
vi.mock("./host-auth", async () => {
  const actual = await vi.importActual<typeof import("./host-auth")>("./host-auth");
  return {
    ...actual,
    getHostSession: getHostSessionMock,
  };
});

import { PAST_DUE_GRACE_WINDOW_MS, getBoardWriteAccess } from "./board-context";
import { closeSeasonAndCrownWinners, openSeason } from "./season-lifecycle";
import { resetStripeClientCache } from "./stripe";
import {
  createBoardCheckoutSession,
  createBoardPortalSession,
  handleVerifiedStripeEvent,
  verifyAndHandleStripeWebhook,
  type StripeClientLike,
} from "./stripe-billing";
import { POST as checkoutPost } from "@/app/api/host/billing/checkout/route";
import { POST as portalPost } from "@/app/api/host/billing/portal/route";
import { POST as webhookPost } from "@/app/api/stripe/webhook/route";

const USER_ID = "u1111111-1111-4111-8111-111111111111";
const BOARD_ID = "b1111111-1111-4111-8111-111111111111";
const SEASON_ID = "s1111111-1111-4111-8111-111111111111";
const AWARD_ID = "a1111111-1111-4111-8111-111111111111";
const M1 = "m1111111-1111-4111-8111-111111111111";
const M2 = "m2222222-2222-4222-8222-222222222222";
const M3 = "m3333333-3333-4333-8333-333333333333";
const E1 = "e1111111-1111-4111-8111-111111111111";
const TEST_WEBHOOK_SECRET = "whsec_test_jankies_phase2_secret_1234567890";

function seedBillingState(now: Date) {
  db.failNextBillingUpdate = false;
  db.users = [{ id: USER_ID, email: "host@pod.gg", name: "Percy", trialUsedAt: null }];
  db.boards = [
    {
      id: BOARD_ID,
      slug: "salt-pod",
      name: "Salt Pod",
      ownerUserId: USER_ID,
      isDefault: false,
      disabledAt: null,
      visibility: "unlisted",
      joinMode: "open_claim",
      createdAt: now,
      updatedAt: now,
    },
  ];
  db.billings = [
    {
      boardId: BOARD_ID,
      source: "trial",
      stripeCustomerId: null,
      stripeSubscriptionId: null,
      priceId: null,
      rawStatus: null,
      effectiveStatus: "pending",
      trialEndsAt: null,
      paidThrough: null,
      cancelAtPeriodEnd: false,
      firstFailedAt: null,
      graceEndsAt: null,
      lastSyncedAt: null,
    },
  ];
  db.seasons = [
    {
      id: SEASON_ID,
      boardId: BOARD_ID,
      number: 1,
      title: "Season 1",
      status: "DRAFT",
      openedAt: null,
      closedAt: null,
      rulesVersion: 1,
      revision: 1,
      createdAt: now,
      updatedAt: now,
    },
  ];
  db.members = [
    { id: M1, boardId: BOARD_ID, name: "Alex", color: "#39ecff", retiredAt: null, createdAt: now },
    { id: M2, boardId: BOARD_ID, name: "Maya", color: "#c0fc49", retiredAt: null, createdAt: now },
    { id: M3, boardId: BOARD_ID, name: "Kenji", color: "#ff64ac", retiredAt: null, createdAt: now },
  ];
  db.seasonMembers = [];
  db.awards = [
    {
      id: AWARD_ID,
      boardId: BOARD_ID,
      seasonId: SEASON_ID,
      title: "Saltmine Employee",
      citation: "Peak salt.",
      sortOrder: 1,
      templateKey: "saltmine",
      artKey: 1,
      createdAt: now,
    },
  ];
  db.entries = [
    {
      id: E1,
      boardId: BOARD_ID,
      seasonId: SEASON_ID,
      scryfallId: "scry-1",
      commanderName: "Tergrid, God of Fright",
      imageUrl: "https://example.com/1.webp",
      artCropUrl: "https://example.com/1-art.webp",
      displayImageUrl: "https://example.com/1-disp.webp",
      artRefreshedAt: now,
      setCode: "khm",
      colors: ["B"],
      deckName: "Our Deck",
      tagline: "Discard.",
      ownerId: M1,
      submittedById: M1,
      isDemo: false,
      hiddenAt: null,
      createdAt: now,
    },
  ];
  db.ballots = [
    { id: "b1", boardId: BOARD_ID, seasonId: SEASON_ID, awardId: AWARD_ID, entryId: E1, memberId: M1, rank: 1 },
    { id: "b2", boardId: BOARD_ID, seasonId: SEASON_ID, awardId: AWARD_ID, entryId: E1, memberId: M2, rank: 1 },
    { id: "b3", boardId: BOARD_ID, seasonId: SEASON_ID, awardId: AWARD_ID, entryId: E1, memberId: M3, rank: 1 },
  ];
  db.upvotes = [];
  db.seasonResults = [];
  db.awardWinners = [];
  db.stripeEvents = [];
}

function makeMockStripeClient(): {
  client: StripeClientLike;
  createCustomerSpy: ReturnType<typeof vi.fn>;
  createCheckoutSpy: ReturnType<typeof vi.fn>;
  createPortalSpy: ReturnType<typeof vi.fn>;
} {
  const realStripe = new Stripe("sk_test_dummy_for_signature_verification_only", {
    apiVersion: "2026-12-16.endive",
  });
  const createCustomerSpy = vi.fn(async () => ({ id: "cus_mock_123" }));
  const createCheckoutSpy = vi.fn(async () => ({
    id: "cs_test_123",
    url: "https://checkout.stripe.com/c/pay/cs_test_123",
  }));
  const createPortalSpy = vi.fn(async () => ({
    id: "bps_test_123",
    url: "https://billing.stripe.com/p/session/bps_test_123",
  }));

  return {
    createCustomerSpy,
    createCheckoutSpy,
    createPortalSpy,
    client: {
      customers: { create: createCustomerSpy },
      checkout: { sessions: { create: createCheckoutSpy } },
      billingPortal: { sessions: { create: createPortalSpy } },
      webhooks: {
        constructEvent: (payload, header, secret) =>
          realStripe.webhooks.constructEvent(payload, header, secret),
      },
    },
  };
}

describe("Stripe billing: Checkout, Portal, Webhook signature, idempotency, grace & recovery", () => {
  const origEnv = { ...process.env };
  const T0 = new Date("2026-12-18T12:00:00.000Z");

  beforeEach(() => {
    seedBillingState(T0);
    delete process.env.STRIPE_SECRET_KEY;
    delete process.env.STRIPE_PRICE_ID;
    delete process.env.STRIPE_WEBHOOK_SECRET;
    resetStripeClientCache();
    vi.clearAllMocks();
  });

  afterEach(() => {
    process.env = { ...origEnv };
    resetStripeClientCache();
  });

  it("gracefully reports 501 STRIPE_NOT_CONFIGURED on checkout, portal, and webhook when keys are absent", async () => {
    getHostSessionMock.mockResolvedValue({
      user: db.users[0],
      session: { id: "sess-1" },
    });

    const checkoutRes = await checkoutPost(
      new NextRequest("http://localhost:3000/api/host/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ boardId: BOARD_ID }),
      })
    );
    expect(checkoutRes.status).toBe(501);
    expect(await checkoutRes.json()).toMatchObject({ error: "STRIPE_NOT_CONFIGURED" });

    const portalRes = await portalPost(
      new NextRequest("http://localhost:3000/api/host/billing/portal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ boardId: BOARD_ID }),
      })
    );
    expect(portalRes.status).toBe(501);
    expect(await portalRes.json()).toMatchObject({ error: "STRIPE_NOT_CONFIGURED" });

    const webhookRes = await webhookPost(
      new NextRequest("http://localhost:3000/api/stripe/webhook", {
        method: "POST",
        body: "{}",
      })
    );
    expect(webhookRes.status).toBe(501);
    expect(await webhookRes.json()).toMatchObject({ error: "STRIPE_NOT_CONFIGURED" });
  });

  it("verifies webhook signatures, applies idempotent replay only once, retries transient failures, and ignores out-of-order stale events", async () => {
    const { client } = makeMockStripeClient();
    const realStripe = new Stripe("sk_test_dummy_for_signature_verification_only", {
      apiVersion: "2026-12-16.endive",
    });

    const tSec = Math.floor(T0.getTime() / 1000);
    const activeSubEvent = {
      id: "evt_sub_active_001",
      object: "event",
      api_version: "2026-12-16.endive",
      created: tSec,
      type: "customer.subscription.created",
      livemode: false,
      pending_webhooks: 1,
      request: null,
      data: {
        object: {
          id: "sub_new_001",
          object: "subscription",
          customer: "cus_001",
          status: "active",
          cancel_at_period_end: false,
          metadata: { boardId: BOARD_ID },
          items: {
            data: [
              {
                current_period_end: tSec + 30 * 24 * 3600,
                price: { id: "price_5usd_monthly" },
              },
            ],
          },
        },
      },
    };
    const rawPayload = JSON.stringify(activeSubEvent);

    // Invalid signature -> 400 INVALID_STRIPE_SIGNATURE
    await expect(
      verifyAndHandleStripeWebhook({
        rawBody: rawPayload,
        signature: "t=123,v1=bad_signature",
        webhookSecret: TEST_WEBHOOK_SECRET,
        stripeClient: client,
        now: T0,
      })
    ).rejects.toMatchObject({ status: 400, code: "INVALID_STRIPE_SIGNATURE" });

    // Valid signature + transient DB failure -> records status="failed", attempts=1
    const validSig = realStripe.webhooks.generateTestHeaderString({
      payload: rawPayload,
      secret: TEST_WEBHOOK_SECRET,
    });
    db.failNextBillingUpdate = true;
    await expect(
      verifyAndHandleStripeWebhook({
        rawBody: rawPayload,
        signature: validSig,
        webhookSecret: TEST_WEBHOOK_SECRET,
        stripeClient: client,
        now: T0,
      })
    ).rejects.toThrow("Simulated transient DB timeout");

    expect(db.stripeEvents).toHaveLength(1);
    expect(db.stripeEvents[0]).toMatchObject({
      id: "evt_sub_active_001",
      status: "failed",
      attempts: 1,
    });
    expect(db.stripeEvents[0].lastError).toContain("Simulated transient DB timeout");

    // Retry succeeds -> attempts=2, status="processed", board billing becomes active
    const retryRes = await verifyAndHandleStripeWebhook({
      rawBody: rawPayload,
      signature: validSig,
      webhookSecret: TEST_WEBHOOK_SECRET,
      stripeClient: client,
      now: T0,
    });
    expect(retryRes).toMatchObject({
      received: true,
      duplicate: false,
      ignored: false,
      boardId: BOARD_ID,
    });
    expect(db.stripeEvents[0]).toMatchObject({
      status: "processed",
      attempts: 2,
      lastError: null,
    });
    expect(db.billings[0]).toMatchObject({
      source: "stripe",
      effectiveStatus: "active",
      stripeSubscriptionId: "sub_new_001",
      priceId: "price_5usd_monthly",
    });

    // Idempotent replay of the exact same event ID -> returns duplicate: true immediately, no second DB update
    const updateCallsBeforeReplay = prismaMock.boardBilling.update.mock.calls.length;
    const replayRes = await verifyAndHandleStripeWebhook({
      rawBody: rawPayload,
      signature: validSig,
      webhookSecret: TEST_WEBHOOK_SECRET,
      stripeClient: client,
      now: new Date(T0.getTime() + 5000),
    });
    expect(replayRes).toMatchObject({ received: true, duplicate: true, boardId: BOARD_ID });
    expect(prismaMock.boardBilling.update.mock.calls.length).toBe(updateCallsBeforeReplay);

    // Out-of-order stale event (created 60s earlier than lastSyncedAt) -> ignored!
    const staleCanceledEvent = {
      ...activeSubEvent,
      id: "evt_stale_canceled_002",
      created: tSec - 60,
      type: "customer.subscription.deleted",
      data: {
        object: {
          ...activeSubEvent.data.object,
          status: "canceled",
        },
      },
    } as unknown as Stripe.Event;

    const staleRes = await handleVerifiedStripeEvent(staleCanceledEvent, { now: T0 });
    expect(staleRes).toMatchObject({
      received: true,
      ignored: true,
      ignoreReason: "stale_out_of_order_event",
    });
    expect(db.billings[0].effectiveStatus).toBe("active");

    // Old/superseded subscription deleted AFTER reactivation on sub_new_001 -> ignored even with newer timestamp!
    const oldSubDeletedEvent = {
      ...activeSubEvent,
      id: "evt_old_sub_deleted_003",
      created: tSec + 10,
      type: "customer.subscription.deleted",
      data: {
        object: {
          id: "sub_old_replaced_999",
          customer: "cus_001",
          status: "canceled",
          metadata: { boardId: BOARD_ID },
        },
      },
    } as unknown as Stripe.Event;

    const oldSubRes = await handleVerifiedStripeEvent(oldSubDeletedEvent, { now: T0 });
    expect(oldSubRes).toMatchObject({
      received: true,
      ignored: true,
      ignoreReason: "superseded_subscription",
    });
    expect(db.billings[0].effectiveStatus).toBe("active");
    expect(db.billings[0].stripeSubscriptionId).toBe("sub_new_001");
  });

  it("enforces 72h past_due grace expiry (never extending on retry) and recovers cleanly on invoice.paid without reopening closed seasons", async () => {
    db.seasons[0].status = "OPEN";
    db.seasons[0].openedAt = T0;
    db.billings[0] = {
      boardId: BOARD_ID,
      source: "stripe",
      stripeCustomerId: "cus_grace",
      stripeSubscriptionId: "sub_grace",
      priceId: "price_5usd",
      rawStatus: "active",
      effectiveStatus: "active",
      trialEndsAt: null,
      paidThrough: new Date(T0.getTime() + 1000),
      cancelAtPeriodEnd: false,
      firstFailedAt: null,
      graceEndsAt: null,
      lastSyncedAt: T0,
    };

    const failTime = new Date(T0.getTime() + 60_000);
    const failSec = Math.floor(failTime.getTime() / 1000);

    // Renewal payment fails -> starts 72h grace
    await handleVerifiedStripeEvent(
      {
        id: "evt_inv_fail_1",
        created: failSec,
        type: "invoice.payment_failed",
        data: {
          object: {
            id: "in_1",
            customer: "cus_grace",
            subscription: "sub_grace",
            billing_reason: "subscription_cycle",
            subscription_details: { metadata: { boardId: BOARD_ID } },
          },
        },
      } as unknown as Stripe.Event,
      { now: failTime }
    );

    expect(db.billings[0].effectiveStatus).toBe("past_due");
    expect(db.billings[0].firstFailedAt?.getTime()).toBe(failTime.getTime());
    expect(db.billings[0].graceEndsAt?.getTime()).toBe(
      failTime.getTime() + PAST_DUE_GRACE_WINDOW_MS
    );

    // Writable during 72h grace (e.g. +24h)
    const duringGrace = new Date(failTime.getTime() + 24 * 3600 * 1000);
    expect(
      getBoardWriteAccess(
        { id: BOARD_ID, disabledAt: null, billing: db.billings[0] },
        db.seasons[0],
        duringGrace
      )
    ).toEqual({ canWrite: true, effectiveStatus: "past_due" });

    // Second retry failure at +24h MUST NOT extend graceEndsAt
    await handleVerifiedStripeEvent(
      {
        id: "evt_inv_fail_2",
        created: Math.floor(duringGrace.getTime() / 1000),
        type: "invoice.payment_failed",
        data: {
          object: {
            id: "in_1",
            customer: "cus_grace",
            subscription: "sub_grace",
            billing_reason: "subscription_cycle",
            subscription_details: { metadata: { boardId: BOARD_ID } },
          },
        },
      } as unknown as Stripe.Event,
      { now: duringGrace }
    );
    expect(db.billings[0].graceEndsAt?.getTime()).toBe(
      failTime.getTime() + PAST_DUE_GRACE_WINDOW_MS
    );

    // After 72h passes -> flips to read-only BOARD_READ_ONLY
    const afterGrace = new Date(failTime.getTime() + PAST_DUE_GRACE_WINDOW_MS + 1000);
    expect(
      getBoardWriteAccess(
        { id: BOARD_ID, disabledAt: null, billing: db.billings[0] },
        db.seasons[0],
        afterGrace
      )
    ).toEqual({
      canWrite: false,
      reason: "BOARD_READ_ONLY",
      effectiveStatus: "past_due",
    });

    // Recovery via invoice.paid clears firstFailedAt/graceEndsAt and restores OPEN season writability
    const recoverTime = new Date(afterGrace.getTime() + 60_000);
    const nextPeriodEndSec = Math.floor(recoverTime.getTime() / 1000) + 30 * 24 * 3600;
    await handleVerifiedStripeEvent(
      {
        id: "evt_inv_paid_recovery",
        created: Math.floor(recoverTime.getTime() / 1000),
        type: "invoice.paid",
        data: {
          object: {
            id: "in_1",
            customer: "cus_grace",
            subscription: "sub_grace",
            billing_reason: "subscription_cycle",
            amount_paid: 500,
            lines: { data: [{ period: { end: nextPeriodEndSec } }] },
            subscription_details: { metadata: { boardId: BOARD_ID } },
          },
        },
      } as unknown as Stripe.Event,
      { now: recoverTime }
    );

    expect(db.billings[0]).toMatchObject({
      effectiveStatus: "active",
      firstFailedAt: null,
      graceEndsAt: null,
    });
    expect(
      getBoardWriteAccess(
        { id: BOARD_ID, disabledAt: null, billing: db.billings[0] },
        db.seasons[0],
        recoverTime
      )
    ).toEqual({ canWrite: true, effectiveStatus: "active" });

    // Closed season MUST stay closed even after reactivation
    db.seasons[0].status = "CLOSED";
    expect(
      getBoardWriteAccess(
        { id: BOARD_ID, disabledAt: null, billing: db.billings[0] },
        db.seasons[0],
        recoverTime
      )
    ).toEqual({
      canWrite: false,
      reason: "SEASON_CLOSED",
      effectiveStatus: "active",
    });
  });

  it("blocks trial user from Crown with 402, omits trial_period_days when trial already used, and unlocks Crown immediately on subscription activation", async () => {
    const { client, createCheckoutSpy, createPortalSpy } = makeMockStripeClient();

    // 1. Open Season 1 -> starts 7-day no-card trial (sets user.trialUsedAt & billing.trialEndsAt)
    const opened = await openSeason({
      boardId: BOARD_ID,
      seasonId: SEASON_ID,
      userId: USER_ID,
      now: T0,
    });
    expect(opened.trialStarted).toBe(true);

    // 2. Trial user is blocked from Crowning Winners with 402 PAYMENT_REQUIRED
    await expect(
      closeSeasonAndCrownWinners({
        boardId: BOARD_ID,
        seasonId: SEASON_ID,
        userId: USER_ID,
        confirmTitle: "Season 1",
        now: T0,
      })
    ).rejects.toMatchObject({
      status: 402,
      code: "PAYMENT_REQUIRED",
    });

    // 3. Checkout after trial already started MUST NOT pass trial_period_days (subscribe immediately)
    const checkout = await createBoardCheckoutSession({
      boardId: BOARD_ID,
      userId: USER_ID,
      userEmail: "host@pod.gg",
      userName: "Percy",
      baseUrl: "https://jankies.app",
      priceId: "price_5usd_monthly",
      stripeClient: client,
      now: T0,
    });

    expect(checkout.trialIncluded).toBe(false);
    expect(checkout.customerId).toBe("cus_mock_123");
    const checkoutArg = createCheckoutSpy.mock.calls[0][0];
    expect(checkoutArg.subscription_data.trial_period_days).toBeUndefined();
    expect(checkoutArg.subscription_data.metadata.boardId).toBe(BOARD_ID);
    expect(checkoutArg.success_url).toBe(
      `https://jankies.app/host/boards/${BOARD_ID}?billing=success`
    );

    // 4. Stripe webhook activates subscription immediately (even if local trial had already expired!)
    const tActivate = new Date(T0.getTime() + 10 * 24 * 3600 * 1000);
    await handleVerifiedStripeEvent(
      {
        id: "evt_checkout_paid_unlock",
        created: Math.floor(tActivate.getTime() / 1000),
        type: "checkout.session.completed",
        data: {
          object: {
            id: "cs_test_123",
            mode: "subscription",
            payment_status: "paid",
            customer: "cus_mock_123",
            subscription: "sub_paid_now",
            metadata: { boardId: BOARD_ID },
          },
        },
      } as unknown as Stripe.Event,
      { now: tActivate }
    );

    expect(db.billings[0]).toMatchObject({
      source: "stripe",
      effectiveStatus: "active",
      stripeSubscriptionId: "sub_paid_now",
    });

    // 5. Preventing duplicate active subscription on second checkout click -> 409
    await expect(
      createBoardCheckoutSession({
        boardId: BOARD_ID,
        userId: USER_ID,
        userEmail: "host@pod.gg",
        baseUrl: "https://jankies.app",
        priceId: "price_5usd_monthly",
        stripeClient: client,
        now: tActivate,
      })
    ).rejects.toMatchObject({ status: 409, code: "SUBSCRIPTION_ALREADY_ACTIVE" });

    // 6. Customer portal works for managing active subscription
    const portal = await createBoardPortalSession({
      boardId: BOARD_ID,
      userId: USER_ID,
      baseUrl: "https://jankies.app",
      stripeClient: client,
    });
    expect(portal.url).toBe("https://billing.stripe.com/p/session/bps_test_123");
    expect(createPortalSpy).toHaveBeenCalledWith({
      customer: "cus_mock_123",
      return_url: `https://jankies.app/host/boards/${BOARD_ID}`,
    });

    // 7. Crown Winners is now immediately unlocked!
    const crowned = await closeSeasonAndCrownWinners({
      boardId: BOARD_ID,
      seasonId: SEASON_ID,
      userId: USER_ID,
      confirmTitle: "Season 1",
      now: tActivate,
    });
    expect(crowned.season.status).toBe("CLOSED");
    expect(crowned.winnersCount).toBe(1);
  });

  it("passes trial_period_days: 7 ONLY when board and host have never used a trial and Season 1 is still DRAFT", async () => {
    const { client, createCheckoutSpy } = makeMockStripeClient();

    const checkout = await createBoardCheckoutSession({
      boardId: BOARD_ID,
      userId: USER_ID,
      userEmail: "host@pod.gg",
      baseUrl: "https://jankies.app",
      priceId: "price_5usd_monthly",
      stripeClient: client,
      now: T0,
    });

    expect(checkout.trialIncluded).toBe(true);
    const checkoutArg = createCheckoutSpy.mock.calls[0][0];
    expect(checkoutArg.subscription_data.trial_period_days).toBe(7);
  });
});
