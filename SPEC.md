# THE 2026 JANKIES — Locked Product & Technical Spec

## 1. Owner's Locked Decisions (the law)
- **Concept:** "The 2026 Jankies" — a fun, punchy internal MTG Commander friend-group awards site to laugh and roast each other's decks (funniest, saltiest, most unhinged). NOT a pompous luxury gala or SaaS dashboard.
- **Art direction (Style 5 — Bracket Battle):** Deep arcade slate (`#10192e`) with a subtle 42px grid, `#182741` panels with crisp `1px solid #486185` borders and `2px–6px` corner radii, occasional ice-white (`#f2f7ff`) callouts/ballot sheets, electric cyan (`#39ecff`), lime (`#c0fc49`), and hot pink (`#ff64ac` / `#d32c80`) accents, hard offset shadows only (zero blurry shadows, zero glows, zero glassmorphism/backdrop-blur, zero gradients on buttons/text), self-hosted `Bungee` (display/headings/buttons) and `Space Grotesk` (body/UI) fonts (`public/fonts/`), stepped salt/score meters, flat arcade commander cards, and 11 pre-generated 16:9 key-art award banners (`public/awards/*.webp` with `.png` fallback via `lib/award-art.ts` + `AwardHeroBanner.tsx`, falling back cleanly to Style 5 flat-arcade vector mascot SVGs for unmapped or custom categories). Zero ambient motion loops (no falling snow, no drifting particles, no marquees); short click-triggered confetti bursts on ballot seal only, respecting `prefers-reduced-motion`. Copy across the entire site is 100% English.
- **Identity (no auth, calm first 2 seconds):** Exactly like `trademtg` — no Google login, no passwords for voters. Zero auto-open modals on initial load; full guest browsing everywhere. Identity is requested only when explicitly clicking Sign In, Seal Ballot, Table Salt upvote, Nominate Deck, or posting Table Talk — preserving provisional picks/drafts across sign-in. Remembered in `localStorage` (`actor` = member.id) and switchable via the header pill.
- **Entries:** Each entry = **Commander + Owner** (+ optional deck nickname + optional roast tagline). NO full decklists. Anyone can add entries. Commander lookup uses Scryfall autocomplete + exact card fetch (server-side proxy with cache + descriptive User-Agent). Assigning an entry to another member as owner is allowed (e.g. adding a friend's deck), submitter is recorded.
- **Awards:** 11 seeded awards (including slot 11: `The Longest Turn Deck`; editable, reorderable, and extensible via Admin PIN + `POST /api/admin/awards`). Each award has a punchy title + one-line citation.
- **Voting ("Top 3 + Table Salt"):**
  - Per award, each voter assigns a **Top 3**: 1st = 3 pts, 2nd = 2 pts, 3rd = 1 pt.
  - Voters can also drop **🧂 Table Salt** (+1 pt) on any other nominated entry in that award.
  - An entry's **Award Score** = podium points + Table Salt upvotes. Highest score wins the award (tie-break: more podium points, then more upvotes, then earlier entry creation).
  - Ranking an already-upvoted entry automatically removes the upvote (podium replaces Table Salt). Upvoting an entry currently in your Top 3 returns 409.
  - **Anti-Early-Domination (3-Vote Unseal Rule):** To prevent early bandwagoning, an entry's public score, medal breakdown, and standing in an award remain sealed until **at least 3 distinct voters** (`AWARD_REVEAL_THRESHOLD = 3`, computed as `rank1Count + rank2Count + rank3Count + upvoteCount`) support it in that award. Enforcement is strictly server-side (`lib/scoring.ts` + `lib/queries.ts`): unrevealed entries are excluded from public `standings`, `totalsByAward[id].leader`, `overallStandings`, and `overallLeader`. Public `recentEvents` redacts deck names and uses neutral action copy. Viewers still see and freely edit their own `1st / 2nd / 3rd` picks and Table Salt state on any entry; Admin Vault (`/admin`) retains raw oversight counts.
  - **Random Nominee Order:** Nominee grids on `/awards/[id]` and `/hall` are shuffled deterministically per viewer via `seededShuffle` (`lib/shuffle.ts`: FNV-1a + `mulberry32` + Fisher–Yates) using `${awardId}:${viewerId ?? "guest"}` (or `hall:${viewerId ?? "guest"}` on unfiltered Hall of Jank) so decks are not grouped by owner and 6s live polling never reshuffles cards. Revealed standings/podiums remain strictly ranked by score.
  - Self-voting allowed. Ballots editable or withdrawable anytime. **No deadline.**
- **Live results:** Public live tally (poll every ~6s while tab visible) showing revealed entries (3+ votes) and a Locked Standings state when no deck has reached 3 votes yet, plus a neutral live Table Wire activity feed.
- **Admin:** Secret admin PIN (`ADMIN_PIN` env var) unlocks Admin Vault: edit/reorder award titles & citations, add new award categories (`POST /api/admin/awards`), edit/delete entries, moderate Table Talk comments (with real authors revealed), view voter attendance roll, and reset votes with inline typed confirmation (`I PAY THE ONE`).

## 2. Tech Stack (pinned — proven on Railway)
- **Next.js 15** (App Router, `output: "standalone"`), **React 19**, **TypeScript 5.9**
- **Prisma 6** (`prisma` + `@prisma/client` pinned `6.19.0` — NEVER Prisma 7/8) + **PostgreSQL**
- **zod** for API input validation; **framer-motion@^12** for crisp modal/toast transitions.
- **Vitest** for pure unit tests (scoring, ballot transitions, tie-breaking, comments, shuffle/art slots, admin award creation).
- Node 22 (`engines: { "node": ">=22" }`), multi-stage `Dockerfile` + `docker-entrypoint.sh` (runs `prisma migrate deploy` then idempotent seed then `node server.js`).

## 3. Data Model (Prisma)
- `Member`: `id` (uuid), `name` (unique, 1–40 chars), `color` (hex from 10-color palette), `createdAt`. Relations: `ownedEntries Entry[] @relation("EntryOwner")`, `submittedEntries Entry[] @relation("EntrySubmitter")`, `ballots Ballot[]`, `upvotes Upvote[]`, `events VoteEvent[]`, `deckComments DeckComment[]`.
- `Award`: `id` (uuid), `title` (string), `citation` (string), `sortOrder` (Int, unique), `createdAt`. Relation: `ballots Ballot[]`, `upvotes Upvote[]`.
- `Entry`: `id` (uuid), `scryfallId` (string uuid), `commanderName` (string), `imageUrl` (string), `artCropUrl` (string), `setCode` (string), `colors` (String[] — color identity), `deckName` (string, default `""`), `tagline` (string, default `""`, max 160 chars), `ownerId` (uuid), `submittedById` (uuid), `createdAt`. Relations: `owner Member @relation("EntryOwner")`, `submittedBy Member @relation("EntrySubmitter")`, `ballots Ballot[]`, `upvotes Upvote[]`, `comments DeckComment[]`. Index on `[ownerId]`.
- `DeckComment`: `id` (uuid), `entryId` (uuid, `onDelete: Cascade`), `authorId` (uuid nullable, `onDelete: SetNull` — always stored internally for admin moderation even when posted anonymously), `kind` (`"comment"` | `"funny"` | `"memorable"`, default `"comment"`), `isAnonymous` (boolean, default `false`), `content` (string, 1–500 trimmed chars), `createdAt`. Index on `[entryId, createdAt]`.
- `Ballot`: `id` (uuid), `awardId` (uuid), `entryId` (uuid), `memberId` (uuid), `rank` (Int — 1, 2, or 3), `createdAt`, `updatedAt`.
  - `@@unique([awardId, memberId, rank])`
  - `@@unique([awardId, memberId, entryId])`
- `Upvote`: `id` (uuid), `awardId` (uuid), `entryId` (uuid), `memberId` (uuid), `createdAt`.
  - `@@unique([awardId, entryId, memberId])`
- `VoteEvent`: `id` (uuid), `memberName` (string snapshot), `memberColor` (string), `awardTitle` (string snapshot), `commanderName` (string snapshot), `action` (string: `rank_1` | `rank_2` | `rank_3` | `unrank` | `unseal` | `withdraw` | `upvote` | `remove_upvote`), `createdAt`. Index on `[createdAt]`.

## 4. API Contract (all `/api/*`, JSON, zod-validated)
- `GET /api/bootstrap` → `{ members, awards, entries, recentEvents, totalsByAward, overallLeader, overallStandings, overallSealedCount, revealThreshold, viewerVotedAwardIds, totalEnvelopesSealed, isAdmin }`.
- `POST /api/members` `{ name }` → creates member with next palette color; 409 if name (case-insensitive) already exists.
- `GET /api/scryfall/autocomplete?q=...` → proxied Scryfall commander/name suggestions (cached, 110ms+ spacing, User-Agent `MTGVote2026/1.0`).
- `POST /api/entries` `{ actorId, scryfallName, ownerId, deckName?, tagline? }` → resolves card server-side via Scryfall (`/cards/named?exact=...`, handle `card_faces[0]` DFC art), stores Entry. Friendly 400 if not found.
- `PATCH /api/entries/:id` `{ actorId, ownerId?, deckName?, tagline? }` / `DELETE /api/entries/:id` `{ actorId, adminToken? }` (submitter, owner, or admin can edit/delete; cascade removes ballots/upvotes/comments). Every serialized `EntryDTO` includes `commentCount: number`.
- `GET /api/entries/:id/comments` → `{ comments: DeckCommentDTO[] }` ordered newest-first. Server-enforced anonymity: when `isAnonymous === true` and requester is not an authenticated admin, returns `author: null` and never exposes `authorId`; named comments return `author: { name, color }`. When `isAdminAuthenticated()`, includes `realAuthor: { id, name } | null` on every comment for moderation.
- `POST /api/entries/:id/comments` `{ actorId, kind: "comment"|"funny"|"memorable", isAnonymous: boolean, content: 1..500 trimmed }` → validates entry & actor exist, rejects identical posts by the same member on the same entry within 60s (409), never emits a `VoteEvent`, returns `201` with the public `DeckCommentDTO`.
- `DELETE /api/entries/:id/comments` `{ commentId, actorId? }` → allowed when `actorId === comment.authorId` or `isAdminAuthenticated()`, else `403`.
- `PUT /api/awards/:awardId/ballot` `{ actorId, ranks: { "1": entryId|null, "2": entryId|null, "3": entryId|null } }` → transactional replace of voter's Top 3 for that award; removes any conflicting upvotes in same transaction; logs `VoteEvent`s.
- `DELETE /api/awards/:awardId/ballot` `{ actorId, includeUpvotes?: boolean }` → idempotent transactional ballot unseal/withdrawal for `(awardId, actorId)`: snapshots real commander names into `VoteEvent` (`action: "unseal"` / `"remove_upvote"`), deletes the voter's Top 3 ballots for that award (and standalone Table Salt upvotes only when `includeUpvotes === true`), automatically re-seals standings when supporter count drops below 3, and returns fresh `getAwardResultsData(awardId, actorId)` plus `{ unsealed: true, removedBallots, removedUpvotes }`.
- `POST /api/awards/:awardId/upvote` `{ actorId, entryId }` / `DELETE /api/awards/:awardId/upvote` `{ actorId, entryId }` → toggles Table Salt upvote; 409 if entry is in actor's Top 3 for that award.
- `GET /api/awards/:awardId/results` → `{ award, awardIndex, totalAwards, prevAwardId, nextAwardId, entries, standings (revealed only: voteCount >= 3), sealedCount, revealThreshold, recentEvents (neutral/redacted), viewerBallot, viewerUpvotedEntryIds }`.
- `GET /api/events?limit=20` → live activity feed.
- `POST /api/admin/login` `{ pin }` → sets httpOnly `jankies_admin` cookie if pin matches `ADMIN_PIN`; `POST /api/admin/logout` clears it.
- `POST /api/admin/awards` `{ title, citation }` (admin-only) → creates a new award category with `sortOrder = max(sortOrder) + 1` inside a transaction and returns `201` with `{ award, awards }`.
- `PUT /api/admin/awards` `{ awards: [{ id, title, citation, sortOrder }] }` (admin-only); `PATCH /api/admin/entries/:id` (admin-only); `GET /api/admin/roster` (admin-only: voter attendance roll, raw award oversight, and recent `DeckComment` moderation feed with `realAuthor`).

## 5. UI Routes & Experience
- **Global Chrome:** Compact 62px sticky header (`58px` on mobile) with `⚄ Jankies` wordmark, `Awards`, `Standings`, `Hall of Jank` links (plus `Vault` on desktop and in footer), and one bordered Sign-in / player pill. No marquee tickers, no snow toggle, no glassmorphism.
- `/` — **Bracket Battle Lobby:**
  - Split hero: static live status line + giant two-line `Bungee` wordmark (`THE 2026 / JANKIES` with hot-pink hard offset shadow) + casual English punchline + skewed lime `Start voting →` CTA on the left; skewed cyan/pink VS commander matchup cards + `VS` badge + stepped lime Salt Meter on the right.
  - Grid of 11 horizontal **Award Cards** cycling cyan / lime / pink top accent bars, with thumbnail art/mascot on the left and round number, Bungee title, citation, and revealed leader or locked status on the right.
  - Overall "Deck of the Year" ice-white callout spotlight + live Table Wire activity feed below.
- `/awards/[id]` — **Award Voting Stage:**
  - Prev/Next round controls, framed 16:9 award key art (or arcade mascot fallback), Bungee title + citation, and arcade 1st/2nd/3rd podium blocks (or Locked Standings panel).
  - Seeded-shuffled nominee gallery with art crops, owner pill, 💬 Table Talk badge, `1st / 2nd / 3rd` rank buttons, and `🧂 Table Salt` upvote button.
  - Desktop sticky ice-white **Your Top 3** ballot sheet (drag-and-drop reorder, up/down/remove, lime `SEAL BALLOT` CTA, and `🔓 Unseal` popover offering `Edit & re-seal` or `Withdraw ballot` with optional Table Salt removal). Mobile gets a solid sticky bottom Top-3 dock with commander names, `×` remove badges, `SEAL BALLOT`, and `🔓 Unseal`.
  - Live category standings table with stepped score meters.
- `/ceremony` — **Live Standings:** `ScrollableTabStrip` across Overall + all categories, Dramatic Reveal Mode toggle, arcade podium blocks, direct `🔓 Unseal Ballot` deep-links (`/awards/[id]?unseal=1`), and stepped-meter standings table.
- `/hall` — **Hall of Jank:** filter all nominated commanders by search, mana colors, category showcase (`ScrollableTabStrip`), or pilot; inspect dossier & Table Talk; inline edit or double-confirm delete own submissions.
- `/admin` — **Admin Vault:** PIN login, edit/reorder all categories (`SAVE ALL {count} CATEGORIES`), `+ Add category` inline creator (`POST /api/admin/awards`), edit/delete entries, moderate Table Talk comments with real authors revealed, view voter attendance roll, and typed-confirm vote reset.

## 6. Seed Data
- Seed **11 awards** (idempotent insert when table empty, never overwriting admin edits on restart):
  1. Saltmine Employee of the Month — *The deck nobody wants to sit next to ever again.*
  2. "Wait, That's Legal?" — *Most horrifying abuse of the Magic rules.*
  3. The Grinch Who Stole Turn 4 — *Most efficient Stax / resource denial.*
  4. Cardboard Overlord — *Most expensive deck that still lost to a precon.*
  5. "I Swear It's a Casual 7" — *Biggest power-level liar at the table.*
  6. The Christmas Tree — *Blingiest, foil-est, hardest-to-shuffle deck.*
  7. "Wait, Whose Turn Is It?" — *Longest turns; consumed the most table oxygen.*
  8. Poverty Engine — *Scariest power level achieved on a takeaway-lunch budget.*
  9. "Why Do You Have Three of Those?" — *Most suspicious pet cards / spell selection.*
  10. MVP (Most Valuable Potato) — *Overall 2026 table chaos agent.*
  11. The Longest Turn Deck — *"Hold on, let me check one more line." Most analysis-paralysis turn of 2026.*

## 7. Verification Gates (must pass before handoff)
1. `npx tsc --noEmit` — zero errors.
2. `npx vitest run` — all unit tests pass (scoring, 3-vote reveal, ballot unseal/withdraw, comments, shuffle + 11 award art slots, admin award creation).
3. `npm run build` — clean Next.js standalone production build.
4. Headless Chromium captures against `next start` (with mocked `/api/*` when local Postgres isn't running) verifying all routes at 1440×900 and 390×844, zero horizontal overflow, zero running ambient animations, zero console errors, and loaded self-hosted `Bungee` + `Space Grotesk` fonts.
