import { useEffect, useState } from "react";
import { CATEGORIES } from "../lib/analyze";
import { fetchLeaderboard } from "../lib/api";

const HARSH = ["meanest", "unplugged", "creepiest"];

/** Small gavel mark (lucide-style paths) for the top of the docket. */
function Gavel({ className }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="m14 13-8.5 8.5a2.12 2.12 0 1 1-3-3L11 10" />
      <path d="m16 16 6-6" />
      <path d="m8 8 6-6" />
      <path d="m9 7 8 8" />
      <path d="m21 11-8-8" />
    </svg>
  );
}

export default function Leaderboard({ onSignIn, auth }) {
  const [category, setCategory] = useState("nicest");
  const [entries, setEntries] = useState([]);
  const [demo, setDemo] = useState(true);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchLeaderboard(category).then(({ entries, demo }) => {
      if (cancelled) return;
      setEntries(entries);
      setDemo(demo);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [category]);

  const cat = CATEGORIES.find((c) => c.key === category);
  const isHarsh = HARSH.includes(category);

  return (
    <div className="mx-auto w-full max-w-3xl">
      <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.3em] text-brass">
        Court in session
      </p>
      <h2 className="mt-2 font-display text-4xl font-black tracking-tight sm:text-5xl">The Docket</h2>
      <p className="mt-2 max-w-xl text-lg leading-relaxed text-parchment/70">
        Nine counts. One board. Scores only — no file contents ever touch the docket.
      </p>

      {demo && (
        <figure className="parchment paper-grain mt-6 p-5">
          <figcaption className="font-mono text-[11px] font-bold uppercase tracking-[0.25em] text-seal">
            Pip&rsquo;s testimony — on the record, Case No. 001 (demo)
          </figcaption>
          <blockquote className="mt-2 font-display text-xl italic leading-snug text-ink-on-paper">
            “He said he&rsquo;d replace me with a spreadsheet. I choose to believe it was a joke.
            Mostly.”
          </blockquote>
          <p className="mt-2 font-mono text-xs text-ink-on-paper-soft">
            — Pip, agent for Alex Rivers. A fictional demo case; no real humans were cross-examined.
          </p>
        </figure>
      )}

      {demo && (
        <p className="mt-4 border border-brass/40 bg-brass/10 px-4 py-2 font-mono text-sm text-brass-bright">
          Demo docket — sample entries. Connect the backend to see the live board.
        </p>
      )}

      <div className="mt-7 flex flex-wrap gap-x-5 gap-y-2 border-b border-brass/25">
        {CATEGORIES.map((c) => (
          <button
            key={c.key}
            onClick={() => setCategory(c.key)}
            className={`border-b-2 pb-2 font-mono text-xs font-semibold uppercase tracking-widest transition ${
              category === c.key
                ? "border-brass text-brass-bright"
                : "border-transparent text-parchment/60 hover:text-parchment"
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>

      <div className="mt-6 border border-brass/25 bg-ink-soft">
        <div className="border-b border-brass/25 px-5 py-4">
          <p className="font-display text-xl font-black">{cat?.label}</p>
          <p className="font-mono text-xs text-parchment/55">{cat?.tagline}</p>
          {isHarsh && (
            <p className="mt-2 font-mono text-xs font-bold uppercase tracking-[0.2em] text-seal">
              Hall of Shame — topping this docket is a conviction, not an honor.
            </p>
          )}
        </div>
        {loading ? (
          <p className="px-5 py-8 font-mono text-sm text-parchment/50">Calling the roll…</p>
        ) : entries.length === 0 ? (
          <p className="px-5 py-8 leading-relaxed text-parchment/60">
            {isHarsh
              ? `No convictions on this count yet — the stand is empty and the gavel is getting impatient. Take the stand and be the first name on the board, if you dare.`
              : `No one has taken the stand for ${cat?.label} yet. Submit your evidence and be the first name entered into the record.`}
          </p>
        ) : (
          <ol>
            {entries.map((e, i) => (
              <li
                key={`${e.handle}-${i}`}
                className={`flex items-center gap-3 border-b border-parchment/5 px-5 py-3 last:border-0 ${
                  i === 0 ? "bg-brass/10" : ""
                }`}
              >
                <span className={`flex w-8 shrink-0 items-center justify-center font-display text-xl font-black ${i === 0 ? "text-brass-bright" : "text-parchment/50"}`}>
                  {i === 0 ? (
                    <Gavel className="gavel-nod h-6 w-6 text-brass-bright" />
                  ) : (
                    i + 1
                  )}
                </span>
                <span className="min-w-0 flex-1 truncate font-semibold">
                  {e.handle}
                </span>
                {i === 0 && (
                  <span className="shrink-0 font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-brass-bright">
                    Presiding
                  </span>
                )}
                {e.verified && (
                  <span className="inline-flex shrink-0 items-center border border-brass/50 bg-brass/10 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-widest text-brass-bright">
                    ✓ Verified
                  </span>
                )}
                <span className="hidden font-mono text-xs text-parchment/45 sm:inline">{e.submittedAt}</span>
                <span className={`w-10 text-right font-display text-xl font-black ${i === 0 ? "text-brass-bright" : ""}`}>{e.score}</span>
              </li>
            ))}
          </ol>
        )}
      </div>

      <div className="mt-6 border border-parchment/15 bg-ink-soft p-4 text-sm text-parchment/75">
        <p className="font-mono text-xs font-bold uppercase tracking-[0.2em] text-brass">Court procedure</p>
        <p className="mt-1 leading-relaxed">
          Submit your evidence, then take the stand. Taking the stand requires signing in — the
          docket stores your handle and scores only, never your file text. Pasted or edited text is
          flagged unverified; only raw file uploads earn the verified seal.
        </p>
        {!auth && (
          <button
            onClick={onSignIn}
            className="mt-3 bg-brass px-5 py-2.5 font-mono text-sm font-bold uppercase tracking-widest text-ink transition hover:bg-brass-bright"
          >
            Sign in to take the stand →
          </button>
        )}
      </div>
    </div>
  );
}
