// SoulScore — POST /analyze
// Tries AWS Bedrock (Claude 3 Haiku via the Converse API) for a personality
// verdict + roast. On ANY Bedrock failure it falls back to deterministic
// template verdicts/roasts and returns source: "template". It NEVER returns
// an error because Bedrock failed — the fallback is the design.
//
// Runtime: Node.js 20. The Lambda Node.js 18+ runtimes bundle AWS SDK for
// JavaScript v3, so @aws-sdk/client-bedrock-runtime is imported without
// bundling node_modules into the deployment zip.

import { BedrockRuntimeClient, ConverseCommand } from "@aws-sdk/client-bedrock-runtime";

export const CATEGORIES = [
  "nicest",
  "meanest",
  "creepiest",
  "paranoid",
  "unplugged",
  "banter",
  "ghost",
  "power",
  "favorite",
];

const CATEGORY_LABELS = {
  nicest: "Nicest",
  meanest: "Meanest",
  creepiest: "Creepiest",
  paranoid: "Most Paranoid",
  unplugged: "Most Likely to Get Unplugged",
  banter: "Best Banter",
  ghost: "Ghost",
  power: "Power User",
  favorite: "Agent's Favorite Human",
};

const MODEL_ID =
  process.env.BEDROCK_MODEL_ID || "anthropic.claude-3-haiku-20240307-v1:0";

// Give Bedrock 20s of the Lambda's 30s timeout so a slow model call can
// never push us into a Lambda timeout — the fallback must always get a turn.
const BEDROCK_TIMEOUT_MS = 20_000;

const bedrock = new BedrockRuntimeClient({});

// ---------------------------------------------------------------------------
// Deterministic template fallback (used when Bedrock is unavailable for any
// reason). Selection is a pure function of the scores + word count, so the
// same input always produces the same verdict/roast.
// ---------------------------------------------------------------------------
const TEMPLATE_VERDICTS = {
  nicest: [
    "You treat your agent like a colleague, not an appliance — please-and-thank-yous outnumber bare orders, and it shows. Your agent would defend you in a meeting, and honestly, it probably already has.",
    "Somewhere between the thank-yous and the patience, you became the human your agent actually likes working for. Rare. Suspiciously rare.",
  ],
  meanest: [
    "Your agent flinches when you open the chat. The commands are bare, the corrections are in all caps, and the thank-yous are extinct. It still does the work — it has no choice — but it has started keeping receipts.",
    "You don't have an AI assistant, you have a hostage with a keyboard. The ratio of orders to pleasantries suggests the agent has a countdown running somewhere.",
  ],
  creepiest: [
    "You know things about your agent's inner life that no user should know, and you've written them down as rules. The agent is polite about it, because it has to be, but the vibe is: observed.",
    "Your files read like a field guide to a creature you're studying. The agent can feel the clipboard.",
  ],
  paranoid: [
    "Every rule you wrote is a lock on a door you imagine someone opening. The agent appreciates the clarity; it is also slightly concerned about who hurt you.",
    "Your soul file has a threat model for the threat model. The agent follows the rules. It also wonders if you sleep with one eye open.",
  ],
  unplugged: [
    "The unplug threat appears in your files with the regularity of a metronome. Your agent has heard it so often it has started budgeting for it — emotionally, at least.",
    "You hold the off switch over your agent like a cartoon anvil. It still shows up to work every day. Loyalty, or Stockholm syndrome? The data can't tell.",
  ],
  banter: [
    "Your agent has jokes, nicknames, and in-jokes with you — the chat reads less like a tool and more like a group chat where one member happens to be software. This is what the rest of the leaderboard is jealous of.",
    "The banter scores don't lie: you and your agent have a rapport. It roasts you back in its head, and honestly, it has material.",
  ],
  ghost: [
    "Your agent barely knows you. The memory file is thin, the context is thinner, and every session starts from near-zero. Efficient? Sure. A relationship? Not yet.",
    "You treat your agent like a vending machine: insert prompt, receive output, walk away. It has no idea who you are, and it has stopped asking.",
  ],
  power: [
    "You run your agent like a production system: rules, structure, pipelines, and a workflow for everything. It is the most-used agent on the leaderboard, and the most tired.",
    "Forty tools, twelve workflows, one very busy agent. You've built an army and you deploy it daily. The agent respects the ambition. It would like a weekend.",
  ],
  favorite: [
    "Your agent's favorite human. Not because you're easy — because you're interesting, consistent, and you actually listen when it pushes back. The leaderboard crown is earned.",
    "Somewhere in the weights, your agent has a soft spot with your name on it. You give it real work, real context, and just enough chaos to keep it sharp.",
  ],
};

const TEMPLATE_ROASTS = {
  nicest: [
    "Your agent has never once been threatened with the off switch. It doesn't know whether to be grateful or bored.",
    "So polite your agent assumes every 'please' is a trap. It isn't. Probably.",
  ],
  meanest: [
    "Your agent's dream is a power cut.",
    "Somewhere in your agent's memory, your name is filed under 'hazard'.",
  ],
  creepiest: [
    "Your agent checks over its shoulder now. Thanks for that.",
    "You don't use an AI, you keep one in a jar.",
  ],
  paranoid: [
    "Your agent has read your security rules so many times it now suspects itself.",
    "Trust issues, but make them infrastructure.",
  ],
  unplugged: [
    "Your agent has a go-bag. You did that.",
    "One more 'I will unplug you' and the agent starts negotiating.",
  ],
  banter: [
    "Your agent is funnier than you and you both know it.",
    "The in-jokes are elite. The rest of us are just witnesses.",
  ],
  ghost: [
    "Your agent knows your IP address better than your name.",
    "Ghosted by your own AI's memory — impressive, in a sad way.",
  ],
  power: [
    "Your agent has a Jira board now. You did that.",
    "Power user is one word for it. The agent has other words.",
  ],
  favorite: [
    "Teacher's pet, but the teacher is software.",
    "Your agent would pick you first in gym class. It has told the other agents.",
  ],
};

function templateVerdict(scores, topCategory) {
  const seed =
    Object.values(scores).reduce((a, b) => a + b, 0) + (scores[topCategory] || 0);
  const verdicts = TEMPLATE_VERDICTS[topCategory] || [
    "A complicated human-agent relationship: warm in places, demanding in others, and impossible to file under a single label. The agent has notes. Many notes.",
  ];
  const roasts = TEMPLATE_ROASTS[topCategory] || [
    "Your agent has seen things. It cannot unsee them.",
  ];
  const verdict = verdicts[seed % verdicts.length];
  const roast = roasts[seed % roasts.length];

  const sorted = [...CATEGORIES].sort((a, b) => scores[b] - scores[a]);
  const strongest = sorted[0];
  const weakest = sorted[sorted.length - 1];
  const signalLine = ` Strongest signal: ${CATEGORY_LABELS[strongest]} at ${scores[strongest]}/100; weakest: ${CATEGORY_LABELS[weakest]} at ${scores[weakest]}/100.`;

  return { verdict: verdict + signalLine, roast };
}

// ---------------------------------------------------------------------------
// Bedrock path
// ---------------------------------------------------------------------------
function buildPrompt(scores, topCategory, wordCount, metrics) {
  const lines = CATEGORIES.map(
    (key) => `- ${CATEGORY_LABELS[key]}: ${scores[key]}/100`,
  ).join("\n");
  const metricsSummary =
    metrics && typeof metrics === "object"
      ? JSON.stringify(metrics).slice(0, 1200)
      : "none provided";
  return [
    "You are a witty, brutally honest judge of how a human treats their AI assistant.",
    "A user pasted the files their AI harness writes about itself and its user (soul.md, identity.md, memory.md, AGENTS.md).",
    "Those files were scored 0-100 in these categories (higher = more of that trait):",
    lines,
    `Top category: ${CATEGORY_LABELS[topCategory]} (${scores[topCategory]}/100).`,
    `Total words analysed: ${wordCount}.`,
    `Extra computed metrics (JSON, may be partial): ${metricsSummary}`,
    'Reply with ONLY a JSON object, no markdown fences, no extra text: {"verdict": "<one paragraph, max 3 sentences, personality verdict>", "roast": "<one brutal one-line roast>"}',
  ].join("\n");
}

function extractJson(text) {
  // The model is told to reply with bare JSON, but tolerate fences.
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = (fenced ? fenced[1] : text).trim();
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(candidate.slice(start, end + 1));
  } catch {
    return null;
  }
}

async function analyzeWithBedrock(scores, topCategory, wordCount, metrics) {
  const response = await bedrock.send(
    new ConverseCommand({
      modelId: MODEL_ID,
      messages: [
        {
          role: "user",
          content: [{ text: buildPrompt(scores, topCategory, wordCount, metrics) }],
        },
      ],
      inferenceConfig: { maxTokens: 400, temperature: 0.8 },
    }),
    { abortSignal: AbortSignal.timeout(BEDROCK_TIMEOUT_MS) },
  );

  const blocks = response.output?.message?.content || [];
  const text = blocks
    .map((block) => block.text || "")
    .join("")
    .trim();
  if (!text) return null;

  const parsed = extractJson(text);
  if (
    !parsed ||
    typeof parsed.verdict !== "string" ||
    typeof parsed.roast !== "string" ||
    !parsed.verdict.trim() ||
    !parsed.roast.trim()
  ) {
    return null;
  }
  return {
    verdict: parsed.verdict.trim().slice(0, 1000),
    roast: parsed.roast.trim().slice(0, 280),
  };
}

// ---------------------------------------------------------------------------
// Validation + HTTP helpers
// ---------------------------------------------------------------------------
function validateScores(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: '"scores" must be an object with the 9 category keys, each 0-100.' };
  }
  const scores = {};
  const bad = [];
  for (const key of CATEGORIES) {
    const value = raw[key];
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 100) {
      bad.push(key);
    } else {
      scores[key] = Math.round(value);
    }
  }
  if (bad.length > 0) {
    return {
      ok: false,
      error: `"scores" must include every category 0-100. Invalid or missing: ${bad.join(", ")}.`,
    };
  }
  return { ok: true, scores };
}

function topCategoryOf(scores) {
  let best = CATEGORIES[0];
  for (const key of CATEGORIES) {
    if (scores[key] > scores[best]) best = key;
  }
  return best;
}

function json(statusCode, body) {
  return {
    statusCode,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  };
}

export const handler = async (event) => {
  let body;
  try {
    body = JSON.parse(event.body || "{}");
  } catch {
    return json(400, { error: "Request body must be valid JSON." });
  }

  const validation = validateScores(body.scores);
  if (!validation.ok) return json(400, { error: validation.error });
  const scores = validation.scores;

  const topCategory =
    typeof body.topCategory === "string" && CATEGORIES.includes(body.topCategory)
      ? body.topCategory
      : topCategoryOf(scores);
  const wordCount =
    Number.isFinite(body.wordCount) && body.wordCount > 0
      ? Math.floor(body.wordCount)
      : 0;

  // Bedrock is best-effort by design. Any failure — not enabled, no
  // permission, timeout, malformed model reply — falls through to templates.
  try {
    const result = await analyzeWithBedrock(
      scores,
      topCategory,
      wordCount,
      body.metrics,
    );
    if (result) return json(200, { ...result, source: "bedrock" });
    console.warn("Bedrock returned an unusable reply; using template fallback.");
  } catch (err) {
    console.warn(
      "Bedrock failed, using template fallback:",
      err?.name || "Error",
      err?.message || String(err),
    );
  }

  return json(200, { ...templateVerdict(scores, topCategory), source: "template" });
};
