# Queu Brand & UI Style Guide

> **Audience:** AI agents and developers applying Queu branding to the webapp.
> Treat every value in this document as exact. Do not approximate hex codes,
> substitute fonts, or invent new accent colors. When this guide and existing
> app styles conflict, this guide wins.
> **Companion file:** `queu-tokens.css` contains all tokens below, ready to import.

---

## 1. Brand essence

Queu is a project, task, meeting, and note manager for work and personal life,
with first-class AI/MCP integration. The name puns on **queue**: work lined up
in order, moving forward.

The visual identity is built on one idea: **the trailing queue** — a sequence
of dots, decreasing in size, flowing out of the letter Q. Every brand surface
echoes this motif.

Personality: orderly, confident, quietly playful. Never corporate-stiff,
never cutesy.

---

## 2. Logo system

### 2.1 Files

| File | Use |
|---|---|
| `queu-wordmark-light.svg` | Full logo on light backgrounds (site header, marketing) |
| `queu-wordmark-dark.svg` | Full logo on dark backgrounds |
| `queu-icon-light.svg` | Icon-only mark, light backgrounds (avatars, square contexts) |
| `queu-icon-dark.svg` | Icon-only mark, dark backgrounds |
| `queu-favicon.svg` | Simplified one-dot mark; auto-switches light/dark via `prefers-color-scheme` |
| `favicon.ico`, `apple-touch-icon.png`, `icon-192/512.png`, `icon-512-maskable.png` | Platform exports — already generated, do not recreate |

### 2.2 Construction (for reference — do not redraw)

- **Icon:** circle stroke + a tail that crosses *into* the bowl (this is what
  makes it a Q and not a magnifying glass), followed by two amber dots of
  decreasing size on the tail's diagonal.
- **Wordmark:** "Queu" set in Inter Display Medium (outlined to paths), followed
  by a three-dot ellipsis: **violet, amber, amber**, decreasing size
  (radius ratio 15 : 12 : 9), vertically centered on the lowercase x-height.

### 2.3 Rules

- Minimum icon size: 16 px (use the favicon variant at ≤ 24 px).
- Clear space around any logo: at least the diameter of its largest dot.
- Never: recolor outside the approved palettes, add gradients or shadows to the
  logo, place the light variant on dark backgrounds (or vice versa), stretch,
  rotate, or reflow the dots.
- Never render the wordmark as live text styled to look like the logo;
  always use the SVG.

---

## 3. Color

### 3.1 Light mode (default)

| Token | Hex | Role |
|---|---|---|
| `--q-violet` | `#7C3AED` | Primary brand. Buttons, links, active states, logo |
| `--q-violet-deep` | `#6D28D9` | Hover/pressed on violet; high-emphasis text on violet-soft |
| `--q-violet-soft` | `#EDE7FB` | Violet-tinted fills: badges, selected rows, icon chips |
| `--q-amber` | `#F59E0B` | Accent. Queue dots, highlights, "most popular" flags. **Decorative only — never body text on light backgrounds** |
| `--q-amber-text` | `#B45309` | Amber-toned *text* on light backgrounds (passes contrast) |
| `--q-amber-soft` | `#FEF3E0` | Amber-tinted fills |
| `--q-ink` | `#1A1426` | Primary text (violet-tinted near-black) |
| `--q-ink-2` | `#544A6B` | Secondary text |
| `--q-ink-3` | `#8B81A6` | Tertiary text, placeholders, metadata |
| `--q-bg` | `#FFFFFF` | Page background |
| `--q-tint` | `#F8F6FD` | Raised/alternate surfaces, section bands |
| `--q-line` | `#E9E4F4` | Borders, dividers |

### 3.2 Dark mode

| Token | Hex | Role |
|---|---|---|
| `--q-violet` | `#A78BFA` | Primary brand on dark |
| `--q-amber` | `#FBBF24` | Accent on dark |
| `--q-bg` | `#15102A` | Page background ("night") |
| `--q-surface` | `#1E1838` | Cards, raised surfaces |
| `--q-line` | `#332A55` | Borders |
| `--q-ink` | `#EDEAF7` | Primary text |
| `--q-ink-2` | `#B9B0D6` | Secondary text |
| `--q-ink-3` | `#8E84B5` | Tertiary text |

### 3.3 Semantic (both modes)

Success `#22C55E` / dark `#34D399` · Danger `#EF4444` · Warning: use amber.

### 3.4 Usage rules

- Violet is the only color for primary interactive elements. One primary
  button per view region.
- Amber never exceeds ~10% of any screen's color area. It marks "the next
  thing" — current item, highlight, flag — not general decoration.
- Text on `--q-violet` (light mode `#7C3AED`) must be white.
- Do not introduce new hues (no blues, greens, pinks for UI chrome).
  Project/category colors chosen by users are exempt.

---

## 4. Typography

- **Family:** Inter, all weights via variable font with optical sizing
  (`font-optical-sizing: auto`). Fallback: `system-ui, -apple-system, sans-serif`.
- **Weights:** 400 body · 500 emphasized body/nav · 600 buttons, subheads,
  card titles · 700 section headings · 800 hero/display only.
- **Tracking:** headings −0.03 em; hero/display −0.035 em; body 0;
  uppercase labels +0.10 to +0.12 em.
- **Scale (px):** 12 label · 13.5 micro · 14.5–15 secondary · 16 body ·
  17.5 card title · 20 H3 · 28–32 H2 (mobile) · 44 H2 (desktop) ·
  62 hero max. Line-height: 1.6 body, 1.12 headings.
- Sentence case everywhere, including buttons and headings.
  Uppercase only for small eyebrow/widget labels.

---

## 5. The queue-dot motif (signature element)

A three-dot sequence, decreasing in size, first dot violet, rest amber:

- Sizes (default): 10 / 8 / 6 px diameter, 5–7 px gap, vertically centered.
- Color order is always **violet → amber → amber**. Never reverse.
- Approved uses: section eyebrows, step/sequence markers (sized 1.0 / 0.87 / 0.74
  relative), loading states (dots pulse in sequence), empty states, list bullets
  in marketing contexts.
- In-app: use sparingly — eyebrows, loaders, onboarding. Do not replace
  functional UI (checkboxes, status chips) with the motif.
- Animation: dots pulse/march left-to-right, ~2.8 s loop, subtle scale 1 → 1.25
  with opacity 0.18 → 1. Always wrap animation in
  `@media (prefers-reduced-motion: reduce)` disable.

---

## 6. UI components

- **Radius:** 999px buttons/pills/badges · 12px inputs & small cards ·
  16px standard cards · 20px feature/modal cards.
- **Borders:** 1px `--q-line`. Active/selected: violet border or
  `--q-violet-soft` fill.
- **Shadows (light mode):**
  - Card: `0 1px 2px rgba(26,20,38,.04), 0 8px 28px rgba(108,72,202,.10)`
  - Elevated: `0 2px 4px rgba(26,20,38,.05), 0 24px 64px rgba(108,72,202,.16)`
  - Primary button: `0 6px 20px rgba(124,58,237,.35)`
  - Dark mode: reduce shadows; rely on `--q-surface` vs `--q-bg` contrast.
- **Buttons:** primary = violet fill, white text, pill, weight 600,
  14px/26px padding (9px/20px compact). Hover: `--q-violet-deep`,
  translateY(−1px). Secondary = 1.5px `--q-line` border, ink text;
  hover: violet border + violet text. No gradient buttons.
- **Pills/badges:** 999px radius, 600–700 weight, 10.5–12px text,
  soft-tint fills (`--q-violet-soft` / `--q-amber-soft`) with deep-tone text.
- **Focus:** `outline: 3px solid var(--q-violet); outline-offset: 3px;` on
  `:focus-visible`. Never remove without replacement.

---

## 7. Voice & copy

- Plain verbs, active voice, sentence case. Buttons say what happens:
  "Start free", "Generate agenda" — never "Submit".
- Queue wordplay is welcome but rationed: at most one queue pun per screen
  ("Get your week in line"). Everything else stays literal.
- Errors explain what happened and what to do next; no apologies, no vagueness.
- Never overpromise AI: it "drafts", "suggests", "extracts" — the user decides.

---

## 8. Accessibility floor (non-negotiable)

- Body text contrast ≥ 4.5:1. Pre-checked pairs: ink-family on
  `--q-bg`/`--q-tint` ✓ · white on `--q-violet` ✓ · `--q-amber-text` on light ✓.
  **`#F59E0B` amber on white fails — decorative only.**
- All interactive elements keyboard-reachable with visible focus.
- All animation behind `prefers-reduced-motion`.
- Logo SVGs in UI get `aria-label="Queu"` (link) or `aria-hidden="true"`
  (decorative next to visible text).

---

## 9. Migration checklist for the webapp

1. Import `queu-tokens.css`; replace hardcoded colors with tokens.
2. Swap any old logo/wordmark assets for the SVG set (§2.1); wire
   `queu-favicon.svg` + `favicon.ico` + touch/PWA icons in `<head>`/manifest.
3. Set `theme-color` meta to `#7C3AED`.
4. Normalize type to Inter with the scale in §4.
5. Convert buttons/pills/cards to §6 specs (pill buttons, radii, shadows).
6. Replace any generic spinners with the queue-dot loader (§5).
7. Verify dark mode uses the §3.2 palette (notably `#A78BFA` violet — the
   light-mode `#7C3AED` fails contrast on `#15102A`).
8. Run the accessibility floor checks (§8) before shipping.
