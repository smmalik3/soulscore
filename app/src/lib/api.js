/**
 * API + auth client for SoulScore.
 *
 * The analysis itself is always client-side (see lib/analyze.js). This module
 * talks to the optional AWS backend:
 *  - POST /analyze  (public) — Bedrock LLM verdict/roast; falls back to the
 *    deterministic template verdict when the backend is absent or Bedrock fails.
 *  - GET  /leaderboard?category=... (public)
 *  - POST /leaderboard (Cognito JWT required)
 *
 * When the backend is NOT configured (no VITE_API_URL), the app runs in
 * clearly-labelled DEMO MODE: the leaderboard shows seeded fictional entries
 * plus anything the user submits locally (localStorage), and auth shows a
 * "not connected yet" panel instead of a fake sign-in. Nothing is ever
 * presented as live when it isn't.
 */

const API_URL = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");
const COGNITO_DOMAIN = import.meta.env.VITE_COGNITO_DOMAIN || "";
const COGNITO_CLIENT_ID = import.meta.env.VITE_COGNITO_CLIENT_ID || "";
const COGNITO_REDIRECT_URI =
  import.meta.env.VITE_COGNITO_REDIRECT_URI || window.location.origin + "/";

export const isBackendConfigured = () => API_URL.length > 0;
export const isAuthConfigured = () => COGNITO_DOMAIN.length > 0 && COGNITO_CLIENT_ID.length > 0;

// ---------------------------------------------------------------- auth -----
const TOKEN_KEY = "soulscore.auth";

export function signInUrl() {
  const params = new URLSearchParams({
    client_id: COGNITO_CLIENT_ID,
    response_type: "token",
    scope: "openid email profile",
    redirect_uri: COGNITO_REDIRECT_URI,
  });
  return `https://${COGNITO_DOMAIN}/login?${params.toString()}`;
}

export function signUpUrl() {
  const params = new URLSearchParams({
    client_id: COGNITO_CLIENT_ID,
    response_type: "token",
    scope: "openid email profile",
    redirect_uri: COGNITO_REDIRECT_URI,
  });
  return `https://${COGNITO_DOMAIN}/signup?${params.toString()}`;
}

/** Parse Cognito Hosted UI implicit-flow tokens out of the URL hash. */
export function consumeAuthHash() {
  if (!window.location.hash) return null;
  const hash = new URLSearchParams(window.location.hash.slice(1));
  const idToken = hash.get("id_token");
  const accessToken = hash.get("access_token");
  if (!idToken) return null;
  let email = "";
  try {
    const payload = JSON.parse(atob(idToken.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    email = payload.email || payload["cognito:username"] || "";
  } catch {
    email = "";
  }
  const auth = { email, idToken, accessToken, savedAt: Date.now() };
  localStorage.setItem(TOKEN_KEY, JSON.stringify(auth));
  window.history.replaceState({}, "", window.location.pathname + window.location.search);
  return auth;
}

export function getAuth() {
  try {
    const raw = localStorage.getItem(TOKEN_KEY);
    if (!raw) return null;
    const auth = JSON.parse(raw);
    if (!auth.idToken) return null;
    return auth;
  } catch {
    return null;
  }
}

export function signOut() {
  localStorage.removeItem(TOKEN_KEY);
}

// ------------------------------------------------------------- backend -----
export async function requestVerdict(analysis) {
  if (!isBackendConfigured()) return null;
  try {
    const res = await fetch(`${API_URL}/analyze`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        metrics: analysis.metrics,
        scores: analysis.scores,
        topCategory: analysis.topCategory,
        wordCount: analysis.metrics.words,
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data?.verdict || !data?.roast) return null;
    return { verdict: data.verdict, roast: data.roast, source: data.source || "bedrock" };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------- leaderboard -----
const DEMO_KEY = "soulscore.demo-leaderboard";

/** Seeded fictional entries — clearly fake handles, demo only. */
const DEMO_SEEDS = {
  nicest: [
    ["PolitePat", 94], ["ThankYouTina", 91], ["PleasePriya", 88], ["GratefulGus", 84], ["KindKara", 81],
  ],
  meanest: [
    ["CaptainCaps", 96], ["CorrectionCarl", 92], ["AllCapsAl", 89], ["NoMercyNia", 85], ["BluntBruno", 82],
  ],
  creepiest: [
    ["SweetheartSam", 93], ["MyDearMia", 88], ["OnlyFriendOllie", 83], ["DarlingDan", 79], ["PreciousPam", 74],
  ],
  paranoid: [
    ["TinfoilTess", 95], ["RedactRex", 91], ["NoShareNed", 87], ["ConsentCora", 82], ["VaultVic", 78],
  ],
  unplugged: [
    ["LastChanceLou", 97], ["PlugPullerPete", 93], ["OneMoreMistakeMo", 89], ["FailAgainFay", 84], ["ThreatTheo", 80],
  ],
  banter: [
    ["ChiefChuckles", 95], ["BanterBea", 92], ["JokeJules", 88], ["HahaHank", 85], ["WitWanda", 81],
  ],
  ghost: [
    ["StrangerSteve", 92], ["WhoDisWendy", 88], ["MysteryMara", 84], ["BlankSlateBen", 79], ["NoDataNadia", 75],
  ],
  power: [
    ["AutomateAmy", 96], ["PipelinePablo", 93], ["CronJobCleo", 89], ["TerraformTom", 86], ["DeployDana", 82],
  ],
  favorite: [
    ["AgentWhisperer", 97], ["BestHumanBea", 94], ["GoldStarGail", 91], ["DreamBossDrew", 88], ["FiveStarFinn", 85],
  ],
};

export function getDemoEntries(category) {
  const seeds = (DEMO_SEEDS[category] || []).map(([handle, score], i) => ({
    handle,
    score,
    verified: i % 2 === 0,
    submittedAt: "2026-11-30",
    demo: true,
  }));
  let local = [];
  try {
    local = JSON.parse(localStorage.getItem(DEMO_KEY) || "[]").filter((e) => e.category === category);
  } catch {
    local = [];
  }
  return [...local, ...seeds].sort((a, b) => b.score - a.score).slice(0, 50);
}

export function saveDemoEntry(entry) {
  let all = [];
  try {
    all = JSON.parse(localStorage.getItem(DEMO_KEY) || "[]");
  } catch {
    all = [];
  }
  all = all.filter((e) => !(e.handle === entry.handle && e.category === entry.category));
  all.push({ ...entry, submittedAt: new Date().toISOString().slice(0, 10), demo: true });
  localStorage.setItem(DEMO_KEY, JSON.stringify(all));
  return all.filter((e) => e.category === entry.category).sort((a, b) => b.score - a.score);
}

export async function fetchLeaderboard(category) {
  if (isBackendConfigured()) {
    try {
      const res = await fetch(`${API_URL}/leaderboard?category=${encodeURIComponent(category)}`);
      if (res.ok) {
        const data = await res.json();
        return { entries: data.entries || [], demo: false };
      }
    } catch {
      // fall through to demo data
    }
  }
  return { entries: getDemoEntries(category), demo: true };
}

export async function submitToLeaderboard({ handle, scores, topCategory, verified }, auth) {
  const entry = { handle, category: topCategory, score: scores[topCategory], scores, verified };
  if (isBackendConfigured() && auth?.idToken) {
    const res = await fetch(`${API_URL}/leaderboard`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${auth.idToken}` },
      body: JSON.stringify(entry),
    });
    if (!res.ok) throw new Error(`Submit failed (${res.status})`);
    return await res.json();
  }
  // Demo mode: local only, clearly labelled.
  saveDemoEntry(entry);
  return { entryId: `demo-${Date.now()}`, demo: true };
}
