import { useEffect, useMemo, useState } from "react";
import JSZip from "jszip";
import { analyzeFiles } from "./lib/analyze";
import { scrubFiles } from "./lib/scrub";
import {
  consumeAuthHash,
  getAuth,
  isBackendConfigured,
  requestVerdict,
  signOut,
  submitToLeaderboard,
} from "./lib/api";
import ReportCard from "./components/ReportCard";
import Leaderboard from "./components/Leaderboard";
import AuthPanel from "./components/AuthPanel";

import soulRaw from "./sample/soul.md?raw";
import identityRaw from "./sample/identity.md?raw";
import agentsRaw from "./sample/agents.md?raw";
import userRaw from "./sample/user.md?raw";

const DEMO_FILES = [
  { name: "soul.md", text: soulRaw },
  { name: "identity.md", text: identityRaw },
  { name: "agents.md", text: agentsRaw },
  { name: "user.md", text: userRaw },
];

const ACCEPTED = [".md", ".txt", ".markdown"];

export default function App() {
  const [view, setView] = useState("analyze"); // analyze | leaderboard
  const [tab, setTab] = useState("paste"); // paste | upload | zip
  const [pasteText, setPasteText] = useState("");
  const [files, setFiles] = useState([]);
  const [handle, setHandle] = useState("");
  const [result, setResult] = useState(null);
  const [scrubSummary, setScrubSummary] = useState(null);
  const [verified, setVerified] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [verdictNote, setVerdictNote] = useState("");
  const [auth, setAuth] = useState(null);
  const [showAuth, setShowAuth] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const fromHash = consumeAuthHash();
    setAuth(fromHash || getAuth());
  }, []);

  const hasInput = useMemo(() => {
    if (tab === "paste") return pasteText.trim().length > 20;
    return files.length > 0;
  }, [tab, pasteText, files]);

  async function collectFiles() {
    if (tab === "paste") {
      return [{ name: "pasted-text.md", text: pasteText }];
    }
    return files;
  }

  async function handleFilesPicked(e) {
    const picked = [...(e.target.files || [])];
    const out = [];
    for (const f of picked) {
      if (f.name.toLowerCase().endsWith(".zip")) continue;
      if (!ACCEPTED.some((ext) => f.name.toLowerCase().endsWith(ext))) continue;
      out.push({ name: f.name, text: await f.text() });
    }
    setFiles((prev) => [...prev, ...out]);
    setError(out.length === 0 ? "No .md or .txt files in that selection." : "");
    e.target.value = "";
  }

  async function handleZipPicked(e) {
    const picked = e.target.files?.[0];
    if (!picked) return;
    try {
      const zip = await JSZip.loadAsync(picked);
      const out = [];
      for (const [path, entry] of Object.entries(zip.files)) {
        if (entry.dir) continue;
        if (!ACCEPTED.some((ext) => path.toLowerCase().endsWith(ext))) continue;
        out.push({ name: path.split("/").pop(), text: await entry.async("string") });
      }
      setFiles((prev) => [...prev, ...out]);
      setError(out.length === 0 ? "No .md or .txt files found in that zip." : "");
    } catch {
      setError("Couldn't read that zip file.");
    }
    e.target.value = "";
  }

  function loadDemo() {
    setFiles(DEMO_FILES);
    setTab("upload");
    setHandle("Alex Rivers");
    setResult(null);
    setError("");
    document.getElementById("analyzer")?.scrollIntoView({ behavior: "smooth" });
  }

  async function runAnalysis() {
    setError("");
    setAnalyzing(true);
    setVerdictNote("");
    try {
      const inputFiles = await collectFiles();
      if (inputFiles.length === 0 || inputFiles.every((f) => f.text.trim().length < 20)) {
        setError("Paste or upload at least a few lines of file text first.");
        setAnalyzing(false);
        return;
      }
      const scrubbed = scrubFiles(inputFiles);
      setScrubSummary(scrubbed.summary);
      setVerified(tab !== "paste");
      const analysis = analyzeFiles(scrubbed.files);
      setResult(analysis);

      // Optional LLM verdict from the backend (Bedrock). Template stays if
      // the backend is absent or the call fails — never block on it.
      if (isBackendConfigured()) {
        setVerdictNote("Asking the LLM for its verdict…");
        const llm = await requestVerdict(analysis);
        if (llm) {
          setResult((prev) =>
            prev ? { ...prev, verdict: llm.verdict, roast: llm.roast, roastSource: llm.source } : prev
          );
          setVerdictNote("");
        } else {
          setVerdictNote("LLM verdict unavailable — showing the deterministic template verdict.");
        }
      }
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleSubmit() {
    if (!result || !auth) return;
    await submitToLeaderboard(
      {
        handle: handle.trim() || "Anonymous Human",
        scores: result.scores,
        topCategory: result.topCategory,
        verified,
      },
      auth
    );
    setView("leaderboard");
  }

  return (
    <div className="min-h-screen bg-[#0b0812] text-[#f3f0fa]">
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0b0812]/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-3 py-3">
          <button onClick={() => setView("analyze")} className="flex shrink-0 items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-lime-300 text-xl font-black text-[#0b0812]">S</span>
            <span className="hidden min-[420px]:inline text-xl font-extrabold tracking-tight">SoulScore</span>
          </button>
          <nav className="flex items-center gap-1 sm:gap-4">
            <button
              onClick={() => setView("analyze")}
              className={`rounded-full px-3 py-1.5 text-sm font-semibold ${view === "analyze" ? "bg-white text-[#0b0812]" : "text-violet-100 hover:bg-white/10"}`}
            >
              Analyze
            </button>
            <button
              onClick={() => setView("leaderboard")}
              className={`rounded-full px-3 py-1.5 text-sm font-semibold ${view === "leaderboard" ? "bg-white text-[#0b0812]" : "text-violet-100 hover:bg-white/10"}`}
            >
              Leaderboard
            </button>
            {auth ? (
              <span className="flex items-center gap-2">
                <span className="hidden sm:inline max-w-40 truncate text-sm text-violet-200/80">{auth.email}</span>
                <button
                  onClick={() => {
                    signOut();
                    setAuth(null);
                  }}
                  className="rounded-full bg-white/10 px-3 py-1.5 text-sm font-semibold hover:bg-white/20"
                >
                  Sign out
                </button>
              </span>
            ) : (
              <button
                onClick={() => setShowAuth(true)}
                className="rounded-full bg-lime-300 px-4 py-1.5 text-sm font-bold text-[#0b0812] hover:bg-lime-200"
              >
                Sign in
              </button>
            )}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-20">
        {view === "analyze" && (
          <>
            <section className="pt-10 sm:pt-16 text-center">
              <p className="text-xs font-bold tracking-[0.3em] text-lime-300">SPOTIFY WRAPPED FOR YOUR AI RELATIONSHIP</p>
              <h1 className="mx-auto mt-4 max-w-3xl text-4xl sm:text-6xl font-extrabold leading-[1.05] tracking-tight">
                What does your AI <span className="text-violet-400">really</span> think of you?
              </h1>
              <p className="mx-auto mt-4 max-w-2xl text-lg text-violet-200/75">
                Paste or upload the files your AI harness writes about itself — soul.md, identity.md,
                AGENTS.md, memory.md. Get an instant report card, a roast, and a shot at the leaderboard.
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-3">
                <button
                  onClick={() => document.getElementById("analyzer")?.scrollIntoView({ behavior: "smooth" })}
                  className="rounded-full bg-lime-300 px-6 py-3 text-sm font-bold text-[#0b0812] hover:bg-lime-200 transition"
                >
                  Score my soul files →
                </button>
                <button
                  onClick={loadDemo}
                  className="rounded-full bg-white/10 px-6 py-3 text-sm font-bold text-white hover:bg-white/20 transition"
                >
                  Try the demo files
                </button>
              </div>
              <p className="mt-4 text-xs text-violet-200/50">
                Analysis is anonymous and runs in your browser. Only leaderboard ranking needs an account.
                {!isBackendConfigured() && " Demo mode: backend not connected yet."}
              </p>
            </section>

            <section className="mt-12 grid gap-4 sm:grid-cols-3">
              {[
                { t: "1. Paste or upload", d: "Drop in your soul files — single files, several at once, or a zip. PII is scrubbed in your browser before anything is analyzed." },
                { t: "2. Get your report card", d: "Nine real scores from your actual words — politeness, unplug threats, rule density, banter, and more — plus a Roast Mode verdict." },
                { t: "3. Take the board", d: "Sign in and submit your scores. The leaderboard stores your handle and scores only. Never your file text. Ever." },
              ].map((s) => (
                <div key={s.t} className="rounded-3xl border border-white/10 bg-white/[0.03] p-5">
                  <p className="font-bold">{s.t}</p>
                  <p className="mt-1 text-sm text-violet-200/70">{s.d}</p>
                </div>
              ))}
            </section>

            <section id="analyzer" className="mt-12 scroll-mt-24">
              <div className="rounded-3xl border border-violet-400/20 bg-white/[0.03] p-5 sm:p-7">
                <h2 className="text-2xl font-extrabold">Analyze your files</h2>

                <div className="mt-4 flex flex-wrap gap-2">
                  {[
                    ["paste", "Paste text"],
                    ["upload", "Upload files"],
                    ["zip", "Upload a zip"],
                  ].map(([key, label]) => (
                    <button
                      key={key}
                      onClick={() => setTab(key)}
                      className={`rounded-full px-4 py-2 text-sm font-semibold ${tab === key ? "bg-white text-[#0b0812]" : "bg-white/10 text-violet-100 hover:bg-white/20"}`}
                    >
                      {label}
                    </button>
                  ))}
                  <button
                    onClick={loadDemo}
                    className="rounded-full px-4 py-2 text-sm font-semibold bg-violet-500 text-white hover:bg-violet-400"
                  >
                    Load demo files
                  </button>
                </div>

                {tab === "paste" && (
                  <textarea
                    value={pasteText}
                    onChange={(e) => setPasteText(e.target.value)}
                    rows={10}
                    placeholder={"Paste your soul.md, identity.md, AGENTS.md or memory.md here…\n\nTip: paste the whole file. The more words, the fairer the scores."}
                    className="mt-4 w-full rounded-2xl border border-white/15 bg-black/40 p-4 font-mono text-sm text-violet-100 placeholder:text-violet-200/40 focus:outline-none focus:border-lime-300"
                  />
                )}

                {tab === "upload" && (
                  <div className="mt-4">
                    <label className="block rounded-2xl border-2 border-dashed border-white/20 bg-black/30 p-6 text-center cursor-pointer hover:border-lime-300/60">
                      <span className="font-bold">Drop .md / .txt files here, or click to choose</span>
                      <span className="block mt-1 text-sm text-violet-200/60">soul.md, identity.md, agents.md, memory.md, user.md — as many as you like</span>
                      <input type="file" multiple accept=".md,.txt,.markdown" onChange={handleFilesPicked} className="hidden" />
                    </label>
                    {files.length > 0 && (
                      <ul className="mt-3 space-y-1">
                        {files.map((f, i) => (
                          <li key={i} className="flex items-center justify-between rounded-lg bg-white/5 px-3 py-2 text-sm">
                            <span className="truncate">{f.name} <span className="text-violet-200/50">({f.text.length.toLocaleString()} chars)</span></span>
                            <button onClick={() => setFiles(files.filter((_, j) => j !== i))} className="text-violet-200/60 hover:text-white px-2">×</button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

                {tab === "zip" && (
                  <div className="mt-4">
                    <label className="block rounded-2xl border-2 border-dashed border-white/20 bg-black/30 p-6 text-center cursor-pointer hover:border-lime-300/60">
                      <span className="font-bold">Drop a .zip of your harness files, or click to choose</span>
                      <span className="block mt-1 text-sm text-violet-200/60">.md and .txt files inside the zip are extracted in your browser</span>
                      <input type="file" accept=".zip" onChange={handleZipPicked} className="hidden" />
                    </label>
                    {files.length > 0 && (
                      <ul className="mt-3 space-y-1">
                        {files.map((f, i) => (
                          <li key={i} className="flex items-center justify-between rounded-lg bg-white/5 px-3 py-2 text-sm">
                            <span className="truncate">{f.name}</span>
                            <button onClick={() => setFiles(files.filter((_, j) => j !== i))} className="text-violet-200/60 hover:text-white px-2">×</button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

                <div className="mt-4 flex flex-wrap items-end gap-3">
                  <label className="flex-1 min-w-52">
                    <span className="text-sm font-semibold text-violet-200/80">Leaderboard handle (optional)</span>
                    <input
                      value={handle}
                      onChange={(e) => setHandle(e.target.value.slice(0, 24))}
                      placeholder="Anonymous Human"
                      className="mt-1 w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2.5 text-sm focus:outline-none focus:border-lime-300"
                    />
                  </label>
                  <button
                    onClick={runAnalysis}
                    disabled={!hasInput || analyzing}
                    className="rounded-full bg-lime-300 px-6 py-3 text-sm font-bold text-[#0b0812] hover:bg-lime-200 transition disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    {analyzing ? "Analyzing…" : "Analyze my files"}
                  </button>
                </div>

                {error && <p className="mt-3 text-sm text-red-400">{error}</p>}

                <div className="mt-4 rounded-2xl bg-white/5 border border-white/10 p-4 text-sm text-violet-200/75">
                  <p className="font-bold text-white">Privacy, before you press the button</p>
                  <p className="mt-1">
                    Your files are scrubbed <strong>in this browser</strong> before analysis: emails, phone numbers,
                    street addresses, card-like numbers, and API keys are replaced with redaction markers, and the
                    app shows you exactly what was removed. Your raw file text never leaves this page — the
                    leaderboard stores a handle and nine numbers, nothing else. Delete-my-data is one click, no
                    account needed (your entry is keyed to a token in this browser).
                  </p>
                </div>
              </div>
            </section>

            {scrubSummary && (
              <section className="mt-6">
                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-sm">
                  <p className="font-bold">Scrub report</p>
                  {scrubSummary.length === 0 ? (
                    <p className="mt-1 text-violet-200/70">Nothing that looked like personal data was found — nothing redacted.</p>
                  ) : (
                    <ul className="mt-1 space-y-1 text-violet-200/80">
                      {scrubSummary.map((s) => (
                        <li key={s.type}>• {s.count} × {s.label} redacted</li>
                      ))}
                    </ul>
                  )}
                </div>
              </section>
            )}

            {verdictNote && <p className="mt-4 text-center text-sm text-violet-200/70">{verdictNote}</p>}

            {result && (
              <section className="mt-8">
                <ReportCard
                  result={result}
                  handle={handle.trim() || "Anonymous Human"}
                  verified={verified}
                  auth={auth}
                  onSignIn={() => setShowAuth(true)}
                  onSubmit={handleSubmit}
                />
              </section>
            )}
          </>
        )}

        {view === "leaderboard" && <div className="pt-10"><Leaderboard auth={auth} onSignIn={() => setShowAuth(true)} /></div>}
      </main>

      <footer className="border-t border-white/10 py-8">
        <div className="mx-auto max-w-6xl px-4 text-sm text-violet-200/60">
          <p className="font-bold text-white">SoulScore</p>
          <p className="mt-1">
            Scores are computed from your words, in your browser, with the formulas on the tin. Roast Mode is
            a joke, not a diagnosis — and the leaderboard is opt-in, pseudonymous, and scores-only.
            {isBackendConfigured() ? " Backend connected." : " Demo mode: backend not connected yet."}
          </p>
        </div>
      </footer>

      {showAuth && <AuthPanel onClose={() => setShowAuth(false)} />}
    </div>
  );
}
