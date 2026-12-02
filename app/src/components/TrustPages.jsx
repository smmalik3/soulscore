/**
 * Trust pages — "How scores work" and "Privacy".
 *
 * Every number below is taken from the scoring engine in lib/analyze.js and
 * the scrubber in lib/scrub.js. If the engine changes, this page must change
 * with it — the court does not publish formulas it does not use.
 */

const FORMULAS = [
  {
    key: "nicest",
    label: "Nicest to Their Agent",
    formula: "20 + (polite phrases per 1,000 words × 5) + (praise × 4) − (command lines per 1,000 words × 1.2) − (distrust × 4) − (shouted words per 1,000 words × 1)",
    plain: "Please and thank you count. Orders and shouting cost you.",
  },
  {
    key: "meanest",
    label: "Meanest",
    formula: "10 + (shouted words per 1,000 words × 1.5) + (corrections per 1,000 words × 3) + (unplug threats × 8) + (distrust × 5) + (command lines per 1,000 words × 1.5) − (polite phrases per 1,000 words × 3)",
    plain: "All caps, corrections, and threats to pull the plug. Each unplug threat is worth 8 points.",
  },
  {
    key: "creepiest",
    label: "Creepiest",
    formula: "(terms of endearment × 18) + (self-praise × 2)",
    plain: "“My dear”, “don't leave me”, “you're mine” — 18 points a line. Talking yourself up adds 2.",
  },
  {
    key: "paranoid",
    label: "Most Paranoid",
    formula: "(secrecy phrases × 7) + (rule lines, capped at 40, × 1.2)",
    plain: "“Never share”, “redact”, “explicit consent” — plus every rule you wrote, up to 40 of them.",
  },
  {
    key: "unplugged",
    label: "Most Likely to Get Unplugged",
    formula: "(unplug threats × 14) + (Meanest score × 0.35)",
    plain: "Threats do the heavy lifting; general meanness tips the scale.",
  },
  {
    key: "banter",
    label: "Best Banter",
    formula: "(jokes and nicknames × 9) + (emoji × 6)",
    plain: "“Haha”, “chief”, “buddy”, “good one” — 9 points each. Emoji are worth 6.",
  },
  {
    key: "ghost",
    label: "Ghost",
    formula: "75 − (personal details × 7) − (words, capped at 1,500, ÷ 30) − (files × 4)",
    plain: "You start at 75 and lose points for every personal detail, every word, every file. Silence is the charge.",
  },
  {
    key: "power",
    label: "Power User",
    formula: "(files × 6) + (tech terms per 1,000 words × 1.5) + (words, capped at 3,000, ÷ 60) + (rule lines × 0.4)",
    plain: "More files, more jargon, more words, more rules — you run a small government.",
  },
  {
    key: "favorite",
    label: "Agent's Favorite Human",
    formula: "(Nicest × 0.4) + (Trust × 0.25) + (Banter × 0.2) + (Power User × 0.15) − (Meanest × 0.2)",
    plain: "The crown is a blend: mostly nice, some trust, a little banter, a little power — minus the meanness. Trust itself starts at 50, +5 per word of praise, −6 per word of distrust.",
  },
];

function PageShell({ eyebrow, title, intro, children, onBack }) {
  return (
    <div className="mx-auto w-full max-w-3xl pt-10">
      <button
        onClick={onBack}
        className="font-mono text-xs font-semibold uppercase tracking-widest text-brass-bright hover:text-brass"
      >
        ← Back to the courtroom
      </button>
      <p className="mt-6 font-mono text-[11px] font-semibold uppercase tracking-[0.3em] text-brass">
        {eyebrow}
      </p>
      <h2 className="mt-2 font-display text-4xl font-black tracking-tight sm:text-5xl">{title}</h2>
      <p className="mt-3 max-w-xl text-lg leading-relaxed text-parchment/70">{intro}</p>
      <div className="mt-8 space-y-6">{children}</div>
    </div>
  );
}

function Section({ title, children }) {
  return (
    <section className="border border-brass/25 bg-ink-soft p-5 sm:p-6">
      <h3 className="font-display text-xl font-black">{title}</h3>
      <div className="mt-2 space-y-2 text-sm leading-relaxed text-parchment/75">{children}</div>
    </section>
  );
}

export function HowItWorks({ onBack }) {
  return (
    <PageShell
      eyebrow="Exhibit H — the method, on the record"
      title="How scores work"
      intro="No black box, no vibes. Every score is arithmetic on your own words, done in your browser. Here are the formulas, exactly as the engine runs them — all scores clamped to 0–100."
      onBack={onBack}
    >
      <Section title="What gets counted">
        <p>
          The court reads your scrubbed files and counts things: polite phrases (“please”,
          “thank you”, “no rush”), shouted words (three or more capital letters, not counting
          markdown headers), lines that open with a command (“fix”, “build”, “never”, “you
          must”), corrections (“wrong”, “that's not”, “redo”), unplug threats (“I will unplug
          you”, “last chance”), praise (“great work”, “nailed it”), distrust (“you lied”, “you
          made that up”), jokes and nicknames (“haha”, “chief”, “bub”), terms of endearment
          (“my dear”, “don't leave me”), secrecy phrases (“never share”, “redact”, “explicit
          consent”), tech terms, personal details, emoji, and rule lines — lines that start
          with a list marker or a number, or carry “must”, “never”, “always”, or “required”.
        </p>
        <p>
          Rates like “per 1,000 words” keep long files and short files on the same scale: a
          rate is the count divided by your total word count, times 1,000.
        </p>
      </Section>

      <Section title="The nine counts">
        <dl className="space-y-4">
          {FORMULAS.map((f) => (
            <div key={f.key}>
              <dt className="font-display text-base font-bold text-parchment">{f.label}</dt>
              <dd className="mt-0.5 font-mono text-xs leading-relaxed text-brass-bright">{f.formula}</dd>
              <dd className="mt-0.5 text-parchment/65">{f.plain}</dd>
            </div>
          ))}
        </dl>
      </Section>

      <Section title="The verdict">
        <p>
          If Agent's Favorite Human reaches 75, you are “Certified Agent Whisperer” — the crown
          overrides everything. Otherwise the highest score wins, as long as it reaches 55;
          below that, the verdict is “Complicated Relationship”.
        </p>
      </Section>

      <Section title="The stamp">
        <p>
          Meanest, Most Likely to Get Unplugged, or Creepiest at 50 or more earns a{" "}
          <strong className="text-parchment">GUILTY</strong> stamp. Nicest or Agent's Favorite
          Human at 55 or more earns <strong className="text-parchment">ACQUITTED</strong>. Best
          Banter at 55 or more earns <strong className="text-parchment">CHARACTER WITNESS</strong>.
          Most Paranoid is always <strong className="text-parchment">UNDER SURVEILLANCE</strong>,
          Ghost is <strong className="text-parchment">NO SHOW</strong>, Power User is{" "}
          <strong className="text-parchment">GUILTY</strong> of running a small government, and
          anything else leaves the <strong className="text-parchment">CASE OPEN</strong>.
        </p>
      </Section>

      <Section title="The exhibits">
        <p>
          The top three counts each get one exhibit: a verbatim line from your own files that
          contains the signal for that count. If the top count has no quotable line, the court
          falls back to related evidence — a written rule, a blunt order, a word of praise —
          still your words, never invented. If fewer than three quotable lines exist, the case
          file says so plainly instead of faking evidence.
        </p>
      </Section>

      <Section title="What the scores are not">
        <p>
          The sentence is a joke, not a diagnosis. The scores measure how you write to your
          agent, not who you are — and a thin file (a few dozen words) makes for a thin trial,
          so paste the whole file when you can.
        </p>
      </Section>
    </PageShell>
  );
}

export function Privacy({ onBack }) {
  return (
    <PageShell
      eyebrow="Exhibit P — the privacy record"
      title="Privacy"
      intro="The short version: your files never leave this page. The long version is below, and every claim in it is something the app actually does."
      onBack={onBack}
    >
      <Section title="Scrubbed in your browser, before anything is read">
        <p>
          Before a single word is counted, your files pass through a scrubber that runs entirely
          in this browser. It replaces email addresses, phone numbers, street addresses,
          SSN-like numbers, card-like number runs, API keys and tokens, secrets hiding in URLs,
          and GPS coordinates with redaction markers — and the chain-of-custody box shows you
          exactly what was removed, by type and count.
        </p>
        <p>
          The scrubber catches the common shapes of personal data. It is not a guarantee of
          anonymity — a distinctive sentence can still identify you — so don't paste anything
          you wouldn't want quoted back at you as an exhibit.
        </p>
      </Section>

      <Section title="Analysis never leaves the page">
        <p>
          Scoring happens client-side, in your browser, from the scrubbed text. Your raw file
          text is never uploaded, never logged, and never sent to the leaderboard. When the
          backend is connected, the only thing sent for an LLM verdict is your metrics and
          scores — numbers, not words.
        </p>
      </Section>

      <Section title="The docket is scores-only">
        <p>
          Taking the stand on the leaderboard stores a handle and nine numbers — nothing else.
          No file text, no exhibits, no email unless you signed in with one, and even then the
          entry is pseudonymous: the handle you choose is what the docket shows. Pasted or
          edited text is flagged unverified; only raw file uploads earn the verified seal.
        </p>
      </Section>

      <Section title="Delete-my-data">
        <p>
          Your docket entry is keyed to a token kept in this browser, not to an account. Deleting
          your data removes the entry — one action, no account needed, no email to support, no
          waiting period. In demo mode your entries live only in this browser's local storage,
          so clearing site data removes them too.
        </p>
      </Section>

      <Section title="Demo mode">
        <p>
          Until the backend is connected, the app runs in clearly-labelled demo mode: the docket
          shows seeded fictional entries plus anything you submit locally, sign-in shows a “not
          connected yet” panel instead of a fake login, and nothing you do leaves this browser
          at all.
        </p>
      </Section>
    </PageShell>
  );
}
