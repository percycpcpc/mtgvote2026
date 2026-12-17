import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

interface MockAward {
  id: string;
  title: string;
  citation: string;
  sortOrder: number;
  createdAt: Date;
}

const state = {
  isAdmin: true,
  awards: [] as MockAward[],
};

const txMock = {
  award: {
    aggregate: vi.fn(async () => ({
      _max: {
        sortOrder:
          state.awards.length > 0
            ? Math.max(...state.awards.map((a) => a.sortOrder))
            : null,
      },
    })),
    create: vi.fn(
      async ({
        data,
      }: {
        data: { title: string; citation: string; sortOrder: number };
      }) => {
        const created: MockAward = {
          id: `00000000-0000-4000-8000-0000000000${String(state.awards.length + 1).padStart(2, "0")}`,
          title: data.title,
          citation: data.citation,
          sortOrder: data.sortOrder,
          createdAt: new Date("2026-12-17T12:00:00.000Z"),
        };
        state.awards.push(created);
        return created;
      }
    ),
    findMany: vi.fn(async () =>
      [...state.awards].sort((a, b) => a.sortOrder - b.sortOrder)
    ),
  },
};

vi.mock("@/lib/admin-auth", () => ({
  isAdminAuthenticated: vi.fn(async () => state.isAdmin),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    $transaction: vi.fn(async (cb: (tx: typeof txMock) => Promise<unknown>) =>
      cb(txMock)
    ),
  },
}));

import { POST } from "./route";

describe("POST /api/admin/awards", () => {
  beforeEach(() => {
    state.isAdmin = true;
    state.awards = [
      {
        id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        title: "The Saltmine Deck",
        citation: "Nobody wants to sit next to it.",
        sortOrder: 1,
        createdAt: new Date("2026-12-01T00:00:00.000Z"),
      },
      {
        id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        title: "MVP",
        citation: "Chaos agent.",
        sortOrder: 10,
        createdAt: new Date("2026-12-01T00:01:00.000Z"),
      },
    ];
    vi.clearAllMocks();
  });

  it("rejects unauthenticated requests with 401", async () => {
    state.isAdmin = false;
    const req = new NextRequest("http://localhost/api/admin/awards", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "The Longest Turn Deck",
        citation: "Hold on, let me check one more line.",
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it("validates title and citation and rejects empty strings with 400", async () => {
    const req = new NextRequest("http://localhost/api/admin/awards", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "   ", citation: "Missing title" }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it("assigns max(sortOrder) + 1 and returns 201 with created award and sorted list", async () => {
    const req = new NextRequest("http://localhost/api/admin/awards", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "  The Longest Turn Deck  ",
        citation: '  "Hold on, let me check one more line."  ',
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json.award.sortOrder).toBe(11);
    expect(json.award.title).toBe("The Longest Turn Deck");
    expect(json.award.citation).toBe('"Hold on, let me check one more line."');
    expect(json.awards).toHaveLength(3);
    expect(json.awards[2].sortOrder).toBe(11);
  });
});
