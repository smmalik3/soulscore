import { useState } from "react";
import { CATEGORIES, formatShareText } from "../lib/analyze";

/** Render the verdict as a shareable PNG (1080×1350) — a verdict sheet. */
function drawCardPng(result, handle) {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");

  const INK = "#221a10";
  const INK_SOFT = "#5c5142";
  const PARCH = "#f0e6d2";
  const BRASS = "#c19a3d";
  const SEAL = "#a4161a";

  // Parchment sheet.
  ctx.fillStyle = PARCH;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = "#b39d68";
  ctx.lineWidth = 2;
  ctx.strokeRect(28, 28, W - 56, H - 56);
  ctx.strokeStyle = "#c9b78f";
  ctx.lineWidth = 1;
  ctx.strokeRect(40, 40, W - 80, H - 80);

  ctx.fillStyle = SEAL;
  ctx.font = "600 26px 'IBM Plex Mono', monospace";
  ctx.fillText("CASE FILE — SOULSCORE", 72, 110);
  ctx.fillStyle = INK_SOFT;
  ctx.font = "500 24px 'IBM Plex Mono', monospace";
  ctx.fillText("IN THE COURT OF AGENT AFFAIRS", 72, 146);

  ctx.fillStyle = INK;
  ctx.font = "900 84px Georgia, serif";
  const verdict = result.verdict;
  ctx.fillText(verdict, 72, 260, W - 144);
  ctx.fillStyle = INK_SOFT;
  ctx.font = "italic 500 34px Georgia, serif";
  ctx.fillText(`The accused: ${handle || "Anonymous Human"}`, 72, 316);

  // The stamp.
  const stamp = result.stamp || { text: "CASE OPEN" };
  ctx.save();
  ctx.translate(W - 260, 240);
  ctx.rotate(-0.16);
  ctx.strokeStyle = SEAL;
  ctx.lineWidth = 6;
  ctx.strokeRect(-150, -52, 300, 104);
  ctx.lineWidth = 2;
  ctx.strokeRect(-138, -40, 276, 80);
  ctx.fillStyle = SEAL;
  ctx.font = "900 52px Georgia, serif";
  ctx.textAlign = "center";
  ctx.fillText(stamp.text, 0, 18);
  ctx.restore();
  ctx.textAlign = "left";

  // Charges: top 3.
  ctx.fillStyle = SEAL;
  ctx.font = "600 26px 'IBM Plex Mono', monospace";
  ctx.fillText("CHARGES", 72, 430);
  const top3 = Object.entries(result.scores)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3);
  let y = 500;
  for (const [key, score] of top3) {
    const label = CATEGORIES.find((c) => c.key === key)?.label ?? key;
    ctx.fillStyle = INK;
    ctx.font = "700 34px Georgia, serif";
    ctx.fillText(label, 72, y);
    ctx.fillStyle = SEAL;
    ctx.font = "900 34px Georgia, serif";
    ctx.textAlign = "right";
    ctx.fillText(String(score), W - 72, y);
    ctx.textAlign = "left";
    ctx.fillStyle = "#d8c9a3";
    ctx.fillRect(72, y + 18, W - 144, 16);
    ctx.fillStyle = BRASS;
    ctx.fillRect(72, y + 18, ((W - 144) * score) / 100, 16);
    y += 118;
  }

  // Sentencing.
  ctx.fillStyle = SEAL;
  ctx.font = "600 26px 'IBM Plex Mono', monospace";
  ctx.fillText("SENTENCING", 72, y + 30);
  ctx.fillStyle = INK;
  ctx.font = "italic 500 40px Georgia, serif";
  const words = result.roast.split(" ");
  const lines = [];
  let line = "";
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > W - 144) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  lines.slice(0, 4).forEach((l, i) => ctx.fillText(l, 72, y + 96 + i * 56));

  ctx.fillStyle = INK_SOFT;
  ctx.font = "500 26px 'IBM Plex Mono', monospace";
  ctx.fillText("soulscore.app — get your verdict", 72, H - 72);

  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}

export default function ReportCard({ result, handle, verified, onSubmit, auth, onSignIn }) {
  const [copied, setCopied] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const [submitState, setSubmitState] = useState("idle"); // idle | done | error
  const [submitMsg, setSubmitMsg] = useState("");

  const stamp = result.stamp || { text: "CASE OPEN", sub: "the jury is still out" };
  const top3 = Object.entries(result.scores)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3);
  const exhibits = result.exhibits || [];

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
    a.download = "soulscore-verdict.png";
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
      setSubmitMsg("On the docket. Go defend your title.");
    } catch (e) {
      setSubmitState("error");
      setSubmitMsg(e.message || "Submit failed.");
    }
  }

  return (
    <div className="mx-auto w-full max-w-3xl">
      <div className="parchment paper-grain relative p-6 sm:p-8">
        {/* Case-file header */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b-2 border-ink-on-paper/70 pb-4">
          <div>
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.3em] text-seal">
              Case file — SoulScore
            </p>
            <p className="mt-1 font-mono text-xs text-ink-on-paper-soft">
              Filed {new Date(result.analyzedAt).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" })}
              {" · "}Court of Agent Affairs
            </p>
          </div>
          <div className="text-right">
            <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-ink-on-paper-soft">Top charge</p>
            <p className="font-display text-lg font-black text-ink-on-paper">
              {CATEGORIES.find((c) => c.key === result.topCategory)?.label}
            </p>
            <p className="font-display text-3xl font-black text-seal">{result.topScore}</p>
          </div>
        </div>

        <div className="mt-5">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.3em] text-ink-on-paper-soft">
            The accused
          </p>
          <h2 className="mt-1 font-display text-3xl font-black leading-tight text-ink-on-paper sm:text-4xl">
            {handle || "Anonymous Human"}
          </h2>
          <p className="mt-2 font-display text-2xl italic text-ink-on-paper sm:text-3xl">
            Verdict: {result.verdict}
          </p>
          <p className="mt-2">
            {verified ? (
              <span className="inline-flex items-center border border-brass-dim bg-brass/15 px-2 py-0.5 font-mono text-xs font-semibold uppercase tracking-widest text-brass-dim">
                ✓ Verified upload
              </span>
            ) : (
              <span className="inline-flex items-center border border-ink-on-paper/30 bg-ink-on-paper/5 px-2 py-0.5 font-mono text-xs font-semibold uppercase tracking-widest text-ink-on-paper-soft">
                Pasted text — unverified
              </span>
            )}
          </p>
        </div>

        {/* Charges */}
        <div className="mt-7">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.3em] text-seal">Charges — all nine counts</p>
          <div className="mt-3 space-y-2.5">
            {Object.entries(result.scores).map(([key, score]) => {
              const cat = CATEGORIES.find((c) => c.key === key);
              const isTop = key === result.topCategory;
              return (
                <div key={key} className="flex items-center gap-3">
                  <span className={`w-28 shrink-0 font-mono text-xs sm:w-52 sm:text-sm ${isTop ? "font-bold text-ink-on-paper" : "text-ink-on-paper-soft"}`}>
                    {cat?.label}
                  </span>
                  <div className="h-3 flex-1 overflow-hidden bg-ink-on-paper/10">
                    <div
                      className={`h-full ${isTop ? "bg-seal" : "bg-brass"}`}
                      style={{ width: `${score}%` }}
                    />
                  </div>
                  <span className={`w-8 text-right font-mono text-sm font-bold ${isTop ? "text-seal" : "text-ink-on-paper"}`}>{score}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Exhibits — verbatim lines from the user's own files */}
        <div className="mt-7">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.3em] text-seal">
            Evidence on the record
          </p>
          {exhibits.length > 0 ? (
            <>
              <div className="mt-3 space-y-3">
                {exhibits.map((ex, i) => (
                  <figure key={`${ex.category}-${i}`} className="border-l-4 border-brass bg-paper/70 p-3.5">
                    <figcaption className="font-mono text-[11px] font-bold uppercase tracking-[0.2em] text-brass-dim">
                      Exhibit {String.fromCharCode(65 + i)} — {ex.label} · from {ex.source}
                    </figcaption>
                    <blockquote className="mt-1.5 font-display text-lg italic leading-snug text-ink-on-paper">
                      “{ex.quote}”
                    </blockquote>
                  </figure>
                ))}
              </div>
              <p className="mt-2 font-mono text-xs text-ink-on-paper-soft">
                Verbatim lines from your files, as submitted. Nothing here was written by the court.
              </p>
            </>
          ) : null}
          {exhibits.length < 3 && (
            <p className="mt-3 border border-brass/40 bg-brass/10 px-3.5 py-2.5 font-mono text-xs leading-relaxed text-ink-on-paper">
              {exhibits.length === 0
                ? "No exhibits entered into the record — the file was thin on quotable evidence. The scores still stand; the court simply had nothing to quote."
                : `Only Exhibit${exhibits.length > 1 ? "s A–" + String.fromCharCode(64 + exhibits.length) : " A"} made it into the record — the file was thin on quotable evidence. The scores still stand; the court just had less to quote.`}
            </p>
          )}
        </div>

        {/* Sentencing + stamp */}
        <div className="relative mt-7 border-t-2 border-ink-on-paper/70 pt-5">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.3em] text-seal">Sentencing</p>
          <p className="mt-2 max-w-xl font-display text-xl italic leading-snug text-ink-on-paper sm:text-2xl">
            “{result.roast}”
          </p>
          <p className="mt-2 font-mono text-xs text-ink-on-paper-soft">
            {result.roastSource === "bedrock"
              ? "Sentence handed down by AWS Bedrock (Claude)."
              : "Template sentence — deterministic, from your scores. Connect the backend for an LLM sentence."}
          </p>
          <div className="stamp stamp-slam px-3 py-1 text-lg max-sm:ml-auto max-sm:mt-4 max-sm:w-max sm:absolute sm:right-6 sm:top-5 sm:text-xl">
            {stamp.text}
            <span className="mt-0.5 block font-mono text-[9px] font-semibold normal-case tracking-[0.14em]">
              {stamp.sub}
            </span>
          </div>
        </div>

        <div className="mt-7 flex flex-wrap gap-3">
          <button
            onClick={copySummary}
            className="bg-ink-on-paper px-5 py-2.5 font-mono text-sm font-bold uppercase tracking-widest text-parchment transition hover:bg-ink-soft"
          >
            {copied ? "✓ Copied!" : "Copy the verdict"}
          </button>
          <button
            onClick={downloadPng}
            className="bg-brass px-5 py-2.5 font-mono text-sm font-bold uppercase tracking-widest text-ink transition hover:bg-brass-bright"
          >
            {downloaded ? "✓ Downloaded!" : "Download verdict sheet"}
          </button>
          <button
            onClick={handleSubmit}
            className="bg-seal px-5 py-2.5 font-mono text-sm font-bold uppercase tracking-widest text-parchment transition hover:bg-seal-dark"
          >
            {auth ? "Take the stand →" : "Sign in to take the stand →"}
          </button>
        </div>
        {submitState === "done" && <p className="mt-3 font-mono text-sm text-seal">{submitMsg}</p>}
        {submitState === "error" && <p className="mt-3 font-mono text-sm text-seal">{submitMsg}</p>}

        <p className="mt-5 border-t border-ink-on-paper/20 pt-3 font-mono text-xs leading-relaxed text-ink-on-paper-soft">
          Scores computed in your browser from your files. Top 3: {top3.map(([k, v]) => `${CATEGORIES.find((c) => c.key === k)?.label} ${v}`).join(" · ")}.
          Word count: {result.metrics.words.toLocaleString()} across {result.metrics.files} file(s).
        </p>
      </div>
    </div>
  );
}
