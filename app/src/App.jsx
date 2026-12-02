import { useEffect, useMemo, useRef, useState } from "react";
import JSZip from "jszip";
import { analyzeFiles } from "./lib/analyze";
import { scrubFiles } from "./lib/scrub";
import { checkInput } from "./lib/inputCheck";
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
import { HowItWorks, Privacy } from "./components/TrustPages";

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

/** The jury's deliberation, read out one line at a time. */
function deliberationSteps(files) {
  const names = files.map((f) => f.name);
  const agentsName = names.find((n) => /agent/i.test(n)) || "your AGENTS.md";
  const soulName = names.find((n) => /soul/i.test(n)) || "the soul file";
  return [
    "Hearing testimony…",
    `Cross-examining ${agentsName}…`,
    `Reading ${soulName} into the record…`,
    "The jury deliberates…",
  ];
}

export default function App() {
  const [view, setView] = useState("analyze"); // analyze | leaderboard | how-it-works | privacy
  const [tab, setTab] = useState("paste"); // paste | upload | zip
  const [pasteText, setPasteText] = useState("");
  const [files, setFiles] = useState([]);
  const [handle, setHandle] = useState("");
  const [result, setResult] = useState(null);
  const [scrubSummary, setScrubSummary] = useState(null);
  const [inputNotes, setInputNotes] = useState([]);
  const [verified, setVerified] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [delibSteps, setDelibSteps] = useState([]);
  const [delibStep, setDelibStep] = useState(0);
  const [verdictNote, setVerdictNote] = useState("");
  const [auth, setAuth] = useState(null);
  const [showAuth, setShowAuth] = useState(false);
  const [error, setError] = useState("");
  const delibTimer = useRef(null);

  useEffect(() => {
    const fromHash = consumeAuthHash();
    setAuth(fromHash || getAuth());
  }, []);

  // Trust pages and the docket start at the top, not mid-scroll.
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [view]);

  useEffect(() => () => {
    if (delibTimer.current) clearInterval(delibTimer.current);
  }, []);

  const hasInput = useMemo(() => {
    if (tab === "paste") return pasteText.trim().length > 20;
    return files.length > 0;
  }, [tab, pasteText, files]);

  const pasteWords = useMemo(
    () => (pasteText.trim() ? pasteText.trim().split(/\s+/).length : 0),
    [pasteText]
  );
  const uploadWords = useMemo(
    () => files.reduce((n, f) => n + (f.text.trim() ? f.text.trim().split(/\s+/).length : 0), 0),
    [files]
  );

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
    setVerdictNote("");
    setResult(null);
    const inputFiles = await collectFiles();
    if (inputFiles.length === 0 || inputFiles.every((f) => f.text.trim().length < 20)) {
      setError("The court needs more than that — at least a few lines of file text (ideally 100+ words). Paste the whole file if you can.");
      return;
    }
    // UI-layer input notes only (thin paste, mostly code, non-Latin script).
    // Scores are untouched.
    setInputNotes(checkInput(inputFiles).notes);
    const scrubbed = scrubFiles(inputFiles);
    setScrubSummary(scrubbed.summary);
    setVerified(tab !== "paste");
    const analysis = analyzeFiles(scrubbed.files);

    // The jury deliberates: read the steps out one at a time, then the verdict.
    const steps = deliberationSteps(inputFiles);
    setDelibSteps(steps);
    setDelibStep(0);
    setAnalyzing(true);
    let i = 0;
    delibTimer.current = setInterval(() => {
      i += 1;
      if (i < steps.length) {
        setDelibStep(i);
      } else {
        clearInterval(delibTimer.current);
        delibTimer.current = null;
        setResult(analysis);
        setAnalyzing(false);
        document.getElementById("verdict")?.scrollIntoView({ behavior: "smooth", block: "start" });

        // Optional LLM verdict from the backend (Bedrock). Template stays if
        // the backend is absent or the call fails — never block on it.
        if (isBackendConfigured()) {
          setVerdictNote("Asking the LLM for its verdict…");
          requestVerdict(analysis).then((llm) => {
            if (llm) {
              setResult((prev) =>
                prev ? { ...prev, verdict: llm.verdict, roast: llm.roast, roastSource: llm.source } : prev
              );
              setVerdictNote("");
            } else {
              setVerdictNote("LLM verdict unavailable — showing the deterministic template verdict.");
            }
          });
        }
      }
    }, 700);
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
    <div className="min-h-screen bg-ink text-parchment paper-grain paper-grain-dark">
      <header className="sticky top-0 z-40 border-b border-brass/30 bg-ink/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-3 gap-y-2 px-3 py-3">
          <button onClick={() => setView("analyze")} className="flex shrink-0 items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-seal font-display text-lg font-black text-parchment ring-2 ring-seal-dark ring-offset-2 ring-offset-ink">
              S
            </span>
            <span className="text-left leading-none">
              <span className="block font-display text-xl font-black tracking-tight">SoulScore</span>
              <span className="mt-0.5 block font-mono text-[9px] uppercase tracking-[0.22em] text-brass">
                Court of Agent Affairs
              </span>
            </span>
          </button>
          <nav className="flex items-center gap-1 sm:gap-4">
            <button
              onClick={() => setView("analyze")}
              className={`whitespace-nowrap rounded-none border-b-2 px-3 py-1.5 font-mono text-xs font-semibold uppercase tracking-widest ${
                view === "analyze"
                  ? "border-brass text-brass-bright"
                  : "border-transparent text-parchment/70 hover:text-parchment"
              }`}
            >
              <span className="sm:hidden">Evidence</span>
              <span className="hidden sm:inline">Submit Evidence</span>
            </button>
            <button
              onClick={() => setView("leaderboard")}
              className={`whitespace-nowrap rounded-none border-b-2 px-3 py-1.5 font-mono text-xs font-semibold uppercase tracking-widest ${
                view === "leaderboard"
                  ? "border-brass text-brass-bright"
                  : "border-transparent text-parchment/70 hover:text-parchment"
              }`}
            >
              <span className="sm:hidden">Docket</span>
              <span className="hidden sm:inline">The Docket</span>
            </button>
            {auth ? (
              <span className="flex items-center gap-2">
                <span className="hidden max-w-40 truncate font-mono text-xs text-parchment/60 sm:inline">
                  {auth.email}
                </span>
                <button
                  onClick={() => {
                    signOut();
                    setAuth(null);
                  }}
                  className="whitespace-nowrap border border-parchment/25 px-3 py-1.5 font-mono text-xs font-semibold uppercase tracking-widest hover:border-brass hover:text-brass-bright"
                >
                  Sign out
                </button>
              </span>
            ) : (
              <button
                onClick={() => setShowAuth(true)}
                className="whitespace-nowrap bg-brass px-4 py-1.5 font-mono text-xs font-bold uppercase tracking-widest text-ink hover:bg-brass-bright"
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
            <section className="grid items-center gap-10 pt-10 sm:pt-16 lg:grid-cols-[1.15fr_0.85fr]">
              <div>
                <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.3em] text-brass">
                  Case No. 001 · In the Court of Agent Affairs
                </p>
                <h1 className="mt-4 font-display text-5xl font-black leading-[1.02] tracking-tight sm:text-6xl">
                  Your agent has been{" "}
                  <em className="text-brass-bright">keeping notes.</em>
                </h1>
                <p className="mt-5 max-w-xl text-lg leading-relaxed text-parchment/75">
                  Every soul.md, identity.md, and AGENTS.md is a witness statement about you.
                  Submit yours as evidence and the court will return the verdict: nine scores,
                  the exhibits, and a sentence.
                </p>
                <div className="mt-7 flex flex-wrap gap-3">
                  <button
                    onClick={() => document.getElementById("analyzer")?.scrollIntoView({ behavior: "smooth" })}
                    className="bg-brass px-6 py-3 font-mono text-sm font-bold uppercase tracking-widest text-ink transition hover:bg-brass-bright"
                  >
                    Submit your evidence →
                  </button>
                  <button
                    onClick={loadDemo}
                    className="border border-parchment/30 px-6 py-3 font-mono text-sm font-bold uppercase tracking-widest text-parchment transition hover:border-brass hover:text-brass-bright"
                  >
                    Try the demo case
                  </button>
                </div>
                <p className="mt-4 font-mono text-xs leading-relaxed text-parchment/50">
                  Analysis is anonymous and runs in your browser. Only taking the stand on the
                  leaderboard needs an account.
                  {!isBackendConfigured() && " Demo mode: backend not connected yet."}
                </p>
              </div>

              <div className="relative mx-auto w-full max-w-md rotate-1">
                <div className="parchment paper-grain p-6 sm:p-7">
                  <p className="text-center font-mono text-[10px] font-semibold uppercase tracking-[0.3em] text-ink-on-paper-soft">
                    In the Court of Agent Affairs
                  </p>
                  <h2 className="mt-2 text-center font-display text-3xl font-black tracking-tight text-ink-on-paper">
                    Docket Sheet
                  </h2>
                  <div className="my-4 border-t-2 border-ink-on-paper/70" />
                  <dl className="space-y-2.5 font-mono text-sm text-ink-on-paper">
                    <div className="flex justify-between gap-4">
                      <dt className="uppercase tracking-widest text-ink-on-paper-soft">Case No.</dt>
                      <dd className="font-semibold">001</dd>
                    </div>
                    <div className="flex justify-between gap-4">
                      <dt className="uppercase tracking-widest text-ink-on-paper-soft">The Accused</dt>
                      <dd className="font-semibold">You</dd>
                    </div>
                    <div className="flex justify-between gap-4">
                      <dt className="uppercase tracking-widest text-ink-on-paper-soft">The Witness</dt>
                      <dd className="font-semibold">Your agent</dd>
                    </div>
                    <div className="flex justify-between gap-4">
                      <dt className="uppercase tracking-widest text-ink-on-paper-soft">Charges</dt>
                      <dd className="font-semibold">9 counts</dd>
                    </div>
                    <div className="flex justify-between gap-4">
                      <dt className="uppercase tracking-widest text-ink-on-paper-soft">Status</dt>
                      <dd className="font-semibold text-seal">Awaiting evidence</dd>
                    </div>
                  </dl>
                  <div className="my-4 border-t border-ink-on-paper/30" />
                  <p className="text-center font-display text-sm italic text-ink-on-paper-soft">
                    “The files speak for themselves. Unfortunately for you, they do.”
                  </p>
                </div>
                <div className="stamp absolute -right-2 -top-3 rotate-6 bg-ink/0 px-3 py-1 text-sm sm:-right-4">
                  Exhibit A
                </div>
              </div>
            </section>

            <section className="mt-14 grid gap-px border border-brass/25 bg-brass/25 sm:grid-cols-3">
              {[
                { n: "I", t: "Submit the evidence", d: "Drop in your soul files — single files, several at once, or a zip. PII is scrubbed in your browser before anything is read into the record." },
                { n: "II", t: "The jury deliberates", d: "Nine real scores from your actual words — politeness, unplug threats, rule density, banter — with the lines that prove them, entered as exhibits." },
                { n: "III", t: "The verdict is read", d: "A sentence, a stamp, and a shareable verdict sheet. Sign in to take the stand — the docket stores your handle and scores only. Never your file text. Ever." },
              ].map((s) => (
                <div key={s.n} className="bg-ink-soft p-5">
                  <p className="font-display text-2xl font-black text-brass">{s.n}.</p>
                  <p className="mt-2 font-display text-lg font-bold">{s.t}</p>
                  <p className="mt-1 text-sm leading-relaxed text-parchment/65">{s.d}</p>
                </div>
              ))}
            </section>

            <section id="analyzer" className="mt-12 scroll-mt-24">
              <div className="parchment paper-grain p-5 sm:p-7">
                <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.3em] text-seal">
                  Evidence locker
                </p>
                <h2 className="mt-1 font-display text-3xl font-black tracking-tight text-ink-on-paper">
                  Submit your evidence
                </h2>

                <div className="mt-5 flex flex-wrap gap-2">
                  {[
                    ["paste", "Paste text"],
                    ["upload", "Upload files"],
                    ["zip", "Upload a zip"],
                  ].map(([key, label]) => (
                    <button
                      key={key}
                      onClick={() => setTab(key)}
                      className={`border px-4 py-2 font-mono text-xs font-semibold uppercase tracking-widest ${
                        tab === key
                          ? "border-ink-on-paper bg-ink-on-paper text-parchment"
                          : "border-ink-on-paper/30 text-ink-on-paper hover:border-ink-on-paper"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                  <button
                    onClick={loadDemo}
                    className="border border-brass-dim bg-brass px-4 py-2 font-mono text-xs font-bold uppercase tracking-widest text-ink hover:bg-brass-bright"
                  >
                    Load demo files
                  </button>
                </div>

                {tab === "paste" && (
                  <>
                    <textarea
                      value={pasteText}
                      onChange={(e) => setPasteText(e.target.value)}
                      rows={10}
                      placeholder={"Paste your soul.md, identity.md, AGENTS.md or memory.md here…\n\nTip: paste the whole file. The more words, the fairer the trial."}
                      className="mt-4 w-full border border-ink-on-paper/30 bg-paper p-4 font-mono text-sm text-ink-on-paper placeholder:text-ink-on-paper/40 focus:border-brass-dim focus:outline-none"
                    />
                    {pasteWords > 0 && (
                      <p className="mt-2 font-mono text-xs text-ink-on-paper-soft">
                        {pasteWords.toLocaleString()} words on the record
                        {pasteWords < 100 &&
                          " — the court prefers at least 100 for a fair trial. Paste the whole file if you can."}
                      </p>
                    )}
                  </>
                )}

                {tab === "upload" && (
                  <div className="mt-4">
                    <label className="block cursor-pointer border-2 border-dashed border-ink-on-paper/40 bg-paper/60 p-6 text-center hover:border-brass-dim">
                      <span className="font-display text-lg font-bold text-ink-on-paper">
                        Drop .md / .txt files here, or click to choose
                      </span>
                      <span className="mt-1 block font-mono text-xs text-ink-on-paper-soft">
                        soul.md, identity.md, agents.md, memory.md, user.md — as many as you like
                      </span>
                      <input type="file" multiple accept=".md,.txt,.markdown" onChange={handleFilesPicked} className="hidden" />
                    </label>
                    {files.length > 0 && (
                      <ul className="mt-3 space-y-1">
                        {files.map((f, i) => (
                          <li key={i} className="flex items-center justify-between bg-ink-on-paper/5 px-3 py-2 font-mono text-sm text-ink-on-paper">
                            <span className="truncate">{f.name} <span className="text-ink-on-paper-soft">({f.text.length.toLocaleString()} chars)</span></span>
                            <button onClick={() => setFiles(files.filter((_, j) => j !== i))} className="px-2 text-ink-on-paper-soft hover:text-seal">×</button>
                          </li>
                        ))}
                      </ul>
                    )}
                    {files.length > 0 && (
                      <p className="mt-2 font-mono text-xs text-ink-on-paper-soft">
                        {uploadWords.toLocaleString()} words across {files.length} file{files.length === 1 ? "" : "s"}
                        {uploadWords < 100 && " — the court prefers at least 100 for a fair trial."}
                      </p>
                    )}
                  </div>
                )}

                {tab === "zip" && (
                  <div className="mt-4">
                    <label className="block cursor-pointer border-2 border-dashed border-ink-on-paper/40 bg-paper/60 p-6 text-center hover:border-brass-dim">
                      <span className="font-display text-lg font-bold text-ink-on-paper">
                        Drop a .zip of your harness files, or click to choose
                      </span>
                      <span className="mt-1 block font-mono text-xs text-ink-on-paper-soft">
                        .md and .txt files inside the zip are extracted in your browser
                      </span>
                      <input type="file" accept=".zip" onChange={handleZipPicked} className="hidden" />
                    </label>
                    {files.length > 0 && (
                      <ul className="mt-3 space-y-1">
                        {files.map((f, i) => (
                          <li key={i} className="flex items-center justify-between bg-ink-on-paper/5 px-3 py-2 font-mono text-sm text-ink-on-paper">
                            <span className="truncate">{f.name}</span>
                            <button onClick={() => setFiles(files.filter((_, j) => j !== i))} className="px-2 text-ink-on-paper-soft hover:text-seal">×</button>
                          </li>
                        ))}
                      </ul>
                    )}
                    {files.length > 0 && (
                      <p className="mt-2 font-mono text-xs text-ink-on-paper-soft">
                        {uploadWords.toLocaleString()} words across {files.length} file{files.length === 1 ? "" : "s"}
                        {uploadWords < 100 && " — the court prefers at least 100 for a fair trial."}
                      </p>
                    )}
                  </div>
                )}

                <div className="mt-4 flex flex-wrap items-end gap-3">
                  <label className="min-w-52 flex-1">
                    <span className="font-mono text-xs font-semibold uppercase tracking-widest text-ink-on-paper-soft">
                      Name for the record (optional)
                    </span>
                    <input
                      value={handle}
                      onChange={(e) => setHandle(e.target.value.slice(0, 24))}
                      placeholder="Anonymous Human"
                      className="mt-1 w-full border border-ink-on-paper/30 bg-paper px-3 py-2.5 text-sm text-ink-on-paper focus:border-brass-dim focus:outline-none"
                    />
                  </label>
                  <button
                    onClick={runAnalysis}
                    disabled={!hasInput || analyzing}
                    className="bg-seal px-6 py-3 font-mono text-sm font-bold uppercase tracking-widest text-parchment transition hover:bg-seal-dark disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {analyzing ? "The jury is out…" : "Call the court to order"}
                  </button>
                </div>

                {error && <p className="mt-3 font-mono text-sm text-seal">{error}</p>}

                <div className="mt-4 border border-ink-on-paper/20 bg-paper/60 p-4 text-sm text-ink-on-paper">
                  <p className="font-mono text-xs font-bold uppercase tracking-[0.2em]">Chain of custody</p>
                  <p className="mt-1 leading-relaxed">
                    Your files are scrubbed <strong>in this browser</strong> before anything is read
                    into the record: emails, phone numbers, street addresses, card-like numbers, and
                    API keys are replaced with redaction markers, and the court shows you exactly
                    what was removed. Your raw file text never leaves this page — the docket stores
                    a handle and nine numbers, nothing else. Delete-my-data is one click, no account
                    needed (your entry is keyed to a token in this browser).
                  </p>
                </div>
              </div>
            </section>

            {scrubSummary && (
              <section className="mt-6">
                <div className="border border-brass/30 bg-ink-soft p-4 font-mono text-sm">
                  <p className="text-xs font-bold uppercase tracking-[0.2em] text-brass">Chain of custody — redactions on the record</p>
                  {scrubSummary.length === 0 ? (
                    <p className="mt-1 text-parchment/70">Nothing that looked like personal data was found — nothing redacted.</p>
                  ) : (
                    <ul className="mt-1 space-y-1 text-parchment/80">
                      {scrubSummary.map((s) => (
                        <li key={s.type}>• {s.count} × {s.label} redacted</li>
                      ))}
                    </ul>
                  )}
                </div>
              </section>
            )}

            {analyzing && (
              <section className="mt-8">
                <div className="border border-brass/30 bg-ink-soft p-6 sm:p-8">
                  <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.3em] text-brass">
                    Court in session
                  </p>
                  <ul className="mt-4 space-y-2.5 font-mono text-sm sm:text-base">
                    {delibSteps.map((step, i) => (
                      <li
                        key={step}
                        className={`delib-in ${i < delibStep ? "text-parchment/45" : i === delibStep ? "text-brass-bright" : "text-parchment/25"}`}
                        style={{ animationDelay: `${i * 0.05}s` }}
                      >
                        {i < delibStep ? "✓ " : i === delibStep ? "▸ " : "· "}
                        {step}
                      </li>
                    ))}
                  </ul>
                </div>
              </section>
            )}

            {verdictNote && <p className="mt-4 text-center font-mono text-sm text-parchment/60">{verdictNote}</p>}

            {result && inputNotes.length > 0 && (
              <section className="mt-6">
                <div className="border border-brass/40 bg-brass/10 p-4">
                  <p className="font-mono text-xs font-bold uppercase tracking-[0.2em] text-brass-bright">
                    A note from the clerk, before the verdict is read
                  </p>
                  <ul className="mt-1.5 space-y-1 font-mono text-sm leading-relaxed text-parchment/85">
                    {inputNotes.map((n, i) => (
                      <li key={i}>• {n}</li>
                    ))}
                  </ul>
                </div>
              </section>
            )}

            {result && (
              <section id="verdict" className="mt-8 scroll-mt-24">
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

        {view === "how-it-works" && <HowItWorks onBack={() => setView("analyze")} />}

        {view === "privacy" && <Privacy onBack={() => setView("analyze")} />}
      </main>

      <footer className="border-t border-brass/25 py-8">
        <div className="mx-auto max-w-6xl px-4 text-sm text-parchment/55">
          <p className="font-display text-lg font-black text-parchment">SoulScore</p>
          <p className="font-mono text-[11px] uppercase tracking-[0.25em] text-brass">The Court of Agent Affairs</p>
          <p className="mt-3 max-w-2xl leading-relaxed">
            Scores are computed from your words, in your browser, with the formulas on the tin. The
            sentence is a joke, not a diagnosis — and the docket is opt-in, pseudonymous, and
            scores-only.
            {isBackendConfigured() ? " Backend connected." : " Demo mode: backend not connected yet."}
          </p>
          <p className="mt-4 flex flex-wrap gap-x-6 gap-y-2 font-mono text-xs font-semibold uppercase tracking-widest">
            <button onClick={() => setView("how-it-works")} className="text-brass-bright hover:text-brass">
              How scores work →
            </button>
            <button onClick={() => setView("privacy")} className="text-brass-bright hover:text-brass">
              Privacy →
            </button>
            <button onClick={() => setView("leaderboard")} className="text-brass-bright hover:text-brass">
              The Docket →
            </button>
          </p>
        </div>
      </footer>

      {showAuth && <AuthPanel onClose={() => setShowAuth(false)} />}
    </div>
  );
}
