# SoulScore — MVP Spec (draft, Dec 1, 2026)

Idea from Salman, Dec 1, 2026: upload/paste the files an AI harness writes to
understand itself and its user (soul.md, identity.md, memory.md, AGENTS.md),
get an instant report card on how you treat your agent, and an opt-in
leaderboard (nicest / meanest / creepiest / etc.).

## The product in one line
Spotify Wrapped for your relationship with your AI — the analysis is the
product, the leaderboard is the distribution. The shareable report card is
what goes viral; Roast Mode is the screenshot.

## MVP scope (smallest shippable version)
1. Paste or upload files (soul.md / identity.md / memory.md / AGENTS.md, plain text/markdown).
2. Client-side PII scrub BEFORE anything leaves the browser (see Privacy).
3. Instant report card: 6 scores + one roast line + shareable card image.
4. Optional leaderboard entry: pseudonymous handle, opt-in only, scores only
   (never file contents).
5. "Verified unedited" badge for raw file uploads vs pasted/edited text.

Explicitly out of MVP: accounts/login, file history over time, team/org
leaderboards, paid tier. Those are v2.

## Scores (v1 definitions)
Deterministic where possible; LLM-judged where not, labelled as such.
- **Politeness ratio** (deterministic): pleases/thank-yous vs bare commands
  and all-caps corrections, per 1,000 words.
- **Unplug Threat Index** (deterministic + LLM): mentions of shutting the
  agent off, losing confidence, replacing/unplugging it. Salman's own files
  score high here ("I will unplug you if you fail again") — good test case.
- **Micromanagement score** (deterministic): AGENTS.md rule count and
  density; a 200-line rulebook is a tell.
- **Trust score** (LLM-judged): does the agent describe the user as a
  collaborator or a hazard? Shown with the quote it rests on.
- **Therapist Index** (deterministic): share of memory devoted to feelings,
  ego work, confessions vs tasks.
- **Banter level** (LLM-judged): jokes, nicknames, in-jokes in the soul file.
- **Roast Mode** (LLM, one line): brutal summary verdict, e.g. "Your agent
  has written three separate rules about not being lectured, which tells us
  everything." Toggleable; off by default for the leaderboard card.

## Leaderboard categories (v1)
Nicest, Meanest, Creepiest, Most Paranoid, Biggest Ego, Most Likely to Get
Unplugged, Best Banter, Ghost (agent barely knows its human), Rules Lawyer,
Most Dramatic, Power User — and the crown: Agent's Favorite Human.
Anti-gaming: scores from edited/pasted text are flagged as unverified;
only raw uploads get the verified badge. Gaming is half the fun — don't
fight it, label it.

## Privacy (the make-or-break)
- PII scrub runs in the browser before upload: names, addresses, emails,
  phone numbers, financial/legal details, health info. Show the user exactly
  what was scrubbed before they submit.
- Leaderboard stores scores + handle only. Never file contents, never raw text.
- Delete-my-data: one click, no account needed (entry keyed to a local token).
- Salman's own files contain his home address and divorce details — they are
  a perfect test case ONLY with his explicit consent, on scrubbed copies,
  and never uploaded raw.

## Suggested stack (matches his existing builds)
Flutter web first (same as Split), backend on Render free tier + Turso,
same pattern as Split (split-xaq8.onrender.com). No accounts in MVP —
pseudonymous handle + local token only.

## Open decisions for Salman
1. Name: SoulScore (recommended) vs The Soul Index vs Agent's Verdict.
2. Roast Mode tone: brutal (default) vs gentle — and on/off default.
3. Use his own soul.md/memory as the demo report card? Needs his explicit
   yes, scrubbed first.
4. Build now as a one-shot MVP, or keep riffing on categories first?
