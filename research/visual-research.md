# THE 2026 JANKIES — Visual Research, Art Direction & UX Contract

> **Working Domain:** `mtgvote2026.crimsondesign.pro`  
> **Aesthetic North Star:** **"Cursed Awards Gala"** — overproduced 98th Academy Awards telecast meets chaotic kitchen-table Commander night, draped in kitschy holiday tinsel and deadpan prestige.  
> **Implementation Mandate:** 100% code-generated CSS, inline SVG, and HTML5 `<canvas>` (zero paid stock imagery; commander art pulled dynamically from Scryfall card art crops or uploaded deck art inside code-rendered ornate frames).

---

## 1. Visual Philosophy & Guardrails

| Do (The Jankies Way) | Don't (Boring SaaS Anti-Patterns) |
| --- | --- |
| Deep stage-velvet crimson (`#4a0812`) with vignette curtains and overhead theatrical spotlights | Flat slate-gray (`#0f172a`) or sterile white dashboard cards |
| Tarnished metallic gold (`#c9a227` / `#f2d675` / `#8a6a14`) with specular bevels, Art-Deco double hairlines, and engraved serif caps | Generic purple-indigo Tailwind buttons or neon cyber-gradients |
| Deadpan prestigious copy (*"The Committee of Salt"*, *"Seal Official Ballot"*) paired with absurd awards | Dry corporate microcopy (*"Submit form"*, *"No items found"*, *"Item saved"*) |
| 3D-tilting Commander cards on golden podiums with subtle prismatic foil sheen | Flat rectangular thumbnail lists with tiny unreadable card text |
| Kitschy Christmas gala atmosphere: gentle falling snow canvas, subtle gold tinsel swags, warm champagne glow | Loud green-and-red cartoon Santa clip art that breaks the Oscars illusion |

### Reference Mockups
- Desktop Lobby (1440px): [`ref-01-lobby-desktop.png`](./ref-01-lobby-desktop.png)
- Desktop Award Stage (1440px): [`ref-02-award-stage-desktop.png`](./ref-02-award-stage-desktop.png)
- Mobile Award Stage & Sticky Ballot Dock (390×844): [`ref-03-mobile-ballot.png`](./ref-03-mobile-ballot.png)
- Desktop Live Ceremony & Podium Leaderboard (1440px): [`ref-04-ceremony-leaderboard.png`](./ref-04-ceremony-leaderboard.png)

---

## 2. Color System & Design Tokens

Every color is anchored in the dark theatrical palette so gold foil and Commander card art pop with unmistakable stage contrast.

### Core Palette Tokens

```css
:root {
  /* === Stage & Velvet Surfaces === */
  --bg-obsidian:        #14090b; /* Deep walnut/charcoal shadow, header bars, outer stage floor */
  --bg-velvet-deep:     #26090e; /* Elevated award plaques, nominee cards, ledger panels */
  --bg-velvet-mid:      #380a13; /* Hover elevation for cards & interactive slots */
  --bg-velvet-crimson:  #4a0812; /* Primary stage backdrop & velvet curtain base */
  --bg-velvet-ruby:     #6b0f1e; /* Lit curtain folds, radial spotlight core, active velvet accents */

  /* === Tarnished Metallic Gold === */
  --gold-shadow:        #5c450a; /* Deep engraved crevice & bottom bevel shadow */
  --gold-antique:       #8a6a14; /* Tarnished brass borders, muted ornaments, 3rd-place trim */
  --gold-primary:       #c9a227; /* Primary gold hairlines, icons, headings, active rings */
  --gold-champagne:     #f2d675; /* Specular sheen peak, spotlight highlights, 1st-place glow */
  --gold-pale:          #fbf0c4; /* Ultra-bright gleam glint (hover sweeps & foil sparkles) */

  /* === Warm Parchment & Typography === */
  --ink-ivory:          #f7f0e1; /* Primary text on dark velvet (WCAG AAA on #14090b & #26090e) */
  --ink-linen:          #d4c3a3; /* Secondary captions, italic taglines, inactive nav links */
  --ink-muted:          #9e8878; /* Subtle timestamps, disabled hints, dashed empty slots */
  --ink-on-gold:        #1a0a0c; /* High-contrast dark walnut ink on metallic gold CTA buttons */

  /* === Functional & Festive Accents (Use Sparingly: <10% visual area) === */
  --accent-heart:       #e11d48; /* Heart upvote button fill / active burst */
  --accent-heart-glow:  rgba(225, 29, 72, 0.42);
  --accent-holly:       #18422b; /* Deep festive evergreen for "Ballot Sealed" & holly flourishes */
  --accent-holly-light: #34d399; /* Crisp checkmarks / live-online dot inside dark holly pill */
  --accent-silver:      #cbd5e1; /* 2nd-place medal trim (champagne-tinted silver) */
  --accent-bronze:      #cd7f32; /* 3rd-place medal trim */
  --accent-salt-warn:   #f59e0b; /* "Recount / Audit" comedy warning toasts */

  /* === Translucent Overlays === */
  --glass-obsidian:     rgba(20, 9, 11, 0.88);   /* Sticky mobile ballot dock & top bar */
  --gold-border-subtle: rgba(201, 162, 39, 0.32); /* Inner frame lines & table dividers */
  --gold-border-strong: rgba(201, 162, 39, 0.78); /* Primary plaque border & focused inputs */
  --spotlight-warm:     rgba(242, 214, 117, 0.16);
}
```

### Contrast Verification
- `--ink-ivory` (`#f7f0e1`) on `--bg-velvet-deep` (`#26090e`): **15.8:1** (AAA)
- `--ink-linen` (`#d4c3a3`) on `--bg-velvet-deep` (`#26090e`): **10.4:1** (AAA)
- `--gold-champagne` (`#f2d675`) on `--bg-obsidian` (`#14090b`): **13.5:1** (AAA)
- `--ink-on-gold` (`#1a0a0c`) on `--gold-primary` (`#c9a227`): **7.9:1** (AAA)
- Never place `--gold-antique` (`#8a6a14`) small body text directly on `--bg-velvet-crimson` (`#4a0812`); reserve `--gold-antique` for decorative hairlines, borders, and gradient stops.

---

## 3. Typography System (Google Fonts)

Load four tightly scoped faces via `next/font/google` (or Google Fonts `<link>` with `display=swap`):

| Role | Font Family | Weights / Styles | Usage & Styling Rules |
| --- | --- | --- | --- |
| **Gala Marquee Logo** | `Cinzel Decorative` | `700`, `900` | Exclusively for **"THE 2026 JANKIES"** hero wordmark and ceremony title banners. Uppercase, `letter-spacing: 0.08em`. |
| **Award & Section Headers** | `Cinzel` | `600`, `700`, `800` | Award plaque titles, category stage headers, podium ranks (`1ST`, `2ND`, `3RD`), primary gold CTA buttons. Always uppercase with tracking `0.08em–0.14em`. |
| **Prestigious Editorial** | `Playfair Display` | `500i`, `600`, `600i` | Deadpan award descriptions (*"The deck nobody wants to sit next to ever again."*), nominee deck names, ceremony callouts. |
| **Kitschy Gala Script** | `Great Vibes` | `400` | Decorative ribbon flourishes ONLY (*"And the Janky goes to..."*, *"Official Ballot"*, *"Annual Holiday Edition"*). Never smaller than `22px`; never used for clickable labels or dense copy. |
| **UI Body & Telemetry** | `DM Sans` | `400`, `500`, `700` | Pilot badges, upvote counts, leaderboard tables, timestamps, ticker text, admin controls. Apply `font-variant-numeric: tabular-nums` to all vote counts, point totals, and timers. |

### Fluid Type Scale (Desktop 1440px → Mobile 390px)

```css
:root {
  --text-marquee:    clamp(2.25rem, 5.2vw, 4.75rem);  /* 36px → 76px, lh 1.05 */
  --text-stage-h1:   clamp(1.625rem, 3.2vw, 3rem);    /* 26px → 48px, lh 1.12 */
  --text-plaque-h2:  clamp(1.125rem, 1.5vw, 1.375rem);/* 18px → 22px, lh 1.25 */
  --text-script:     clamp(1.375rem, 2.2vw, 2rem);    /* 22px → 32px, lh 1.2  */
  --text-subtitle:   clamp(0.95rem, 1.15vw, 1.125rem);/* 15px → 18px, lh 1.45 */
  --text-body:       0.9375rem;                       /* 15px, lh 1.5         */
  --text-badge:      0.75rem;                         /* 12px uppercase, ls 0.1em */
  --text-micro:      0.6875rem;                       /* 11px ticker / tabular meta */
}
```

---

## 4. Spacing, Elevation & Art-Deco Borders

### Spacing & Radius Tokens
- **Base grid:** `4px` spatial unit (`4, 8, 12, 16, 20, 24, 32, 48, 64, 96`).
- **Container max-width:** `1320px` (within 1440px desktop viewport, leaving `60px` outer stage curtain wings visible on each side).
- **Mobile horizontal gutter:** `16px`.
- **Corner radii:** Deliberately architectural & sharp-chamfered (NOT bubbly SaaS `rounded-2xl`):
  - Plaques & Ballot Panels: `6px` outer radius with a `2px` inset inner border frame (`inset: 6px`).
  - Commander TCG Card Frames: `10px` (authentic Magic card corner geometry, aspect ratio `63 / 88` ≈ `0.716`).
  - CTA Buttons & Rank Pills: `4px` beveled plaques (or pill `9999px` strictly for heart upvote counters & voter identity tags).

### Double-Hairline Art-Deco Plaque Border Recipe

Every award plaque, ballot envelope, and leaderboard table uses a signature double-gold frame with corner diamond accents (zero raster images):

```css
.jankies-plaque {
  position: relative;
  background:
    radial-gradient(120% 80% at 50% 0%, rgba(107, 15, 30, 0.55) 0%, rgba(38, 9, 14, 0.96) 65%),
    var(--bg-velvet-deep);
  border: 1px solid var(--gold-border-strong);
  border-radius: 6px;
  box-shadow:
    inset 0 1px 0 rgba(242, 214, 117, 0.35),
    inset 0 0 0 5px var(--bg-velvet-deep),
    inset 0 0 0 6px var(--gold-border-subtle),
    0 18px 40px -12px rgba(0, 0, 0, 0.75);
}

/* Corner Art-Deco diamond pips using pure CSS linear-gradients or 12x12 inline SVG */
.jankies-plaque::before {
  content: "";
  position: absolute;
  inset: 3px;
  pointer-events: none;
  background:
    linear-gradient(135deg, var(--gold-primary) 50%, transparent 50%) top left / 8px 8px no-repeat,
    linear-gradient(225deg, var(--gold-primary) 50%, transparent 50%) top right / 8px 8px no-repeat,
    linear-gradient(45deg,  var(--gold-primary) 50%, transparent 50%) bottom left / 8px 8px no-repeat,
    linear-gradient(315deg, var(--gold-primary) 50%, transparent 50%) bottom right / 8px 8px no-repeat;
  opacity: 0.75;
}
```

---

## 5. Signature Code-Generated Material Recipes

### 5.1 Tarnished Metallic Gold-Foil Gradient (Text, Buttons & Podium Trim)

A multi-stop anisotropic brass gradient that avoids flat yellow mud by alternating dark burnished bronze (`#8a6a14`) with bright champagne specular bands (`#f2d675`):

```css
/* Gold foil display text (Marquee, Category H1, Trophy numerals) */
.text-gold-foil {
  background: linear-gradient(
    180deg,
    #fbf0c4 0%,
    #f2d675 22%,
    #c9a227 48%,
    #8a6a14 68%,
    #d4ae3a 88%,
    #f2d675 100%
  );
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  filter: drop-shadow(0 2px 0 rgba(20, 9, 11, 0.95))
          drop-shadow(0 6px 18px rgba(201, 162, 39, 0.28));
}

/* Beveled metallic gold CTA button ("SEAL & CAST BALLOT") */
.btn-gold-foil {
  position: relative;
  overflow: hidden;
  background: linear-gradient(
    135deg,
    #8a6a14 0%,
    #c9a227 24%,
    #f2d675 48%,
    #fbf0c4 52%,
    #c9a227 74%,
    #8a6a14 100%
  );
  color: var(--ink-on-gold);
  font-family: "Cinzel", serif;
  font-weight: 800;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  border: 1px solid #fbf0c4;
  border-radius: 4px;
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.65),
    inset 0 -2px 0 rgba(92, 69, 10, 0.75),
    0 8px 24px rgba(0, 0, 0, 0.6),
    0 0 20px rgba(201, 162, 39, 0.25);
  transition: transform 180ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 180ms ease;
}

/* Animated diagonal specular glint on hover */
.btn-gold-foil::after {
  content: "";
  position: absolute;
  inset: -40% -120%;
  background: linear-gradient(
    105deg,
    transparent 40%,
    rgba(255, 255, 255, 0.65) 50%,
    transparent 60%
  );
  transform: translateX(-60%);
  transition: transform 650ms cubic-bezier(0.22, 1, 0.36, 1);
}
.btn-gold-foil:hover::after {
  transform: translateX(60%);
}
```

### 5.2 Deep Velvet Backdrop, Stage Curtains & Overhead Spotlights

Achieves lush theater depth using layered CSS gradients + a tiny inline SVG fractal-noise texture (zero external image downloads):

```css
.gala-stage-bg {
  background-color: var(--bg-obsidian);
  background-image:
    /* Overhead twin theatrical spotlights */
    radial-gradient(60% 42% at 50% 0%, rgba(242, 214, 117, 0.16) 0%, rgba(107, 15, 30, 0.35) 38%, transparent 72%),
    /* Left & right velvet stage curtain drapes (vertical fold cadence) */
    linear-gradient(90deg,
      rgba(20, 9, 11, 0.92) 0%,
      rgba(74, 8, 18, 0.85) 3.5%,
      rgba(107, 15, 30, 0.65) 5.5%,
      rgba(38, 9, 14, 0.7) 8%,
      rgba(74, 8, 18, 0.4) 11%,
      transparent 16%,
      transparent 84%,
      rgba(74, 8, 18, 0.4) 89%,
      rgba(38, 9, 14, 0.7) 92%,
      rgba(107, 15, 30, 0.65) 94.5%,
      rgba(74, 8, 18, 0.85) 96.5%,
      rgba(20, 9, 11, 0.92) 100%
    ),
    /* Core deep velvet crimson base */
    radial-gradient(100% 90% at 50% 25%, #6b0f1e 0%, #4a0812 42%, #14090b 100%);
}

/* Art-Deco sunburst arch behind hero marquee & 1st-place podium */
.deco-sunburst {
  background: repeating-conic-gradient(
    from -90deg at 50% 100%,
    rgba(201, 162, 39, 0.10) 0deg 2deg,
    transparent 2deg 9deg
  );
  mask-image: radial-gradient(75% 90% at 50% 100%, black 0%, transparent 72%);
}
```
*Velvet nap micro-grain:* Apply a `::before` pseudo-element at `opacity: 0.045` using an inline data-URI SVG `<feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2"/>` with `mix-blend-mode: overlay` and `pointer-events: none`.

### 5.3 3D-Tilting Commander Card + Holographic Foil Shimmer

Commander cards are the emotional stars of the UI. Each card tracks pointer position via two CSS custom properties (`--rx`, `--ry` in degrees, `--mx`, `--my` in `%`) updated via `requestAnimationFrame` on desktop pointer move (and gentle sinusoidal ambient drift on mobile/touch where hover isn't available):

```css
.tcg-card-stage {
  perspective: 900px;
}

.tcg-card {
  --rx: 0deg;
  --ry: 0deg;
  --mx: 50%;
  --my: 50%;
  position: relative;
  aspect-ratio: 63 / 88;
  border-radius: 10px;
  transform-style: preserve-3d;
  transform: rotateX(var(--rx)) rotateY(var(--ry)) translateZ(0);
  transition: transform 220ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 220ms ease;
  border: 2px solid var(--gold-primary);
  background: var(--bg-obsidian);
  box-shadow:
    0 20px 35px -10px rgba(0, 0, 0, 0.85),
    0 0 0 1px rgba(242, 214, 117, 0.4) inset;
  will-change: transform;
}

/* Holographic MTG foil rainbow sheen */
.tcg-card__foil {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  pointer-events: none;
  background:
    /* Specular spotlight following cursor */
    radial-gradient(
      circle at var(--mx) var(--my),
      rgba(251, 240, 196, 0.52) 0%,
      rgba(242, 214, 117, 0.18) 24%,
      transparent 58%
    ),
    /* Prismatic foil band */
    linear-gradient(
      118deg,
      transparent 15%,
      rgba(147, 197, 253, 0.28) 32%,
      rgba(249, 168, 212, 0.26) 46%,
      rgba(242, 214, 117, 0.36) 54%,
      rgba(167, 243, 208, 0.25) 66%,
      transparent 84%
    );
  background-size: 100% 100%, 240% 240%;
  background-position: 0 0, calc(var(--mx) * 0.8) calc(var(--my) * 0.8);
  mix-blend-mode: color-dodge;
  opacity: 0.35;
  transition: opacity 220ms ease;
}

.tcg-card:hover .tcg-card__foil,
.tcg-card[data-podium="1"] .tcg-card__foil {
  opacity: 0.85;
}
```

**Tilt limits & ergonomics:**
- Clamp `--rx` and `--ry` to `[-12deg, +12deg]` so card artwork never distorts illegibly.
- On `"The Christmas Tree"` category or 1st-place podium cards, amplify `.tcg-card__foil` base opacity to `0.65` with a slow `8s` idle specular sweep so bling decks visibly sparkle even untouched.
- Under `prefers-reduced-motion: reduce`, freeze `--rx: 0deg; --ry: 0deg` and disable animated sheen sweeps.

### 5.4 Falling Snow + Tinsel Glint `<canvas>` Specification

A lightweight, fixed full-viewport `<canvas aria-hidden="true">` layered behind interactive modals (`z-index: 15`, `pointer-events: none`).

- **Particle budget (strictly capped for mobile thermal/battery safety):**
  - Desktop (`>= 1024px`): **55 particles** max (45 soft ivory snow bokeh flakes + 10 tiny rotating gold tinsel flecks).
  - Mobile (`< 1024px`): **24 particles** max (20 snow flakes + 4 gold flecks).
- **Depth-layered physics (3 parallax bands):**
  - Far (`z = 0.4`): radius `1.2–2px`, opacity `0.25`, speed `14–22 px/s`.
  - Mid (`z = 0.75`): radius `2–3.5px`, opacity `0.48`, speed `24–38 px/s`, horizontal sine sway `amplitude 12px`.
  - Near (`z = 1.0`): radius `3.5–5px` soft radial gradient bokeh (`#f7f0e1` → transparent), opacity `0.65`, speed `40–55 px/s`.
  - Gold tinsel flecks: `2×6px` diamonds in `#f2d675` / `#c9a227` with gentle `sin(t)` tumble scale (`scaleX`).
- **Frame & lifecycle controls:**
  - Cap DPR to `Math.min(window.devicePixelRatio, 1.5)` to save GPU fill-rate on 3x iPhones.
  - Use delta-time (`dt = Math.min((now - prev) / 1000, 0.05)`) capped at **30 FPS** on mobile (`frameInterval = 33ms`) and **60 FPS** on desktop.
  - Pause the `requestAnimationFrame` loop automatically when `document.hidden === true` (`visibilitychange`).
  - **Reduced Motion Contract:** Check `window.matchMedia('(prefers-reduced-motion: reduce)')` on mount and on change. When `matches === true`, either render a single static starlight/snow frame once (no loop) or hide the canvas entirely.
  - Provide a tiny toggle icon (`❄ Snow`) in the footer/nav so friends on low-battery phones can turn off ambiance anytime.

### 5.5 Inline SVG Ceremonial Motifs (Zero External Assets)

All iconography and decorative accents are authored as crisp inline SVGs using a shared `<defs>` metallic linear gradient (`id="jankies-gold-grad"`):
1. **Laurel Wreath Crest:** Symmetrical pair of 9 stylized curved Art-Deco leaves wrapping the award category icon or 1st-place score pill.
2. **The Janky Chalice Trophy:** Geometric Art-Deco Oscar-meets-goblet silhouette with an absurdly tiny potato/mana-symbol crown embossed in the center.
3. **Top Valance Tinsel Swag:** Repeating scalloped SVG garlands draped beneath the top header bar with tiny alternating `#f2d675` warm fairy-light circles (`filter: drop-shadow(0 0 4px #f2d675)`) and `#18422b` holly sprigs.
4. **Art-Deco Fan Divider:** Centered hairline divider (`──── ◇ ◈ ◇ ────`) separating marquee from grid and podium from ledger.

---

## 6. Layout Anatomy (Desktop 1440px & Mobile 390px)

### 6.1 Global Chrome (Shared Across All Routes)

1. **Live "Red Carpet" Activity Ticker (`height: 32px` desktop / `28px` mobile):**
   - Pinned at very top, `--bg-obsidian` (`#14090b`) with `1px solid var(--gold-border-subtle)` bottom hairline.
   - Smooth CSS marquee (pauses on hover/focus; falls back to static single headline under `prefers-reduced-motion`) displaying live-updating friend activity, ballot counts, and comedy breaking alerts separated by `◆` gold diamonds.
2. **Gala Navigation Bar (`height: 64px` desktop / `56px` mobile):**
   - Translucent `--glass-obsidian` with `backdrop-filter: blur(10px)` and subtle scalloped gold tinsel trim hanging `6px` below on the Lobby page.
   - **Desktop Left:** Miniature gold laurel crest + `"THE 2026 JANKIES"` wordmark.
   - **Desktop Center:** 3 uppercase `Cinzel` links (`RED CARPET`, `LIVE CEREMONY`, `MY BALLOTS`) with an active animated gold diamond indicator underneath.
   - **Desktop Right:** Gold-bordered Voter Identity Pill (`GUEST: ALEX • 3/6 VOTED`) opening a quick ballot progress popover (plus subtle `"COMMITTEE"` icon for admin users).
   - **Mobile (`390px`):** Compact 3-zone header: contextual back link (`← LOBBY`) or crest on left, truncated gold `"2026 JANKIES"` center, Voter Pill (`ALEX`) on right; primary tab switching sits in a sleek top sub-pill bar on the lobby so it never collides with the sticky bottom ballot dock on award stages.

### 6.2 View 1: Red Carpet Lobby (`ref-01-lobby-desktop.png`)

- **Desktop (1440px):**
  - **Grand Gala Marquee Hero (`min-height: 380px`):** Centered within parted velvet curtain wings (`60px` each side). Layered `.deco-sunburst` arch + overhead spotlight cone. Stacked vertically: cursive script eyebrow (*"The Prestigious Kitchen-Table Commander Awards"*), monumental `Cinzel Decorative` gold-foil title **"THE 2026 JANKIES"**, italic `Playfair Display` deadpan deckline, and dual action bar (primary `.btn-gold-foil` **"CAST YOUR BALLOTS"** + ghost gold-outline **"LIVE STANDINGS"**).
  - **Award Plaques Grid:** `max-width: 1240px`, CSS Grid `repeat(3, minmax(0, 1fr))` with `24px` gap (`2 cols` on tablet `768–1100px`, `1 col` on mobile `<768px`).
  - **Plaque Card Anatomy (`min-height: 220px`):**
    - Top: centered category SVG icon nestled inside miniature gold laurel arms + status badge in top-right corner (`VOTE NOW` in gold outline, or `✓ BALLOT SEALED` in deep holly green `#18422b` with gold border).
    - Middle: uppercase `Cinzel` gold title + italic `Playfair Display` deadpan subtitle (2 lines max).
    - Bottom footer strip (separated by faint gold hairline): nominee count (`8 NOMINEES`) + miniature overlapping circular commander thumbnails + subtle `ENTER STAGE →` chevron.
- **Mobile (390px):**
  - Curtain wings narrow to `12px` vignette edges so content claims full `358px` width.
  - Hero compresses to `260px` height with stacked full-width gold CTA.
  - Plaques stack in 1 column (`14px` gap) with compact horizontal header (icon left, title+subtitle right) so 2.5 plaques fit above/near the fold.

### 6.3 View 2: Award Ceremony Stage (`ref-02-award-stage-desktop.png` & `ref-03-mobile-ballot.png`)

- **Desktop (1440px):**
  - **Upper Theatrical Stage (`padding: 36px 0 40px`):** Full-width spotlighted velvet stage with category eyebrow (`CATEGORY 1 OF 6`), laurel crest, gold-foil `H1` (**"SALTMINE EMPLOYEE OF THE MONTH"**), and italic tagline.
  - **Top-3 Live Podium Preview:** Directly beneath the title, 3 tiered Art-Deco gold pedestals (**2ND** left `height: 110px`, **1ST** center `height: 148px` with golden spotlight halo, **3RD** right `height: 92px`). Each holds a floating 3D-tilting Commander card (`width: 148px` for 1st, `124px` for 2nd/3rd) + brass nameplate underneath. *(If voting is hidden/blind before reveal, podium slots display sealed crimson-wax envelopes or dynamically reflect the voter's own Top-3 picks!)*
  - **Lower Two-Column Split (`display: grid; grid-template-columns: minmax(0, 1fr) 360px; gap: 28px; align-items: start`):**
    - **Left — Nominee Card Grid (`repeat(3, minmax(0, 1fr))`, `gap: 18px`):** Each `.jankies-plaque` nominee card displays:
      1. Interactive 3D-tilt Commander card portrait (Scryfall art crop or full-art frame with clean title banner, NO dense unreadable rules text at grid scale; click/tap opens a zoomed "Inspection Modal" with full decklist link & flavor pitch).
      2. Deck Title (`Playfair Display`, bold ivory) + Gold Pilot Badge (`PILOT: DAVE`).
      3. Bottom Action Strip: Crimson Heart Upvote button (`♥ 14`, independent lightweight applause reaction) + 3 tactile rank selector pills (`#1`, `#2`, `#3`). Active selected rank lights up in solid metallic gold with dark walnut ink.
    - **Right — Sticky "Your Official Ballot" Panel (`position: sticky; top: 88px`):**
      - Styled like an Oscars gold-rimmed velvet ballot envelope with `Great Vibes` *"Ranked Choice • Top 3"* subtitle.
      - Three stacked podium slots: **1ST PLACE (+3 PTS)**, **2ND PLACE (+2 PTS)**, **3RD PLACE (+1 PT)**. Filled slots show miniature card thumb, deck name, pilot, and `×` remove button; empty slots show a pulsing subtle dashed gold frame (`"Select your 3rd nominee..."`). Supports click-to-assign AND drag-and-drop reordering on desktop.
      - Bottom full-width `.btn-gold-foil` CTA: **"SEAL & CAST BALLOT"** (enables as soon as 1–3 slots are filled per rules, or prompts gently if partially empty).
- **Mobile (`390×844` — `ref-03-mobile-ballot.png`):**
  - **No side-by-side split.** The desktop Top-3 podium collapses into a slim spotlight banner (optional expandable "Current Leaders" drawer) so the voter reaches the Nominee Cards immediately without endless scrolling.
  - **Thumb-Friendly Horizontal-Split Nominee Cards (1 column, `12px` gap):**
    - Left (`92px` wide): crisp ornate Commander card thumbnail (`aspect-ratio: 63/88`) with subtle foil sheen.
    - Right (flex-grow): Deck title, `PILOT:` badge, and a dedicated **44px-tall minimum touch-target action bar** with Heart button (`♥ 14`) + spacious `1ST`, `2ND`, `3RD` gold-bordered pills (`min-width: 48px; min-height: 44px`).
  - **Sticky Bottom Top-3 Ballot Dock (`position: fixed; bottom: 0; inset-x: 0; z-index: 40`):**
    - Anchored with `padding-bottom: max(12px, env(safe-area-inset-bottom))`, `--glass-obsidian` background, `1px solid var(--gold-primary)` top rail with centered Art-Deco diamond ornament, and generous shadow lift.
    - **Row 1:** 3 equal compact horizontal podium slots side-by-side (`[1ST thumb]`, `[2ND thumb]`, `[3RD +]`). Tapping a filled slot scrolls to or removes that nominee; tapping an empty slot pulses unranked cards.
    - **Row 2:** Full-width `48px`-tall `.btn-gold-foil` CTA (**"SEAL MY BALLOT (2/3)"**).
    - Reserve `padding-bottom: 168px` on the page body so the last nominee card scrolls cleanly above the dock.

### 6.4 View 3: Live Ceremony Leaderboard & Winner Podium (`ref-04-ceremony-leaderboard.png`)

- **Purpose:** Cast onto a living-room TV / laptop screen during the Christmas party AND viewable live on phones as votes roll in.
- **Desktop (1440px):**
  - **Category Switcher Ribbon:** Horizontal gold-bordered pill tabs across all categories (plus an `"OVERALL GRAND PRIX"` view and a `"DRAMATIC REVEAL MODE"` button for the host/admin).
  - **Centerpiece Podium Theater (`min-height: 440px`):**
    - Converging twin warm golden spotlight beams behind a glowing gold Chalice Trophy & Laurel Wreath crest.
    - `Great Vibes` flourish (*"And the Janky goes to..."*) → huge embossed gold category title.
    - Elevated 3-tier Art-Deco gold podiums (`2ND` left, `1ST` center tallest with animated laurel halo + floating gold tinsel sparkles, `3RD` right), each crowned with a large 3D Commander card, pilot nameplate, and high-contrast gold score badge (`42 PTS • 19 ♥`).
  - **Official Academy Standings Ledger:** Full-width `.jankies-plaque` table below the podium for ranks `#4` through `#N`:
    - Columns: `RANK`, `NOMINATED DECK & PILOT` (with mini card avatar), `1ST-PLACE VOTES`, `TABLE SALT / ♥`, `TOTAL PTS` + metallic gold animated progress bar relative to leader.
  - **Comedy Audit Toast Slot (Bottom-Right):** Non-blocking floating gold-rimmed velvet card announcing live events or cheeky audit notes (*"Academy Audit: Dave voted for himself. The Committee is reviewing."*).
- **Mobile (390px):**
  - Podium scales cleanly with `1ST` full-width spotlighted card on top, followed by `2ND` and `3RD` side-by-side in a 2-column sub-row, then stacked standings rows below.

---

## 7. Motion & Interaction Language

All animations obey a single theatrical principle: **weighted velvet luxury + snappy spring physics** — never sluggish, never cheap bounce-spam. Every non-essential animation degrades gracefully under `@media (prefers-reduced-motion: reduce)`.

| Interaction | Trigger | Visual & Motion Choreography | Spec / Physics |
| --- | --- | --- | --- |
| **Card 3D Hover Tilt + Foil Sweep** | Pointer move over Commander card (desktop) | Card tilts smoothly toward cursor (`±12deg` max), specular foil radial hotspot tracks pointer, subtle gold underglow intensifies. | `rAF`-throttled CSS vars; return-to-rest `280ms cubic-bezier(0.22, 1, 0.36, 1)` |
| **Spotlight Sweep on Stage Enter / Reveal** | Route load or Host triggers "Reveal Winner" | Twin overhead CSS light cones sweep inward from `±38deg` to `±16deg` over `900ms`, illuminating the laurel crest; 1st-place card rises `24px` from shadow into full opacity + gold halo pulse. | `900ms cubic-bezier(0.16, 1, 0.3, 1)`; reduced-motion: simple `250ms` crossfade |
| **Spring-Based Rank Slot Assignment** | Click/tap `1ST`, `2ND`, or `3RD` on a nominee | Selected rank chip flashes champagne gold; card briefly elevates (`scale 1.02`), while the target Ballot Podium Slot pops in with a crisp spring settle (shared-element `layoutId` or FLIP clone flight from card to dock on desktop; snappy slot scale-in `0.85 → 1.0` on mobile). If a slot is displaced, the evicted card smoothly drops to unranked or swaps slots. | Spring `stiffness: 420, damping: 28, mass: 0.9` (~320ms settle) |
| **Heart Upvote ("Salt Applause")** | Tap/click `♥` button | Instant optimistic count increment (`tabular-nums` vertical digit roll), heart scales `1 → 1.32 → 1`, and emits 5 tiny crimson + gold micro-sparks (`CSS keyframes`, no heavy library). | `260ms` spring pop; debounced API sync |
| **Confetti & Gold Tinsel Burst on Cast** | Click **"SEAL & CAST BALLOT"** | Button text morphs to wax-seal checkmark (`BALLOT SEALED ✓`), velvet plaque briefly shimmers gold, and a dedicated burst fires **65 metallic gold, champagne, crimson, and holly-green foil rectangles/diamonds** from the button/dock coordinates onto the snow canvas with gravity + air-drag tumble. | 1.6s burst, `canvas` pool reuse; reduced-motion: static golden wax-seal glow + toast only |
| **Live Score Overtake (Ceremony)** | Realtime vote arrives on Leaderboard | Podium cards smoothly FLIP-reorder via spring layout animation; changed point totals pulse `--gold-pale` for `600ms`; Red Carpet ticker prepends the new event. | FLIP `stiffness: 300, damping: 30` |

---

## 8. Voice, Tone & UI Copy Bible

**Editorial Rule:** Write like a solemn, black-tie PricewaterhouseCoopers Oscars auditor who is forced to adjudicate a chaotic 1:00 AM Magic: The Gathering Commander pod after three eggnogs.

### Sample Award Categories
1. **SALTMINE EMPLOYEE OF THE MONTH** — *"The deck nobody wants to sit next to ever again."*
2. **THE CHRISTMAS TREE** — *"Blingiest, foil-est, hardest-to-shuffle deck."*
3. **THE GRINCH WHO STOLE TURN 4** — *"Most efficient Stax & resource denial."*
4. **MVP (MOST VALUABLE POTATO)** — *"Overall 2026 table chaos agent."*
5. **LIFETIME ACHIEVEMENT IN MANA SCREW** — *"Kept a two-lander. Regretted nothing."*
6. **BEST SUPPORTING KINGMAKER** — *"Accidental diplomacy at its finest."*

### Primary & Secondary Buttons
- Lobby Hero CTA: **`ENTER THE GALA`** / **`CAST YOUR BALLOTS`**
- Enter Category: **`INSPECT NOMINEES`** / **`ENTER STAGE →`**
- Cast Vote (3/3 filled): **`SEAL & CAST OFFICIAL BALLOT`**
- Cast Vote (partial, e.g. 2/3): **`SEAL BALLOT (2/3 SLOTS)`**
- Cast Vote (already voted): **`AMEND MY TESTIMONY`**
- Heart Button Aria/Tooltip: **`Applaud this monstrosity`**
- Ceremony Mode: **`UNVEIL THE ENVELOPE`**
- Share / Copy Link: **`SUMMON THE POD`**

### Empty States
- **Empty Ballot Panel (0/3 selected):**
  - Headline: *"An Unblemished Envelope"*
  - Body: *"Select up to three nominees from the floor to cement their infamy in Academy history."*
- **Category With Zero Nominees Yet:**
  - Headline: *"The Velvet Rope Awaits"*
  - Body: *"No decks have dared walk this red carpet yet. Nominate a crime against the format before the Committee intervenes."*
- **Pre-Reveal Blind Leaderboard:**
  - Headline: *"Envelopes Sealed Under Armed Goblin Guard"*
  - Body: *"Tallies are locked in the mahogany vault until the Master of Ceremonies opens the gala."*
- **Voter Hasn't Voted Anywhere Yet:**
  - Headline: *"Your Seat Is Getting Cold"*
  - Body: *"0 of 6 categories sealed. The Academy cannot certify 2026's greatest menace without your signature."*

### Toast Notifications & Red Carpet Ticker Lines
- **Ballot Cast Success:** *"Ballot sealed in crimson wax. The Academy thanks you for your petty honesty."*
- **Ballot Updated:** *"Amendment notarized. History has been quietly rewritten."*
- **Self-Vote Comedy Notice (if permitted):** *"Academy Audit: You just voted for your own deck. Bold. Shameless. Recorded."*
- **Heart Upvote Milestone:** *"Standing ovation of boos recorded for Dave's Blue Nightmare."*
- **Network / Retry Error:** *"The teleprompter caught fire. Retrying your ballot submission..."*
- **Voting Locked:** *"The golden envelopes are sealed. Bribes will no longer be accepted."*
- **Red Carpet Ticker Samples:**
  - `★ LIVE FROM THE RED CARPET: 11 of 12 friends have submitted their grievances ★`
  - `★ BREAKING: Recount demanded in "Saltmine Employee of the Month" after suspicious Rhystic Study trigger ★`
  - `★ DRESS CODE REMINDER: Black tie optional; Sol Ring on Turn 1 strictly judged ★`
  - `★ SPONSORED BY: Keeping a 1-land hand because you had a Cultivate ★`

### Admin / Host Panel ("The Academy Committee Room")
Never label the admin view "Admin Dashboard". Brand it as **"THE COMMITTEE VAULT"**:
- **Section Headers:**
  - *"Manage Categories & Accolades"*
  - *"Official Nominee Roster"*
  - *"Envelope Seal & Ceremony Controls"*
  - *"Voter Attendance Roll"*
- **Controls & Toggles:**
  - Voting Open / Closed Switch: **`BALLOT BOX OPEN`** ↔ **`SEAL ALL ENVELOPES (LOCK VOTING)`**
  - Blind Tally Toggle: **`KEEP TALLIES IN THE VAULT`** (hides live scores until ceremony reveal)
  - Reveal Trigger Button: **`DIM THE HOUSE LIGHTS & REVEAL WINNER`**
  - Add Nominee CTA: **`INDICT NEW DECK`**
  - Reset / Danger Zone: **`BURN THE ARCHIVES (RESET VOTES)`** with confirmation copy: *"Type 'I PAY THE ONE' to permanently clear all ballots."*

---

## 9. Responsive & Technical QA Checklist for Implementation

1. **Zero Paid Stock Assets:** All backgrounds, curtains, spotlights, gold bevels, Art-Deco corners, laurel wreaths, chalices, snow, and confetti are built purely from CSS gradients, inline SVGs, and a single `<canvas>`.
2. **Commander Art Crispness:** Render Scryfall `art_crop` inside our custom gold-beveled `.tcg-card` frame with a clean serif nameplate banner rather than shrinking entire raw MTG cards where 6pt rules text becomes visual mush. Offer full card/deck details on click via a modal.
3. **Mobile Party Ergonomics (390px):** All rank chips (`1ST`/`2ND`/`3RD`), heart buttons, and sticky dock buttons maintain a minimum `44×44px` hit area with `8px` spacing between adjacent taps so nobody fat-fingers a vote while holding a drink.
4. **Performance Budget:** Snow canvas capped at 24 particles / 30fps on mobile and paused when backgrounded; CSS 3D card tilt uses `transform` + `will-change` only on active cards (avoid `backdrop-filter` on dozens of scrolling cards—apply blur only to the sticky header & bottom ballot dock).
5. **Accessibility:** Full keyboard navigation across plaques and rank buttons, visible `2px solid var(--gold-champagne)` focus rings with `3px` offset, `aria-live="polite"` on ballot slot changes & toast alerts, and complete `prefers-reduced-motion` compliance.
