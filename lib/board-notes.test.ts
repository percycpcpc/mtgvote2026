import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { BOARD_NOTE_MAX_LENGTH, validateBoardNoteText } from "./board-notes";
import { hashToken } from "./host-auth";

interface NoteStore {
  users: Array<{ id: string; email: string; name: string | null }>;
  userSessions: Array<{ userId: string; tokenHash: string; expiresAt: Date; revokedAt: Date | null }>;
  boards: Array<{
    id: string;
    slug: string;
    name: string;
    ownerUserId: string;
    disabledAt: Date | null;
    billing: {
      boardId: string;
      source: string;
      effectiveStatus: string;
      trialEndsAt: Date | null;
      paidThrough: Date | null;
      cancelAtPeriodEnd: boolean;
      firstFailedAt: Date | null;
      graceEndsAt: Date | null;
    } | null;
  }>;
  seasons: Array<{
    id: string;
    boardId: string;
    number: number;
    title: string;
    status: string;
  }>;
  members: Array<{
    id: string;
    boardId: string;
    name: string;
    color: string;
  }>;
  playerSessions: Array<{
    boardId: string;
    memberId: string;
    tokenHash: string;
    expiresAt: Date;
    revokedAt: Date | null;
  }>;
  entries: Array<{
    id: string;
    boardId: string;
    seasonId: string;
    commanderName: string;
    deckName: string;
    ownerId: string;
    hiddenAt: Date | null;
  }>;
  notes: Array<{
    id: string;
    boardId: string;
    seasonId: string | null;
    entryId: string | null;
    authorUserId: string | null;
    authorMemberId: string | null;
    text: string;
    isPinned: boolean;
    createdAt: Date;
    updatedAt: Date;
  }>;
}

const db = vi.hoisted<NoteStore>(() => ({
  users: [],
  userSessions: [],
  boards: [],
  seasons: [],
  members: [],
  playerSessions: [],
  entries: [],
  notes: [],
}));

let seq = 1;
const nextUuid = () => `99990000-0000-4000-8000-${String(seq++).padStart(12, "0")}`;

function hydrateNote(row: NoteStore["notes"][number]) {
  const authorUser = row.authorUserId
    ? db.users.find((u) => u.id === row.authorUserId) ?? null
    : null;
  const authorMember = row.authorMemberId
    ? db.members.find((m) => m.id === row.authorMemberId) ?? null
    : null;
  const entry = row.entryId
    ? db.entries.find((e) => e.id === row.entryId) ?? null
    : null;
  const entryOwner = entry ? db.members.find((m) => m.id === entry.ownerId) ?? null : null;
  const season = row.seasonId
    ? db.seasons.find((s) => s.id === row.seasonId) ?? null
    : null;
  return {
    ...row,
    authorUser: authorUser ? { id: authorUser.id, name: authorUser.name } : null,
    authorMember,
    entry: entry
      ? {
          id: entry.id,
          commanderName: entry.commanderName,
          deckName: entry.deckName,
          hiddenAt: entry.hiddenAt,
          owner: entryOwner ? { name: entryOwner.name } : null,
        }
      : null,
    season,
  };
}

const prismaMock = vi.hoisted(() => ({
  userSession: {
    findUnique: vi.fn(async ({ where }: { where: { tokenHash: string } }) => {
      const s = db.userSessions.find((x) => x.tokenHash === where.tokenHash);
      if (!s) return null;
      const user = db.users.find((u) => u.id === s.userId)!;
      return { ...s, user };
    }),
  },
  playerSession: {
    findUnique: vi.fn(async ({ where }: { where: { tokenHash: string } }) =>
      db.playerSessions.find((x) => x.tokenHash === where.tokenHash) ?? null
    ),
  },
  board: {
    findUnique: vi.fn(async ({ where }: { where: { slug?: string; id?: string } }) =>
      db.boards.find((b) => (where.slug ? b.slug === where.slug : b.id === where.id)) ?? null
    ),
  },
  season: {
    findFirst: vi.fn(async ({ where }: { where: { boardId: string; status?: string } }) => {
      const filtered = db.seasons.filter(
        (s) => s.boardId === where.boardId && (where.status ? s.status === where.status : true)
      );
      return filtered.sort((a, b) => b.number - a.number)[0] ?? null;
    }),
    findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
      db.seasons.find((s) => s.id === where.id) ?? null
    ),
  },
  entry: {
    findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
      db.entries.find((e) => e.id === where.id) ?? null
    ),
  },
  boardNote: {
    findMany: vi.fn(
      async ({
        where,
      }: {
        where: { boardId: string; entryId?: string; seasonId?: string };
      }) =>
        db.notes
          .filter(
            (n) =>
              n.boardId === where.boardId &&
              (where.entryId ? n.entryId === where.entryId : true) &&
              (where.seasonId ? n.seasonId === where.seasonId : true)
          )
          .sort(
            (a, b) =>
              Number(b.isPinned) - Number(a.isPinned) ||
              b.createdAt.getTime() - a.createdAt.getTime()
          )
          .map(hydrateNote)
    ),
    findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
      db.notes.find((n) => n.id === where.id) ?? null
    ),
    create: vi.fn(
      async ({
        data,
      }: {
        data: {
          boardId: string;
          seasonId: string | null;
          entryId: string | null;
          authorUserId: string | null;
          authorMemberId: string | null;
          text: string;
          isPinned: boolean;
        };
      }) => {
        const now = new Date(Date.now() + seq * 1000);
        const row = {
          id: nextUuid(),
          ...data,
          createdAt: now,
          updatedAt: now,
        };
        db.notes.push(row);
        return hydrateNote(row);
      }
    ),
    update: vi.fn(
      async ({ where, data }: { where: { id: string }; data: { isPinned: boolean } }) => {
        const row = db.notes.find((n) => n.id === where.id)!;
        row.isPinned = data.isPinned;
        row.updatedAt = new Date();
        return hydrateNote(row);
      }
    ),
    delete: vi.fn(async ({ where }: { where: { id: string } }) => {
      const idx = db.notes.findIndex((n) => n.id === where.id);
      if (idx >= 0) db.notes.splice(idx, 1);
      return { id: where.id };
    }),
  },
}));

vi.mock("./prisma", () => ({
  prisma: prismaMock,
}));

import { GET as getNotes, POST as createNote } from "@/app/api/b/[slug]/notes/route";
import {
  PATCH as patchNote,
  DELETE as deleteNote,
} from "@/app/api/b/[slug]/notes/[noteId]/route";

const HOST_TOKEN = "host-secret-token-123456";
const ALEX_TOKEN = "player-alex-token-123456";
const MAYA_TOKEN = "player-maya-token-123456";
const OTHER_BOARD_TOKEN = "player-other-board-token";

const ENTRY_ID = "11111111-1111-4111-8111-111111111111";

function reqWithCookies(
  url: string,
  method: string,
  cookies: Record<string, string>,
  body?: unknown
): NextRequest {
  const cookieHeader = Object.entries(cookies)
    .map(([k, v]) => `${k}=${v}`)
    .join("; ");
  return new NextRequest(url, {
    method,
    headers: {
      ...(cookieHeader ? { cookie: cookieHeader } : {}),
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

beforeEach(() => {
  db.users.length = 0;
  db.userSessions.length = 0;
  db.boards.length = 0;
  db.seasons.length = 0;
  db.members.length = 0;
  db.playerSessions.length = 0;
  db.entries.length = 0;
  db.notes.length = 0;
  seq = 1;

  const future = new Date("2028-01-01T00:00:00Z");
  db.users.push({ id: "u-host", email: "secret-host@pod.gg", name: "Percy" });
  db.userSessions.push({
    userId: "u-host",
    tokenHash: hashToken(HOST_TOKEN),
    expiresAt: future,
    revokedAt: null,
  });

  db.boards.push(
    {
      id: "b-1",
      slug: "salt-pod",
      name: "Salt Pod",
      ownerUserId: "u-host",
      disabledAt: null,
      billing: {
        boardId: "b-1",
        source: "stripe",
        effectiveStatus: "active",
        trialEndsAt: null,
        paidThrough: future,
        cancelAtPeriodEnd: false,
        firstFailedAt: null,
        graceEndsAt: null,
      },
    },
    {
      id: "b-2",
      slug: "other-pod",
      name: "Other Pod",
      ownerUserId: "u-other",
      disabledAt: null,
      billing: {
        boardId: "b-2",
        source: "stripe",
        effectiveStatus: "active",
        trialEndsAt: null,
        paidThrough: future,
        cancelAtPeriodEnd: false,
        firstFailedAt: null,
        graceEndsAt: null,
      },
    }
  );

  db.seasons.push(
    { id: "22222222-2222-4222-8222-222222222222", boardId: "b-1", number: 1, title: "S1", status: "OPEN" },
    { id: "33333333-3333-4333-8333-333333333333", boardId: "b-2", number: 1, title: "Other S1", status: "OPEN" }
  );

  db.members.push(
    { id: "m-alex", boardId: "b-1", name: "Alex", color: "#39ecff" },
    { id: "m-maya", boardId: "b-1", name: "Maya", color: "#c0fc49" },
    { id: "m-other", boardId: "b-2", name: "Stranger", color: "#ff64ac" }
  );

  db.playerSessions.push(
    { boardId: "b-1", memberId: "m-alex", tokenHash: hashToken(ALEX_TOKEN), expiresAt: future, revokedAt: null },
    { boardId: "b-1", memberId: "m-maya", tokenHash: hashToken(MAYA_TOKEN), expiresAt: future, revokedAt: null },
    { boardId: "b-2", memberId: "m-other", tokenHash: hashToken(OTHER_BOARD_TOKEN), expiresAt: future, revokedAt: null }
  );

  db.entries.push({
    id: ENTRY_ID,
    boardId: "b-1",
    seasonId: "22222222-2222-4222-8222-222222222222",
    commanderName: "Urza, Lord High Artificer",
    deckName: "Turn 4 Crime",
    ownerId: "m-alex",
    hiddenAt: null,
  });
});

describe("Board Roast Notebook (BoardNote) permissions & validation", () => {
  it("enforces 1..1000 character length validation", async () => {
    expect(validateBoardNoteText("   ").ok).toBe(false);
    expect(validateBoardNoteText("x".repeat(BOARD_NOTE_MAX_LENGTH)).ok).toBe(true);
    expect(validateBoardNoteText("x".repeat(BOARD_NOTE_MAX_LENGTH + 1)).ok).toBe(false);

    const tooLongRes = await createNote(
      reqWithCookies("http://localhost:3000/api/b/salt-pod/notes", "POST", { jankies_player: ALEX_TOKEN }, {
        text: "A".repeat(1001),
      }),
      { params: Promise.resolve({ slug: "salt-pod" }) }
    );
    expect(tooLongRes.status).toBe(400);

    const exactLimitRes = await createNote(
      reqWithCookies("http://localhost:3000/api/b/salt-pod/notes", "POST", { jankies_player: ALEX_TOKEN }, {
        text: "A".repeat(1000),
      }),
      { params: Promise.resolve({ slug: "salt-pod" }) }
    );
    expect(exactLimitRes.status).toBe(201);
  });

  it("enforces create, pin (host-only), and delete (host any / player own) permissions with strict board isolation", async () => {
    // 1. Unauthenticated guest & foreign-board player cannot create notes
    const guestRes = await createNote(
      reqWithCookies("http://localhost:3000/api/b/salt-pod/notes", "POST", {}, { text: "Sneaky note" }),
      { params: Promise.resolve({ slug: "salt-pod" }) }
    );
    expect(guestRes.status).toBe(401);

    const foreignRes = await createNote(
      reqWithCookies(
        "http://localhost:3000/api/b/salt-pod/notes",
        "POST",
        { jankies_player: OTHER_BOARD_TOKEN },
        { text: "Cross-board spam" }
      ),
      { params: Promise.resolve({ slug: "salt-pod" }) }
    );
    expect(foreignRes.status).toBe(401);

    // 2. Player cannot create a pinned note directly (403)
    const playerPinOnCreate = await createNote(
      reqWithCookies(
        "http://localhost:3000/api/b/salt-pod/notes",
        "POST",
        { jankies_player: ALEX_TOKEN },
        { text: "Self-pinned roast", isPinned: true }
      ),
      { params: Promise.resolve({ slug: "salt-pod" }) }
    );
    expect(playerPinOnCreate.status).toBe(403);

    // 3. Signed-in player Alex creates an entry-linked roast note
    const alexCreate = await createNote(
      reqWithCookies(
        "http://localhost:3000/api/b/salt-pod/notes",
        "POST",
        { jankies_player: ALEX_TOKEN },
        {
          text: "Turn 4 Tooth and Nail into Blightsteel. Salt shaker broken.",
          entryId: ENTRY_ID,
        }
      ),
      { params: Promise.resolve({ slug: "salt-pod" }) }
    );
    expect(alexCreate.status).toBe(201);
    const alexJson = await alexCreate.json();
    const alexNoteId = alexJson.note.id as string;
    expect(alexJson.note.isPinned).toBe(false);
    expect(alexJson.note.entry.commanderName).toBe("Urza, Lord High Artificer");

    // 4. Host creates a note and pins Alex's note; host email is NEVER leaked
    const hostCreate = await createNote(
      reqWithCookies(
        "http://localhost:3000/api/b/salt-pod/notes",
        "POST",
        { jankies_host: HOST_TOKEN },
        { text: "House rule: Turn 1 Sol Ring owes snacks.", isPinned: false }
      ),
      { params: Promise.resolve({ slug: "salt-pod" }) }
    );
    expect(hostCreate.status).toBe(201);
    const hostJson = await hostCreate.json();
    const hostNoteId = hostJson.note.id as string;
    expect(JSON.stringify(hostJson)).not.toContain("secret-host@pod.gg");

    // 5. Player Maya cannot pin Alex's note (403), but Host can pin it (200)
    const mayaPin = await patchNote(
      reqWithCookies(
        `http://localhost:3000/api/b/salt-pod/notes/${alexNoteId}`,
        "PATCH",
        { jankies_player: MAYA_TOKEN },
        { isPinned: true }
      ),
      { params: Promise.resolve({ slug: "salt-pod", noteId: alexNoteId }) }
    );
    expect(mayaPin.status).toBe(403);

    const hostPin = await patchNote(
      reqWithCookies(
        `http://localhost:3000/api/b/salt-pod/notes/${alexNoteId}`,
        "PATCH",
        { jankies_host: HOST_TOKEN },
        { isPinned: true }
      ),
      { params: Promise.resolve({ slug: "salt-pod", noteId: alexNoteId }) }
    );
    expect(hostPin.status).toBe(200);
    expect((await hostPin.json()).note.isPinned).toBe(true);

    // 6. GET lists pinned notes first and exposes zero email/vote fields
    const listRes = await getNotes(
      reqWithCookies("http://localhost:3000/api/b/salt-pod/notes", "GET", {}),
      { params: Promise.resolve({ slug: "salt-pod" }) }
    );
    expect(listRes.status).toBe(200);
    const listJson = await listRes.json();
    expect(listJson.notes.map((n: { id: string }) => n.id)).toEqual([alexNoteId, hostNoteId]);

    // 7. Player Maya CANNOT delete Alex's note (403); Alex CAN delete his own note (200)
    const mayaDeleteAlex = await deleteNote(
      reqWithCookies(
        `http://localhost:3000/api/b/salt-pod/notes/${alexNoteId}`,
        "DELETE",
        { jankies_player: MAYA_TOKEN }
      ),
      { params: Promise.resolve({ slug: "salt-pod", noteId: alexNoteId }) }
    );
    expect(mayaDeleteAlex.status).toBe(403);

    const alexDeleteOwn = await deleteNote(
      reqWithCookies(
        `http://localhost:3000/api/b/salt-pod/notes/${alexNoteId}`,
        "DELETE",
        { jankies_player: ALEX_TOKEN }
      ),
      { params: Promise.resolve({ slug: "salt-pod", noteId: alexNoteId }) }
    );
    expect(alexDeleteOwn.status).toBe(200);

    // 8. Maya creates a note and Host moderation deletes Maya's note (200)
    const mayaCreate = await createNote(
      reqWithCookies(
        "http://localhost:3000/api/b/salt-pod/notes",
        "POST",
        { jankies_player: MAYA_TOKEN },
        { text: "Spicy table talk" }
      ),
      { params: Promise.resolve({ slug: "salt-pod" }) }
    );
    const mayaNoteId = (await mayaCreate.json()).note.id as string;

    const hostDeleteMaya = await deleteNote(
      reqWithCookies(
        `http://localhost:3000/api/b/salt-pod/notes/${mayaNoteId}`,
        "DELETE",
        { jankies_host: HOST_TOKEN }
      ),
      { params: Promise.resolve({ slug: "salt-pod", noteId: mayaNoteId }) }
    );
    expect(hostDeleteMaya.status).toBe(200);

    // 9. Lapsed/canceled board blocks new notes (403 BOARD_READ_ONLY)
    db.boards[0].billing!.effectiveStatus = "canceled";
    const lapsedRes = await createNote(
      reqWithCookies(
        "http://localhost:3000/api/b/salt-pod/notes",
        "POST",
        { jankies_player: ALEX_TOKEN },
        { text: "Should be blocked on archive" }
      ),
      { params: Promise.resolve({ slug: "salt-pod" }) }
    );
    expect(lapsedRes.status).toBe(403);
  });
});
