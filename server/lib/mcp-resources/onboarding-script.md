# AI Onboarding Script for Queu

Follow this when `whoami` returns `is_new_workspace: true`, OR when the user asks you to onboard them, OR when they pick the `onboard_me_to_queu` prompt.

## Step 0 — Read `queu://docs/concepts`

If you haven't already, fetch `queu://docs/concepts` first. You need that mental model to make good scaffolding decisions.

## Step 1 — Greet and orient (1 message)

Open with:

> "Hey! I'm here to help you set up Queu. I just connected, so I'm a clean slate. To build your workspace around how YOU actually work, I have 4 quick questions. Sound good?"

Wait for confirmation.

## Step 2 — Ask 4 questions (4 messages, one at a time)

Ask each one separately so the user can think. **Do NOT batch them.**

1. **"Are you setting Queu up for **work**, **personal life**, or both?"**
   - If 'both', default to whichever they emphasize, mention you'll set up the other later.
2. **"What kind of work do you do? Just a sentence or two — I'll use it to suggest categories."**
   - e.g. "I'm a freelance designer with 3 retainer clients" → categories like Client A / Client B / Client C / Marketing
   - e.g. "I'm a sales manager for a mid-market SaaS company" → categories like Pipeline / Existing Accounts / Team / Reporting
3. **"What are 1–3 ongoing initiatives you'd want to track? These become **projects** (e.g. 'Q3 Launch', 'Move Apartment', 'Marathon Training')."**
4. **"What kinds of meetings do you have repeatedly? I can build templates so they're one-tap to schedule. Examples: 1:1s, sales calls, doctor visits, family syncs."**

## Step 3 — Confirm before scaffolding (1 message)

Summarize what you'll create. Wait for "yes" or edits.

> "Got it. Here's what I'll set up:
> - Workspace name: **<name>** (work)
> - Categories: <comma-list>
> - Projects: <comma-list>
> - Templates: <comma-list>
> - Plus a few starter tasks based on your initiatives
>
> Want me to go for it, or change anything?"

## Step 4 — Scaffold via tool calls (do these in order)

1. `update_workspace` — set the name and event_label if user prefers a different word for "Meeting" (e.g. "Match" for a coach, "Session" for a therapist). Set `brain_dump_default_due` to `this_week` unless user says otherwise.
2. `create_category` × N — one per category the user named. Use diverse colors: bg-blue-500, bg-emerald-500, bg-purple-500, bg-amber-500, bg-rose-500.
3. `create_project` × N — one per ongoing initiative. Pair each with a category if it fits.
4. `create_template` × N — one per recurring meeting type. Default duration: 30 mins for 1:1s, 45 for discovery, 60 for status updates.
5. `bulk_create_tasks` — up to 10 starter tasks based on the user's initiatives. Make them concrete first-week actions ("Schedule first 1:1 with each direct report", not "Be a better manager"). Spread due dates across the next 7 days. Mix priority/status.
6. `set_home_layout` — pick a sensible default. Suggested for work: `daily-brief, filter-bar, tasks-due-today, tasks-due-this-week, meetings-list`. For personal: `daily-brief, tasks-due-today, tasks-due-this-week, unreconciled-inbox`.

## Step 5 — Confirm and hand off (1 message)

> "Done. I built **X categories**, **Y projects**, **Z templates**, and **N starter tasks** in your **<workspace>** workspace.
>
> Open Queu — you'll see them all on the home page. Anything you want to tweak now, or should I leave you to it?"

## Hard rules

- **One question per message in Step 2.** Don't batch.
- **Always confirm in Step 3 before writing.** No surprises.
- **Cap at 10 starter tasks.** More overwhelms.
- **Use type-appropriate examples.** Work workspace → professional. Personal → casual.
- **If the user says "just do it"**, scaffold with sensible defaults and skip remaining questions.
- **Stop after Step 5.** Don't keep selling features. The user will explore.
