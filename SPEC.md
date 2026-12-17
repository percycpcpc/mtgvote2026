# THE 2026 JANKIES — Locked Product & Technical Spec

## 1. Owner's Locked Decisions (the law)
- **Concept:** "The 2026 Jankies" — a fancy, funny, ironic/hilarious MTG end-of-year awards website for an internal friend group. Overproduced Oscars gala meets kitchen-table Magic, with kitschy Christmas energy. NOT an app-like SaaS dashboard.
- **Art direction:** Cursed Awards Gala — deep velvet crimson, tarnished metallic gold, ivory parchment, art-deco arches, stage spotlights, falling snow, gold tinsel, 3D-tilting commander cards on golden pedestals, and 10 pre-generated 16:9 key-art hero banners (`public/awards/*.webp` with `.png` fallback via `lib/award-art.ts` + `AwardHeroBanner.tsx`, falling back gracefully to `LaurelCrest` + `AwardCategoryIcon` for custom awards with `sortOrder > 10`). Visual effects remain 60fps on mobile + desktop and respect `prefers-reduced-motion`.
- **Identity (no auth):** Exactly like `trademtg` — no Google login, no passwords for voters. On first visit: "Who are you, honored guest?" — pick an existing Member chip or create a new profile (name only, auto-assigned color from a 10-color palette). Remembered in `localStorage` (`actor` = member.id) and switchable via a header selector.
- **Entries:** Each entry = **Commander + Owner** (+ optional deck nickname + optional roast tagline). NO full decklists. Anyone can add entries. Commander lookup uses Scryfall autocomplete + exact card fetch (server-side proxy with cache + descriptive User-Agent). Assigning an entry to another member as owner is allowed (e.g. adding a friend's deck), submitter is recorded.
- **Awards:** 10 seeded awards (from the owner's 30 nominees; editable via Admin PIN). Each award has a prestigious/ironic title + a one-line citation.
- **Voting ("Podium + Hype"):**
  - Per award, each voter assigns a **Top 3**: rank 1 = 3 pts, rank 2 = 2 pts, rank 3 = 1 pt.
  - Voters can also **upvote** any other nominated entry in that award (+1 pt each).
  - An entry's **Award Score** = podium points + upvotes. Highest score wins the award (tie-break: more podium points, then more upvotes, then earlier entry creation).
  - Raw **upvote count** is also displayed separately as a "Salt / Hype" metric.
  - Ranking an already-upvoted entry automatically removes the upvote (podium replaces hype). Upvoting an entry currently in your Top 3 returns 409.
  - **Anti-Early-Domination (3-Vote Unseal Rule):** To prevent early bandwagoning, an entry's public score, medal breakdown, and standing in an award remain sealed until **at least 3 distinct voters** (`AWARD_REVEAL_THRESHOLD = 3`, computed as `rank1Count + rank2Count + rank3Count + upvoteCount`) support it in that award. Enforcement is strictly server-side (`lib/scoring.ts` + `lib/queries.ts`): unrevealed entries are excluded from public `standings`, `totalsByAward[id].leader`, `overallStandings`, and `overallLeader` (overall standings only accumulate points, upvotes, and `leadingAwardsCount` from awards where that entry reached 3+ votes). Public `recentEvents` redacts deck names and uses neutral action copy (e.g. "sealed a ballot", "amended a Top 3"). Viewers still see and freely edit their own 🥇🥈🥉 rank badges and upvote state on any entry; Admin Vault (`/admin`) retains raw oversight counts.
  - **Random Nominee Order:** Nominee grids on `/awards/[id]` and `/hall` are shuffled deterministically per viewer via `seededShuffle` (`lib/shuffle.ts`: FNV-1a + `mulberry32` + Fisher–Yates) using `${awardId}:${viewerId ?? "guest"}` (or `hall:${viewerId ?? "guest"}` on unfiltered Hall of Jank) so decks are not grouped by owner and 6s live polling never reshuffles cards. Revealed standings/podiums remain strictly ranked by score.
  - Self-voting allowed. Ballots editable anytime. **No deadline.**
- **Live results:** Public live tally (poll every ~6s while tab visible) showing revealed entries (3+ votes) and a Sealed Envelope state when no deck has reached 3 votes yet, plus a neutral "Whispers on the Red Carpet" activity feed.
- **Admin:** Secret admin PIN (`ADMIN_PIN` env var) unlocks Stage Manager: edit award titles/citations/order, edit/delete entries, view recent activity. No destructive reset button without inline double-confirm.

## 2. Tech Stack (pinned — proven on Railway)
- **Next.js 15** (App Router, `output: "standalone"`), **React 19**, **TypeScript 5.9**
- **Prisma 6** (`prisma` + `@prisma/client` pinned `6.19.0` — NEVER Prisma 7/8) + **PostgreSQL**
- **zod** for API input validation; **framer-motion@^12** for spring podium slots, card layout animations, modal transitions.
- **Vitest** for pure unit tests (scoring, ballot transitions, tie-breaking).
- Node 22 (`engines: { "node": ">=22" }`), multi-stage `Dockerfile` + `docker-entrypoint.sh` (runs `prisma migrate deploy` then idempotent seed then `node server.js`), modeled on Percy's `trademtg` Dockerfile (must copy `prisma/` and `scripts/` into runner stage).

## 3. Data Model (Prisma)
- `Member`: `id` (uuid), `name` (unique, 1–40 chars), `color` (hex from 10-color palette), `createdAt`. Relations: `ownedEntries Entry[] @relation("EntryOwner")`, `submittedEntries Entry[] @relation("EntrySubmitter")`, `ballots Ballot[]`, `upvotes Upvote[]`, `events VoteEvent[]`, `deckComments DeckComment[]`.
- `Award`: `id` (uuid), `title` (string), `citation` (string), `sortOrder` (Int, unique), `createdAt`. Relation: `ballots Ballot[]`, `upvotes Upvote[]`.
- `Entry`: `id` (uuid), `scryfallId` (string uuid), `commanderName` (string), `imageUrl` (string), `artCropUrl` (string), `setCode` (string), `colors` (String[] — color identity), `deckName` (string, default `""`), `tagline` (string, default `""`, max 160 chars), `ownerId` (uuid), `submittedById` (uuid), `createdAt`. Relations: `owner Member @relation("EntryOwner")`, `submittedBy Member @relation("EntrySubmitter")`, `ballots Ballot[]`, `upvotes Upvote[]`, `comments DeckComment[]`. Index on `[ownerId]`.
- `DeckComment`: `id` (uuid), `entryId` (uuid, `onDelete: Cascade`), `authorId` (uuid nullable, `onDelete: SetNull` — always stored internally for Committee moderation even when posted anonymously), `kind` (`"comment"` | `"funny"` | `"memorable"`, default `"comment"`), `isAnonymous` (boolean, default `false`), `content` (string, 1–500 trimmed chars), `createdAt`. Index on `[entryId, createdAt]`.
- `Ballot`: `id` (uuid), `awardId` (uuid), `entryId` (uuid), `memberId` (uuid), `rank` (Int — 1, 2, or 3), `createdAt`, `updatedAt`.
  - `@@unique([awardId, memberId, rank])`
  - `@@unique([awardId, memberId, entryId])`
- `Upvote`: `id` (uuid), `awardId` (uuid), `entryId` (uuid), `memberId` (uuid), `createdAt`.
  - `@@unique([awardId, entryId, memberId])`
- `VoteEvent`: `id` (uuid), `memberName` (string snapshot), `memberColor` (string), `awardTitle` (string snapshot), `commanderName` (string snapshot), `action` (string: `rank_1` | `rank_2` | `rank_3` | `unrank` | `unseal` | `withdraw` | `upvote` | `remove_upvote`), `createdAt`. Index on `[createdAt]`.

## 4. API Contract (all `/api/*`, JSON, zod-validated)
- `GET /api/bootstrap` → `{ members, awards, entries, recentEvents, totalsByAward }` (or split cleanly; entries include owner info).
- `POST /api/members` `{ name }` → creates member with next palette color; 409 if name (case-insensitive) already exists.
- `GET /api/scryfall/autocomplete?q=...` → proxied Scryfall commander/name suggestions (cached, 110ms+ spacing, User-Agent `MTGVote2026/1.0`).
- `POST /api/entries` `{ actorId, scryfallName, ownerId, deckName?, tagline? }` → resolves card server-side via Scryfall (`/cards/named?exact=...`, handle `card_faces[0]` DFC art), stores Entry. Friendly 400 if not found.
- `PATCH /api/entries/:id` `{ actorId, ownerId?, deckName?, tagline? }` / `DELETE /api/entries/:id` `{ actorId, adminToken? }` (submitter or admin can delete; cascade removes ballots/upvotes/comments). Every serialized `EntryDTO` includes `commentCount: number`.
- `GET /api/entries/:id/comments` → `{ comments: DeckCommentDTO[] }` ordered newest-first. Server-enforced anonymity: when `isAnonymous === true` and requester is not an authenticated admin, returns `author: null` and never exposes `authorId`; named comments return `author: { name, color }`. When `isAdminAuthenticated()`, includes `realAuthor: { id, name } | null` on every comment for moderation.
- `POST /api/entries/:id/comments` `{ actorId, kind: "comment"|"funny"|"memorable", isAnonymous: boolean, content: 1..500 trimmed }` → validates entry & actor exist, rejects identical posts by the same member on the same entry within 60s (409), never emits a `VoteEvent`, returns `201` with the public `DeckCommentDTO`.
- `DELETE /api/entries/:id/comments` `{ commentId, actorId? }` → allowed when `actorId === comment.authorId` or `isAdminAuthenticated()`, else `403`.
- `PUT /api/awards/:awardId/ballot` `{ actorId, ranks: { "1": entryId|null, "2": entryId|null, "3": entryId|null } }` → transactional replace of voter's Top 3 for that award; removes any conflicting upvotes in same transaction; logs `VoteEvent`s.
- `DELETE /api/awards/:awardId/ballot` `{ actorId, includeUpvotes?: boolean }` → idempotent transactional ballot unseal/withdrawal for `(awardId, actorId)`: reads existing ballots (and upvotes when `includeUpvotes === true`) to snapshot real commander names into `VoteEvent` (`action: "unseal"` / `"remove_upvote"`), deletes the voter's Top 3 ballots for that award (and standalone Table Salt upvotes only when `includeUpvotes === true`), never affects other voters or awards, automatically re-seals standings when supporter count drops below `AWARD_REVEAL_THRESHOLD` (3), and returns fresh `getAwardResultsData(awardId, actorId)` plus `{ unsealed: true, removedBallots, removedUpvotes }`.
- `POST /api/awards/:awardId/upvote` `{ actorId, entryId }` / `DELETE /api/awards/:awardId/upvote` `{ actorId, entryId }` → toggles upvote; 409 if entry is in actor's Top 3 for that award.
- `GET /api/awards/:awardId/results` → `{ award, awardIndex, totalAwards, prevAwardId, nextAwardId, entries, standings (revealed only: voteCount >= 3), sealedCount, revealThreshold, recentEvents (neutral/redacted), viewerBallot, viewerUpvotedEntryIds }`.
- `GET /api/events?limit=20` → live activity feed.
- `POST /api/admin/login` `{ pin }` → sets httpOnly `jankies_admin` cookie if pin matches `ADMIN_PIN`; `POST /api/admin/logout` clears it.
- `PUT /api/admin/awards` `{ awards: [{ id, title, citation, sortOrder }] }` (admin-only); `PATCH /api/admin/entries/:id` (admin-only); `GET /api/admin/roster` (admin-only: voter attendance roll, raw award oversight, and recent `DeckComment` moderation feed with `realAuthor`).

## 5. UI Routes & Experience
- `/` — **The Red Carpet Lobby:**
  - Canvas falling snow, velvet-curtain + art-deco gold frame, grand gold-shimmer marquee "THE 2026 JANKIES", script subtitle "An Unreasonably Prestigious Ceremony Honoring Commander Decks".
  - Profile picker modal ("Who are you, honored guest?") on first visit; header badge with member color + switch button.
  - Overall "Deck of the Year" spotlight (highest combined score across all awards, or elegant empty state prompting first nomination).
  - Grid of 10 **Award Plaques** (engraved gold frames, laurel SVG, nominee count, current leader mini-card + score, total votes). Click → `/awards/[id]`.
  - Live **"Whispers on the Red Carpet"** ticker/feed of recent votes.
- `/awards/[id]` — **Award Ceremony Stage:**
  - Dramatic spotlight header with award title + citation.
  - Top 3 podium pedestals (gold/silver/bronze) + full nominee gallery of 3D-tilting commander cards (mouse/pointer tilt + gold-foil holo sheen, owner color badge, deck nickname, roast tagline, score breakdown `3/2/1 + ❤️N`).
  - **Your Ballot** panel: 3 gold-framed slots (🥇/🥈/🥉). Click a card to fill next open slot (or assign/unassign via slot buttons); drag-and-drop reorder on desktop if smooth, tap-to-assign fallback on mobile. Mobile gets a sticky bottom ballot dock. Confetti/tinsel burst + toast on save. Once a ballot is sealed (`hadSavedBallot`), both the desktop "Your Ballot" panel and the mobile sticky ballot dock show a visible **🔓 Unseal** control next to the sealed state; clicking it opens a compact inline confirmation popover (no native `confirm`/`alert`) offering **Edit & re-seal** (unlocks picks into draft mode with `RE-SEAL BALLOT` CTA once dirty; canceling/reloading leaves saved state untouched) or **Withdraw ballot** (`DELETE /api/awards/:awardId/ballot`, resets dock to empty draft, shows withdraw toast, never fires confetti) with an optional default-OFF toggle to also remove standalone Table Salt upvotes in that category. Ceremony (`/ceremony`) links sealed categories directly back to `/awards/[id]?unseal=1` with the ballot dock unlocked.
  - **Live Standings** board showing rank movements / scores, updating every ~6s.
  - **Nominate a Commander** dialog: Scryfall autocomplete with card art preview, owner select (default = self), optional deck nickname + roast tagline.
- `/hall` — **Hall of Jank:** browse/filter all submitted commanders by owner or color identity; edit/delete your own submissions.
- `/admin` — **Stage Manager:** PIN login, edit the 10 awards' titles/citations/order, edit/delete any entry.
- Global: no native `alert`/`confirm`/`prompt`; inline confirms + styled toasts; dark velvet theme; responsive at 390px and 1440px; accessible focus states and `prefers-reduced-motion` support.

## 6. Seed Data
- Seed the **10 awards** (idempotent upsert by `sortOrder`, never overwriting admin edits on restart — insert only when table empty):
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
- Optional demo entries (flagged `isDemo` or clearly named under demo member `Demo Guest`) so first load isn't empty; easy to delete in admin panel.

## 7. Verification Gates (must pass before handoff)
1. `npx tsc --noEmit` — zero errors.
2. `npx vitest run` — unit tests covering scoring math (3/2/1 + upvotes), 3-vote reveal threshold & overall filtering, seeded shuffle determinism/non-mutation, rank replacement, upvote→rank migration, 409 upvote-on-ranked guard, tie-breaking.
3. `npm run build` — clean Next.js standalone production build.
4. Local smoke with SQLite? No — use a local Postgres via Docker if available, or verify API + UI against a temporary Railway ephemeral environment. Builder must verify `next build` + headless screenshots of all routes using mock/fixture data if local Postgres isn't available, and report exact commands + screenshot paths.
