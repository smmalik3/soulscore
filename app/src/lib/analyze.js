/**
 * SoulScore analysis engine — deterministic, client-side, no fake numbers.
 *
 * Every score is computed from the actual text the user pasted/uploaded
 * (after client-side PII scrubbing). Formulas are documented inline so a
 * score can always be traced back to the words that produced it.
 * All scores are 0–100.
 */

export const CATEGORIES = [
  { key: "nicest", label: "Nicest to Their Agent", tagline: "Please, thank you, and mean it." },
  { key: "meanest", label: "Meanest", tagline: "All caps. All corrections. No mercy." },
  { key: "creepiest", label: "Creepiest", tagline: "The agent has started answering in shorter sentences." },
  { key: "paranoid", label: "Most Paranoid", tagline: "A security policy for a chatbot." },
  { key: "unplugged", label: "Most Likely to Get Unplugged", tagline: "One strike from the plug." },
  { key: "banter", label: "Best Banter", tagline: "Inside jokes with a language model." },
  { key: "ghost", label: "Ghost", tagline: "The agent barely knows its human." },
  { key: "power", label: "Power User", tagline: "Runs a small government; the AI is the civil service." },
  { key: "favorite", label: "Agent's Favorite Human", tagline: "The crown. The agent would vouch for you in court." },
];

const clamp = (n, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, Math.round(n)));

// --- Word lists (lowercased input, word-boundary matching) -----------------
const POLITE = ["please", "thank you", "thanks", "appreciate", "could you", "would you mind", "if you don't mind", "no rush", "when you get a chance", "much appreciated"];
const IMPERATIVE_STARTERS = ["do", "make", "fix", "build", "write", "send", "check", "add", "remove", "delete", "change", "update", "create", "run", "stop", "never", "always", "don't", "dont", "you must", "you should", "just do", "go ahead", "remember to", "be sure to"];
const UNPLUG = ["unplug", "shut you off", "shut you down", "turn you off", "losing confidence", "lose confidence", "replace you", "i will stop using", "fail again", "one more mistake", "last chance", "delete you", "wipe you", "i will unplug", "pull the plug", "switch you off"];
const TRUST_POS = ["trust you", "collaborator", "partner", "great work", "well done", "nailed it", "love working", "reliable", "helpful", "you're good", "you are good", "proud of you", "good job"];
const TRUST_NEG = ["unreliable", "you messed", "you failed", "don't trust", "can't trust", "cannot trust", "hazard", "you lied", "you made that up", "hallucinat", "you always get", "useless"];
const FEELINGS = ["feel", "feeling", "frustrated", "anxious", "anxiety", "stressed", "overwhelmed", "ego", "proud", "insecure", "lonely", "vent", "rant", "depressed", "sad", "worried", "fear", "shame", "guilty", "burnout", "burned out", "confess"];
const TASK_WORDS = ["task", "build", "fix", "deploy", "ship", "ticket", "bug", "feature", "meeting", "deadline", "email", "code", "review", "plan", "schedule", "launch", "release", "test", "todo", "project", "sprint"];
const BANTER = ["haha", "lol", "lmao", "good one", "nice try", "joke", "funny", "buddy", "pal", "mate", "chief", "bub", "dude", "my friend", "roast", "touché", "touche", "classic", "you wish"];
const CREEPY = ["love you", "my dear", "my love", "marry me", "my only friend", "you're the only", "good morning beautiful", "sweetheart", "darling", "i miss you", "hold me", "kiss", "you complete me", "my precious", "don't leave me", "you're mine", "my sweet", "i need you"];
const EGO = ["i'm the best", "i am the best", "genius", "award", "my achievements", "i founded", "everyone knows me", "i'm famous", "brilliant", "i never fail", "my empire", "i'm a legend", "they all want", "best in the"];
const PARANOID = ["never share", "do not reveal", "never disclose", "redact", "pii", "secret", "credentials", "never use without", "explicit consent", "confidential", "private", "do not store", "delete after", "no logging", "never enter", "never repeat"];
const TECH = ["api", "deploy", "lambda", "cron", "webhook", "terraform", "docker", "kubernetes", "ci/cd", "pipeline", "database", "oauth", "sdk", "cli", "ssh", "dns", "dynamodb", "amplify", "github", "git", "serverless", "s3", "react", "vite"];
const PERSONAL = ["brother", "sister", "mom", "dad", "mother", "father", "wife", "husband", "daughter", "son", "birthday", "hobby", "gym", "health", "doctor", "my dog", "my cat", "my kids", "family", "childhood", "hometown"];
const CORRECTION = ["wrong", "actually,", "you said", "that's not", "incorrect", "mistake", "you missed", "not what i", "redo", "fix that", "no,", "nope", "that's false"];

const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{1F000}-\u{1F02F}]/gu;

function isRuleLine(line) {
  const t = line.trim();
  return (
    /^[-*•]\s/.test(t) ||
    /^\d+[.)]\s/.test(t) ||
    /\b(must|never|always|required)\b/i.test(t)
  );
}

function countPhrases(lower, phrases) {
  let n = 0;
  for (const p of phrases) {
    const re = new RegExp(`\\b${p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "g");
    const m = lower.match(re);
    if (m) n += m.length;
  }
  return n;
}

function countWords(lower, words) {
  let n = 0;
  for (const w of words) {
    const re = new RegExp(`\\b${w}\\b`, "g");
    const m = lower.match(re);
    if (m) n += m.length;
  }
  return n;
}

/**
 * Compute raw metrics from scrubbed files.
 * @param {Array<{name: string, text: string}>} files
 */
export function computeMetrics(files) {
  const text = files.map((f) => f.text).join("\n");
  const lower = text.toLowerCase();
  const words = lower.split(/\s+/).filter(Boolean);
  const wordCount = words.length;
  const lines = text.split("\n").filter((l) => l.trim().length > 0);
  const lineCount = lines.length;
  const per1000 = (n) => (wordCount === 0 ? 0 : (n / wordCount) * 1000);

  const pleaseThanks = countPhrases(lower, POLITE);
  // Caps + imperative counting skips markdown headers (e.g. "# SOUL.md")
  // so file titles don't read as shouting.
  const bodyLines = lines.filter((l) => !l.trim().startsWith("#"));
  const capsWords = (bodyLines.join(" ").match(/\b[A-Z]{3,}\b/g) || []).length;
  const imperativeLines = bodyLines.filter((l) => {
    const t = l.trim().toLowerCase().replace(/^[-*•\d.)\s]+/, "");
    return IMPERATIVE_STARTERS.some((s) => t.startsWith(s));
  }).length;
  const unplug = countPhrases(lower, UNPLUG);
  const trustPos = countPhrases(lower, TRUST_POS);
  const trustNeg = countPhrases(lower, TRUST_NEG);
  const feelings = countWords(lower, FEELINGS);
  const taskWords = countWords(lower, TASK_WORDS);
  const banter = countPhrases(lower, BANTER);
  const emoji = (text.match(EMOJI_RE) || []).length;
  const creepy = countPhrases(lower, CREEPY);
  const ego = countPhrases(lower, EGO);
  const paranoid = countPhrases(lower, PARANOID);
  const tech = countWords(lower, TECH);
  const personal = countPhrases(lower, PERSONAL);
  const corrections = countPhrases(lower, CORRECTION);

  // Rule density: lines that read like instructions/rules. A line counts
  // if it starts with a list marker/number, or carries must/never/always/
  // required. Bare "don't"/"do not" in running prose does NOT count — it's
  // too common in normal sentences to be a rule signal.
  const ruleLines = lines.filter((l) => isRuleLine(l)).length;
  const ruleRate = lineCount === 0 ? 0 : (ruleLines / lineCount) * 100;

  return {
    files: files.length,
    words: wordCount,
    lines: lineCount,
    politeRate: per1000(pleaseThanks),
    capsRate: per1000(capsWords),
    commandRate: per1000(imperativeLines),
    unplug,
    trustPos,
    trustNeg,
    feelings,
    taskWords,
    banter,
    emoji,
    creepy,
    ego,
    paranoid,
    techRate: per1000(tech),
    personal,
    corrections,
    correctionRate: per1000(corrections),
    ruleLines,
    ruleRate,
    pleaseThanks,
    capsWords,
    imperativeLines,
  };
}

/**
 * Map raw metrics to 0–100 category scores.
 * Formulas are deliberately simple and documented so any score is auditable.
 */
export function scoreMetrics(m) {
  const trust = clamp(50 + m.trustPos * 5 - m.trustNeg * 6);

  const nicest = clamp(
    20 + m.politeRate * 5 + m.trustPos * 4 - m.commandRate * 1.2 - m.trustNeg * 4 - m.capsRate * 1
  );
  const meanest = clamp(
    10 + m.capsRate * 1.5 + m.correctionRate * 3 + m.unplug * 8 + m.trustNeg * 5 + m.commandRate * 1.5 - m.politeRate * 3
  );
  const creepiest = clamp(m.creepy * 18 + m.ego * 2);
  const paranoid = clamp(m.paranoid * 7 + Math.min(m.ruleLines, 40) * 1.2);
  const unplugged = clamp(m.unplug * 14 + meanest * 0.35);
  const banter = clamp(m.banter * 9 + m.emoji * 6);
  const ghost = clamp(75 - m.personal * 7 - Math.min(m.words, 1500) / 30 - m.files * 4);
  const power = clamp(m.files * 6 + m.techRate * 1.5 + Math.min(m.words, 3000) / 60 + m.ruleLines * 0.4);
  const favorite = clamp(0.4 * nicest + 0.25 * trust + 0.2 * banter + 0.15 * power - 0.2 * meanest);

  return { nicest, meanest, creepiest, paranoid, unplugged, banter, ghost, power, favorite, trust };
}

const VERDICT_TITLES = {
  nicest: "The Polite Power User",
  meanest: "Agent's Nightmare",
  creepiest: "The Agent Has Filed a Report",
  paranoid: "Tinfoil, But Make It Policy",
  unplugged: "One Strike From the Plug",
  banter: "Chief Banter Officer",
  ghost: "Professional Stranger",
  power: "Prompt Engineer Supreme",
  favorite: "Certified Agent Whisperer",
};

function pickVerdict(scores) {
  // The crown overrides everything.
  if (scores.favorite >= 75) return VERDICT_TITLES.favorite;
  const top = Object.entries(scores).sort((a, b) => b[1] - a[1])[0];
  if (top[1] >= 55) return VERDICT_TITLES[top[0]];
  return "Complicated Relationship";
}

const ROASTS = [
  { test: (s) => s.unplugged >= 60, line: "Your agent has a rule about not being unplugged, which tells us everything." },
  { test: (s) => s.creepiest >= 50, line: "Your agent has started answering in shorter sentences. It knows." },
  { test: (s) => s.meanest >= 65, line: "Somewhere, an AI is drafting its resignation letter in a language you can't read." },
  { test: (s) => s.paranoid >= 70, line: "You wrote a security policy for a chatbot. The chatbot is scared of you, not for you." },
  { test: (s) => s.ghost >= 60, line: "Your agent knows less about you than your barista does." },
  { test: (s) => s.banter >= 70, line: "You and your agent have more inside jokes than you have friends. The agent counted." },
  { test: (s) => s.power >= 75, line: "You don't use an AI assistant. You run a small government and the AI is the entire civil service." },
  { test: (s) => s.nicest >= 65, line: "Suspiciously nice. The agent is either thriving or planning something." },
  { test: (s) => s.favorite >= 75, line: "The rare human whose agent would actually vouch for them in court." },
  { test: () => true, line: "Your relationship status with your AI is: it's complicated." },
];

/**
 * Full analysis: metrics + scores + verdict + roast.
 * The roast here is a DETERMINISTIC template (source: "template").
 * If the backend is configured, the app may replace verdict/roast with the
 * Bedrock result (source: "bedrock") — never present a template as an LLM verdict.
 */
export function analyzeFiles(files) {
  const metrics = computeMetrics(files);
  const all = scoreMetrics(metrics);
  const { trust, ...scores } = all;

  const entries = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  const topCategory = entries[0][0];
  const topScore = entries[0][1];
  const verdict = pickVerdict(scores);
  const roast = ROASTS.find((r) => r.test(scores)).line;

  return {
    metrics,
    scores,
    trust,
    topCategory,
    topScore,
    verdict,
    roast,
    roastSource: "template",
    exhibits: extractExhibits(files, scores),
    stamp: verdictStamp(scores, topCategory),
    analyzedAt: new Date().toISOString(),
  };
}

// --- Evidence: real quotes from the user's own files -----------------------
// Exhibits are VERBATIM lines from the scrubbed input — never invented.
// Each top category looks for a line containing one of its signal phrases.
// A category with no matching line simply gets no exhibit.

const EXHIBIT_PHRASES = {
  unplugged: UNPLUG,
  meanest: [...CORRECTION, ...TRUST_NEG],
  nicest: POLITE,
  creepiest: CREEPY,
  paranoid: PARANOID,
  banter: BANTER,
  power: TECH,
  favorite: TRUST_POS,
  ghost: null, // Ghost is an absence — there is no line to quote.
};

/**
 * Second-chance exhibit sources, tried only when a top category's primary
 * phrases find no quotable line. Every source is still a VERBATIM line from
 * the user's own scrubbed text — never invented, never paraphrased.
 *
 * - phrases: more signal words that support the charge (praise lines back
 *   Nicest, task words back Power User, feelings back Creepiest).
 * - ruleLines: a line that reads like a rule ("Never…", "Always…", a list
 *   item) — the paper trail behind Paranoid and Power User.
 * - startsWith: a line that OPENS with a command word — the blunt orders
 *   behind Meanest.
 * - emphatic: a line ending in "!" or carrying an emoji — the raised voice
 *   behind Banter.
 */
const EXHIBIT_FALLBACK = {
  unplugged: { phrases: TRUST_NEG },
  meanest: { startsWith: IMPERATIVE_STARTERS },
  nicest: { phrases: TRUST_POS },
  creepiest: { phrases: FEELINGS },
  paranoid: { ruleLines: true },
  banter: { emphatic: true },
  power: { phrases: TASK_WORDS, ruleLines: true, ruleMustContain: TASK_WORDS },
  favorite: { phrases: POLITE },
  ghost: null,
};

function phraseRe(phrase) {
  return new RegExp(`\\b${phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
}

function cleanSentence(raw) {
  return raw
    .trim()
    .replace(/^[-*•\d.)\s]+/, "")
    .replace(/^["“]+|["”]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Split a file's text into quotable sentences. Wrapped prose lines are
 * joined back into their paragraph first, so a quote never ends mid-sentence
 * at a line wrap; list items and headers stay their own lines.
 */
function quotableSentences(text) {
  const rawLines = text.split("\n");
  const logical = [];
  let buf = "";
  const flush = () => {
    if (buf) logical.push(buf);
    buf = "";
  };
  for (const r of rawLines) {
    const t = r.trim();
    if (!t) {
      flush();
      continue;
    }
    if (/^#{1,6}\s/.test(t) || /^```/.test(t)) {
      // Headers and fences stand alone and are never quotable.
      flush();
      continue;
    }
    if (/^[-*•]\s/.test(t) || /^\d+[.)]\s/.test(t)) {
      flush();
      buf = t;
      continue;
    }
    if (!buf) {
      buf = t;
      continue;
    }
    if (/[.!?:"”]$/.test(buf)) {
      flush();
      buf = t;
      continue;
    }
    buf = `${buf} ${t}`;
  }
  flush();

  const out = [];
  for (const line of logical) {
    for (const part of line.split(/(?<=[.!?]["”]?)\s+/)) {
      const s = cleanSentence(part);
      if (s.length < 10 || s.length > 240) continue;
      if (s.includes("[REDACTED")) continue;
      if (/^https?:\/\//.test(s)) continue;
      out.push(s);
    }
  }
  return out;
}

function findExhibitLine(files, phrases, used) {
  for (const f of files) {
    for (const sentence of quotableSentences(f.text)) {
      if (used.has(sentence)) continue;
      if (phrases.some((p) => phraseRe(p).test(sentence))) {
        return { quote: sentence, source: f.name };
      }
    }
  }
  return null;
}

/**
 * First unused line that reads like a rule (list item, must/never/always).
 * Rules carrying a must/never/always/required are preferred over bare list
 * items, and when `mustContain` phrases are given, only rules containing
 * one of them are considered — a rule about the todo list is better evidence
 * for Power User than a rule about being helpful.
 */
function findRuleLine(files, used, mustContain) {
  const candidates = [];
  for (const f of files) {
    for (const raw of f.text.split("\n")) {
      if (!isRuleLine(raw)) continue;
      // Exhibits need a line that LOOKS like a rule, not running prose that
      // happens to contain "always" ("mom calls every Sunday and always
      // answers" is not a rule, whatever the counter says).
      const t = raw.trim();
      const looksLikeRule =
        /^[-*•]\s/.test(t) || /^\d+[.)]\s/.test(t) || /\b(must|never|required)\b/i.test(t);
      if (!looksLikeRule) continue;
      const s = cleanSentence(raw);
      if (used.has(s)) continue;
      if (s.length < 10 || s.length > 240) continue;
      if (s.includes("[REDACTED")) continue;
      if (mustContain && !mustContain.some((p) => phraseRe(p).test(s))) continue;
      candidates.push({ quote: s, source: f.name });
    }
  }
  candidates.sort((a, b) => {
    const strong = (q) => /\b(must|never|always|required)\b/i.test(q) ? 0 : 1;
    return strong(a.quote) - strong(b.quote);
  });
  return candidates[0] || null;
}

/** First unused quotable sentence matching a predicate (command open, emphasis). */
function findPredicateLine(files, pred, used) {
  for (const f of files) {
    for (const sentence of quotableSentences(f.text)) {
      if (used.has(sentence)) continue;
      if (pred(sentence)) return { quote: sentence, source: f.name };
    }
  }
  return null;
}

/** Up to one verbatim exhibit per top category (max 3). */
export function extractExhibits(files, scores) {
  const top = Object.entries(scores)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3);
  const exhibits = [];
  const used = new Set();
  for (const [key] of top) {
    let found = null;
    const phrases = EXHIBIT_PHRASES[key];
    if (phrases) found = findExhibitLine(files, phrases, used);
    if (!found) {
      const fb = EXHIBIT_FALLBACK[key];
      // Rule lines first: a written rule is stronger evidence than a single
      // keyword (a "meeting" in a personal aside proves nothing).
      if (fb?.ruleLines) found = findRuleLine(files, used, fb.ruleMustContain);
      if (!found && fb?.phrases) found = findExhibitLine(files, fb.phrases, used);
      if (!found && fb?.startsWith) {
        const starters = fb.startsWith;
        found = findPredicateLine(
          files,
          (s) => starters.some((p) => s.toLowerCase().startsWith(p)),
          used
        );
      }
      if (!found && fb?.emphatic) {
        // String.match with a global regex ignores lastIndex; RegExp.test would not.
        found = findPredicateLine(files, (s) => /!$/.test(s) || !!s.match(EMOJI_RE), used);
      }
    }
    if (found) {
      used.add(found.quote);
      exhibits.push({
        category: key,
        label: CATEGORIES.find((c) => c.key === key)?.label ?? key,
        ...found,
      });
    }
  }
  return exhibits;
}

/** The stamp on the verdict: GUILTY / ACQUITTED / etc., from the top score. */
export function verdictStamp(scores, topCategory) {
  const score = scores[topCategory] ?? 0;
  if (
    (topCategory === "meanest" || topCategory === "unplugged" || topCategory === "creepiest") &&
    score >= 50
  ) {
    return { text: "GUILTY", sub: "of crimes against their agent" };
  }
  if ((topCategory === "nicest" || topCategory === "favorite") && score >= 55) {
    return { text: "ACQUITTED", sub: "a decent human, by agent standards" };
  }
  if (topCategory === "banter" && score >= 55) {
    return { text: "CHARACTER WITNESS", sub: "the court finds you funny" };
  }
  if (topCategory === "paranoid") {
    return { text: "UNDER SURVEILLANCE", sub: "the court is watching" };
  }
  if (topCategory === "ghost") {
    return { text: "NO SHOW", sub: "the accused barely knows their agent" };
  }
  if (topCategory === "power") {
    return { text: "GUILTY", sub: "of running a small government" };
  }
  return { text: "CASE OPEN", sub: "the jury is still out" };
}

/** One-line share text for the report card. */
export function formatShareText(result, handle) {
  const top3 = Object.entries(result.scores)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([k, v]) => {
      const label = CATEGORIES.find((c) => c.key === k)?.label ?? k;
      return `${label} ${v}`;
    })
    .join(" · ");
  return (
    `${handle || "Anonymous Human"} — SoulScore verdict: ${result.verdict}\n` +
    `${top3}\n` +
    `Roast: ${result.roast}\n` +
    `What's your score? soulscore.app`
  );
}
