import { useState } from "react";
import { CATEGORIES, formatShareText } from "../lib/analyze";

/** Render the report card as a shareable PNG (1080×1350, Wrapped-style). */
function drawCardPng(result, handle) {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");

  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#17102a");
  bg.addColorStop(1, "#0b0812");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = "#c8f542";
  ctx.fillRect(64, 64, 96, 10);
  ctx.fillStyle = "#f3f0fa";
  ctx.font = "800 44px system-ui, sans-serif";
  ctx.fillText("SOULSCORE", 64, 150);
  ctx.fillStyle = "#9b93b3";
  ctx.font = "500 30px system-ui, sans-serif";
  ctx.fillText("What does your AI really think of you?", 64, 196);

  ctx.fillStyle = "#f3f0fa";
  ctx.font = "800 92px system-ui, sans-serif";
  const verdict = result.verdict;
  ctx.fillText(verdict, 64, 330, W - 128);
  ctx.fillStyle = "#c8f542";
  ctx.font = "600 36px system-ui, sans-serif";
  ctx.fillText(handle || "Anonymous Human", 64, 396);

  const top3 = Object.entries(result.scores)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3);
  let y = 500;
  for (const [key, score] of top3) {
    const label = CATEGORIES.find((c) => c.key === key)?.label ?? key;
    ctx.fillStyle = "#f3f0fa";
    ctx.font = "700 34px system-ui, sans-serif";
    ctx.fillText(label, 64, y);
    ctx.fillStyle = "#c8f542";
    ctx.font = "800 34px system-ui, sans-serif";
    ctx.textAlign = "right";
    ctx.fillText(String(score), W - 64, y);
    ctx.textAlign = "left";
    ctx.fillStyle = "#2e2745";
    ctx.fillRect(64, y + 18, W - 128, 18);
    ctx.fillStyle = "#a78bfa";
    ctx.fillRect(64, y + 18, ((W - 128) * score) / 100, 18);
    y += 120;
  }

  // Roast, wrapped.
  ctx.fillStyle = "#9b93b3";
  ctx.font = "600 30px system-ui, sans-serif";
  ctx.fillText("ROAST MODE", 64, y + 20);
  ctx.fillStyle = "#f3f0fa";
  ctx.font = "italic 500 38px Georgia, serif";
  const words = result.roast.split(" ");
  const lines = [];
  let line = "";
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > W - 128) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  lines.slice(0, 4).forEach((l, i) => ctx.fillText(l, 64, y + 76 + i * 52));

  ctx.fillStyle = "#9b93b3";
  ctx.font = "500 28px system-ui, sans-serif";
  ctx.fillText("soulscore.app — get your score", 64, H - 64);

  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}

export default function ReportCard({ result, handle, verified, onSubmit, auth, onSignIn }) {
  const [copied, setCopied] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const [submitState, setSubmitState] = useState("idle"); // idle | done | error
  const [submitMsg, setSubmitMsg] = useState("");

  const top3 = Object.entries(result.scores)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3);

  async function copySummary() {
    try {
      await navigator.clipboard.writeText(formatShareText(result, handle));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  async function downloadPng() {
    const blob = await drawCardPng(result, handle);
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "soulscore-card.png";
    a.click();
    URL.revokeObjectURL(url);
    setDownloaded(true);
    setTimeout(() => setDownloaded(false), 2000);
  }

  async function handleSubmit() {
    if (!auth) {
      onSignIn();
      return;
    }
    setSubmitState("idle");
    try {
      await onSubmit();
      setSubmitState("done");
      setSubmitMsg("On the board. Go defend your title.");
    } catch (e) {
      setSubmitState("error");
      setSubmitMsg(e.message || "Submit failed.");
    }
  }

  return (
    <div className="w-full max-w-3xl mx-auto">
      <div className="rounded-3xl border border-violet-400/20 bg-gradient-to-b from-[#17102a] to-[#0b0812] p-6 sm:p-8 shadow-2xl">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <p className="text-xs font-bold tracking-[0.25em] text-lime-300">SOULSCORE REPORT CARD</p>
            <h2 className="mt-2 text-3xl sm:text-4xl font-extrabold leading-tight">{result.verdict}</h2>
            <p className="mt-1 text-violet-200/70">
              {handle || "Anonymous Human"}
              {verified ? (
                <span className="ml-2 inline-flex items-center rounded-full bg-lime-300/15 px-2 py-0.5 text-xs font-semibold text-lime-300">
                  ✓ Verified upload
                </span>
              ) : (
                <span className="ml-2 inline-flex items-center rounded-full bg-white/10 px-2 py-0.5 text-xs font-semibold text-violet-200/80">
                  Pasted text — unverified
                </span>
              )}
            </p>
          </div>
          <div className="text-right">
            <p className="text-xs text-violet-200/60">Top category</p>
            <p className="text-lg font-bold text-lime-300">
              {CATEGORIES.find((c) => c.key === result.topCategory)?.label}
            </p>
            <p className="text-3xl font-extrabold">{result.topScore}</p>
          </div>
        </div>

        <div className="mt-6 space-y-3">
          {Object.entries(result.scores).map(([key, score]) => {
            const cat = CATEGORIES.find((c) => c.key === key);
            const isTop = key === result.topCategory;
            return (
              <div key={key} className="flex items-center gap-3">
                <span className={`w-28 sm:w-48 shrink-0 text-xs sm:text-sm ${isTop ? "font-bold text-white" : "text-violet-200/80"}`}>
                  {cat?.label}
                </span>
                <div className="h-3 flex-1 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${isTop ? "bg-lime-300" : "bg-violet-400"}`}
                    style={{ width: `${score}%` }}
                  />
                </div>
                <span className={`w-8 text-right text-sm font-bold ${isTop ? "text-lime-300" : ""}`}>{score}</span>
              </div>
            );
          })}
        </div>

        <div className="mt-6 rounded-2xl bg-white/5 border border-white/10 p-4">
          <p className="text-xs font-bold tracking-widest text-violet-200/60">ROAST MODE</p>
          <p className="mt-1 text-lg italic text-white">“{result.roast}”</p>
          <p className="mt-2 text-xs text-violet-200/50">
            {result.roastSource === "bedrock"
              ? "Verdict by AWS Bedrock (Claude)."
              : "Template verdict — deterministic, from your scores. Connect the backend for an LLM verdict."}
          </p>
        </div>

        <div className="mt-6 flex flex-wrap gap-3">
          <button
            onClick={copySummary}
            className="rounded-full bg-white px-5 py-2.5 text-sm font-bold text-[#0b0812] hover:bg-lime-300 transition"
          >
            {copied ? "✓ Copied!" : "Copy summary"}
          </button>
          <button
            onClick={downloadPng}
            className="rounded-full bg-violet-500 px-5 py-2.5 text-sm font-bold text-white hover:bg-violet-400 transition"
          >
            {downloaded ? "✓ Downloaded!" : "Download card PNG"}
          </button>
          <button
            onClick={handleSubmit}
            className="rounded-full bg-lime-300 px-5 py-2.5 text-sm font-bold text-[#0b0812] hover:bg-lime-200 transition"
          >
            {auth ? "Submit to leaderboard" : "Sign in to submit →"}
          </button>
        </div>
        {submitState === "done" && <p className="mt-3 text-sm text-lime-300">{submitMsg}</p>}
        {submitState === "error" && <p className="mt-3 text-sm text-red-400">{submitMsg}</p>}

        <p className="mt-4 text-xs text-violet-200/50">
          Scores computed in your browser from your files. Top 3: {top3.map(([k, v]) => `${CATEGORIES.find((c) => c.key === k)?.label} ${v}`).join(" · ")}.
          Word count: {result.metrics.words.toLocaleString()} across {result.metrics.files} file(s).
        </p>
      </div>
    </div>
  );
}
