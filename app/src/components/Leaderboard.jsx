import { useEffect, useState } from "react";
import { CATEGORIES } from "../lib/analyze";
import { fetchLeaderboard } from "../lib/api";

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

  return (
    <div className="w-full max-w-3xl mx-auto">
      <h2 className="text-3xl sm:text-4xl font-extrabold">The Leaderboard</h2>
      <p className="mt-2 text-violet-200/70">
        Nine ways to be ranked by your own agent's files. Scores only — no file contents ever touch the board.
      </p>

      {demo && (
        <p className="mt-4 rounded-xl border border-amber-300/30 bg-amber-300/10 px-4 py-2 text-sm text-amber-200">
          Demo board — sample entries. Connect the backend to see the live leaderboard.
        </p>
      )}

      <div className="mt-6 flex flex-wrap gap-2">
        {CATEGORIES.map((c) => (
          <button
            key={c.key}
            onClick={() => setCategory(c.key)}
            className={`rounded-full px-3 py-1.5 text-sm font-semibold transition ${
              category === c.key
                ? "bg-lime-300 text-[#0b0812]"
                : "bg-white/10 text-violet-100 hover:bg-white/20"
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>

      <div className="mt-6 rounded-3xl border border-violet-400/20 bg-white/[0.03] overflow-hidden">
        <div className="px-5 py-4 border-b border-white/10">
          <p className="text-lg font-bold">{cat?.label}</p>
          <p className="text-sm text-violet-200/60">{cat?.tagline}</p>
        </div>
        {loading ? (
          <p className="px-5 py-8 text-violet-200/60">Loading the board…</p>
        ) : entries.length === 0 ? (
          <p className="px-5 py-8 text-violet-200/60">
            Nobody on the board yet. Be the first — run an analysis and submit your score.
          </p>
        ) : (
          <ol>
            {entries.map((e, i) => (
              <li
                key={`${e.handle}-${i}`}
                className="flex items-center gap-3 px-5 py-3 border-b border-white/5 last:border-0"
              >
                <span className={`w-8 text-center font-extrabold ${i === 0 ? "text-lime-300 text-xl" : "text-violet-200/70"}`}>
                  {i + 1}
                </span>
                <span className="flex-1 font-semibold truncate">
                  {e.handle}
                  {e.verified && (
                    <span className="ml-2 inline-flex items-center rounded-full bg-lime-300/15 px-2 py-0.5 text-xs font-semibold text-lime-300">
                      ✓ Verified
                    </span>
                  )}
                </span>
                <span className="text-sm text-violet-200/50">{e.submittedAt}</span>
                <span className="w-10 text-right text-lg font-extrabold">{e.score}</span>
              </li>
            ))}
          </ol>
        )}
      </div>

      <div className="mt-6 rounded-2xl bg-white/5 border border-white/10 p-4 text-sm text-violet-200/80">
        <p className="font-bold text-white">How it works</p>
        <p className="mt-1">
          Analyze your files, then submit your scores. Submitting requires signing in — the board
          stores your handle and scores only, never your file text. Pasted or edited text is
          flagged unverified; only raw file uploads earn the verified badge.
        </p>
        {!auth && (
          <button
            onClick={onSignIn}
            className="mt-3 rounded-full bg-lime-300 px-5 py-2 text-sm font-bold text-[#0b0812] hover:bg-lime-200 transition"
          >
            Sign in to submit →
          </button>
        )}
      </div>
    </div>
  );
}
