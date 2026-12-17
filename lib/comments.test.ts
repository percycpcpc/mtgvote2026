import { describe, expect, it } from "vitest";
import {
  canDeleteDeckComment,
  createDeckCommentSchema,
  DECK_COMMENT_MAX_LENGTH,
  deleteDeckCommentSchema,
  normalizeDeckCommentKind,
  serializeDeckComment,
  type DeckCommentRecordLike,
} from "./comments";

const ACTOR_UUID = "11111111-1111-4111-8111-111111111111";
const OTHER_UUID = "22222222-2222-4222-8222-222222222222";
const COMMENT_UUID = "33333333-3333-4333-8333-333333333333";
const ENTRY_UUID = "44444444-4444-4444-8444-444444444444";

function makeRecord(
  overrides: Partial<DeckCommentRecordLike> = {}
): DeckCommentRecordLike {
  return {
    id: COMMENT_UUID,
    entryId: ENTRY_UUID,
    authorId: ACTOR_UUID,
    kind: "comment",
    isAnonymous: false,
    content: "This deck owes the table an apology.",
    createdAt: new Date("2026-12-17T12:00:00.000Z"),
    author: {
      id: ACTOR_UUID,
      name: "Percy",
      color: "#f2d675",
    },
    ...overrides,
  };
}

describe("serializeDeckComment", () => {
  it("strips author and never exposes authorId or realAuthor for public anonymous comments", () => {
    const record = makeRecord({
      kind: "funny",
      isAnonymous: true,
      content: "Turn 5 wheel straight into his own Nekusar lethal.",
    });

    const dto = serializeDeckComment(record, { isAdmin: false });

    expect(dto.isAnonymous).toBe(true);
    expect(dto.kind).toBe("funny");
    expect(dto.author).toBeNull();
    expect("authorId" in dto).toBe(false);
    expect("realAuthor" in dto).toBe(false);

    // Double-check serialized JSON payload contains neither authorId nor real author name
    const serializedJson = JSON.stringify(dto);
    expect(serializedJson).not.toContain("authorId");
    expect(serializedJson).not.toContain(ACTOR_UUID);
    expect(serializedJson).not.toContain("Percy");
  });

  it("includes author name and color for public named comments without exposing authorId", () => {
    const record = makeRecord({
      kind: "memorable",
      isAnonymous: false,
      content: "Kept a 1-lander and somehow won on turn 9.",
    });

    const dto = serializeDeckComment(record, { isAdmin: false });

    expect(dto.isAnonymous).toBe(false);
    expect(dto.kind).toBe("memorable");
    expect(dto.author).toEqual({ name: "Percy", color: "#f2d675" });
    expect("authorId" in dto).toBe(false);
    expect("realAuthor" in dto).toBe(false);
  });

  it("includes realAuthor for authenticated admins on both anonymous and named comments", () => {
    const anonRecord = makeRecord({ isAnonymous: true });
    const anonDto = serializeDeckComment(anonRecord, { isAdmin: true });

    expect(anonDto.author).toBeNull();
    expect(anonDto.realAuthor).toEqual({ id: ACTOR_UUID, name: "Percy" });
    expect("authorId" in anonDto).toBe(false);

    const namedRecord = makeRecord({ isAnonymous: false });
    const namedDto = serializeDeckComment(namedRecord, { isAdmin: true });

    expect(namedDto.author).toEqual({ name: "Percy", color: "#f2d675" });
    expect(namedDto.realAuthor).toEqual({ id: ACTOR_UUID, name: "Percy" });
    expect("authorId" in namedDto).toBe(false);
  });

  it("handles deleted authors (null author relation) gracefully", () => {
    const record = makeRecord({ authorId: null, author: null, isAnonymous: false });
    const publicDto = serializeDeckComment(record, { isAdmin: false });
    const adminDto = serializeDeckComment(record, { isAdmin: true });

    expect(publicDto.author).toBeNull();
    expect(adminDto.author).toBeNull();
    expect(adminDto.realAuthor).toBeNull();
  });

  it("normalizes unexpected kind values safely to comment", () => {
    expect(normalizeDeckCommentKind("funny")).toBe("funny");
    expect(normalizeDeckCommentKind("memorable")).toBe("memorable");
    expect(normalizeDeckCommentKind("comment")).toBe("comment");
    expect(normalizeDeckCommentKind("unknown")).toBe("comment");
  });
});

describe("createDeckCommentSchema validation", () => {
  it("accepts valid comment, funny, and memorable payloads and trims whitespace", () => {
    for (const kind of ["comment", "funny", "memorable"] as const) {
      const parsed = createDeckCommentSchema.safeParse({
        actorId: ACTOR_UUID,
        kind,
        isAnonymous: kind === "funny",
        content: "  呢副 deck 講明係 casual 7，結果 Turn 4 鎖死全場 😂  ",
      });
      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data.content).toBe(
          "呢副 deck 講明係 casual 7，結果 Turn 4 鎖死全場 😂"
        );
      }
    }
  });

  it("accepts content at exact 1-char and 500-char boundaries", () => {
    const minValid = createDeckCommentSchema.safeParse({
      actorId: ACTOR_UUID,
      kind: "comment",
      isAnonymous: false,
      content: "!",
    });
    expect(minValid.success).toBe(true);

    const maxValid = createDeckCommentSchema.safeParse({
      actorId: ACTOR_UUID,
      kind: "memorable",
      isAnonymous: true,
      content: "x".repeat(DECK_COMMENT_MAX_LENGTH),
    });
    expect(maxValid.success).toBe(true);
  });

  it("rejects empty and whitespace-only content", () => {
    for (const badContent of ["", "   ", "\n\t  \n"]) {
      const parsed = createDeckCommentSchema.safeParse({
        actorId: ACTOR_UUID,
        kind: "comment",
        isAnonymous: false,
        content: badContent,
      });
      expect(parsed.success).toBe(false);
    }
  });

  it("rejects content exceeding 500 characters", () => {
    const parsed = createDeckCommentSchema.safeParse({
      actorId: ACTOR_UUID,
      kind: "funny",
      isAnonymous: false,
      content: "a".repeat(DECK_COMMENT_MAX_LENGTH + 1),
    });
    expect(parsed.success).toBe(false);
  });

  it("rejects invalid kind, non-uuid actorId, and non-boolean isAnonymous", () => {
    expect(
      createDeckCommentSchema.safeParse({
        actorId: ACTOR_UUID,
        kind: "roast",
        isAnonymous: false,
        content: "Valid text",
      }).success
    ).toBe(false);

    expect(
      createDeckCommentSchema.safeParse({
        actorId: "not-a-uuid",
        kind: "comment",
        isAnonymous: false,
        content: "Valid text",
      }).success
    ).toBe(false);

    expect(
      createDeckCommentSchema.safeParse({
        actorId: ACTOR_UUID,
        kind: "comment",
        isAnonymous: "true",
        content: "Valid text",
      }).success
    ).toBe(false);
  });
});

describe("deleteDeckCommentSchema & canDeleteDeckComment", () => {
  it("validates delete payload with or without actorId", () => {
    expect(
      deleteDeckCommentSchema.safeParse({ commentId: COMMENT_UUID }).success
    ).toBe(true);
    expect(
      deleteDeckCommentSchema.safeParse({
        commentId: COMMENT_UUID,
        actorId: ACTOR_UUID,
      }).success
    ).toBe(true);
    expect(
      deleteDeckCommentSchema.safeParse({ commentId: "bad-id" }).success
    ).toBe(false);
  });

  it("authorizes only the comment author or an authenticated admin", () => {
    expect(
      canDeleteDeckComment({
        commentAuthorId: ACTOR_UUID,
        actorId: ACTOR_UUID,
        isAdmin: false,
      })
    ).toBe(true);

    expect(
      canDeleteDeckComment({
        commentAuthorId: ACTOR_UUID,
        actorId: OTHER_UUID,
        isAdmin: false,
      })
    ).toBe(false);

    expect(
      canDeleteDeckComment({
        commentAuthorId: ACTOR_UUID,
        actorId: undefined,
        isAdmin: true,
      })
    ).toBe(true);

    expect(
      canDeleteDeckComment({
        commentAuthorId: null,
        actorId: ACTOR_UUID,
        isAdmin: false,
      })
    ).toBe(false);
  });
});
