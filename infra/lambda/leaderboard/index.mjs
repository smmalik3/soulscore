// SoulScore — POST /leaderboard (Cognito JWT required) and
// GET /leaderboard?category=<key> (public).
//
// Storage: DynamoDB table soulscore-leaderboard.
//   PK  category   (S) — one of the 9 leaderboard categories
//   SK  handle     (S) — display handle, unique per category
//   score (N), scores (M of N), userSub (S), verified (BOOL), submittedAt (S)
// GSI userSub-index (PK userSub) finds a user's existing entries so a
// resubmit can delete them first: ONE entry per user per category set,
// keyed by Cognito sub, overwrite on resubmit.
//
// Runtime: Node.js 20. The Lambda Node.js 18+ runtimes bundle AWS SDK for
// JavaScript v3, so @aws-sdk/client-dynamodb is imported without bundling
// node_modules into the deployment zip. Only the low-level client is used
// (no lib-dynamodb dependency) with small explicit marshallers below.

import {
  BatchWriteItemCommand,
  DynamoDBClient,
  GetItemCommand,
  PutItemCommand,
  QueryCommand,
} from "@aws-sdk/client-dynamodb";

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

const TABLE_NAME = process.env.TABLE_NAME || "soulscore-leaderboard";
const USER_SUB_GSI = process.env.USER_SUB_GSI || "userSub-index";
const MAX_ENTRIES_SCANNED = 5000; // safety cap for the in-Lambda sort on GET

const ddb = new DynamoDBClient({});

// ---------------------------------------------------------------------------
// Minimal AttributeValue marshalling (known shapes only)
// ---------------------------------------------------------------------------
const s = (v) => ({ S: v });
const n = (v) => ({ N: String(v) });
const b = (v) => ({ BOOL: !!v });
const scoresMap = (scores) => ({
  M: Object.fromEntries(CATEGORIES.map((key) => [key, n(scores[key])])),
});

// ---------------------------------------------------------------------------
// Validation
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

function validateHandle(raw) {
  if (typeof raw !== "string") {
    return { ok: false, error: '"handle" must be a string of 3-24 characters.' };
  }
  const handle = raw.trim();
  if (handle.length < 3 || handle.length > 24) {
    return { ok: false, error: '"handle" must be 3-24 characters.' };
  }
  if (!/^[A-Za-z0-9 _\-'.]+$/.test(handle)) {
    return {
      ok: false,
      error: '"handle" may only contain letters, numbers, spaces, and _ - \' .',
    };
  }
  return { ok: true, handle };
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

// ---------------------------------------------------------------------------
// POST /leaderboard
// ---------------------------------------------------------------------------
async function submitEntry(event) {
  // The HTTP API JWT authorizer injects the verified claims here.
  const claims = event.requestContext?.authorizer?.jwt?.claims;
  const userSub = claims?.sub;
  if (!userSub || typeof userSub !== "string") {
    return json(401, { error: "Missing or invalid Cognito identity." });
  }

  let body;
  try {
    body = JSON.parse(event.body || "{}");
  } catch {
    return json(400, { error: "Request body must be valid JSON." });
  }

  const handleCheck = validateHandle(body.handle);
  if (!handleCheck.ok) return json(400, { error: handleCheck.error });
  const handle = handleCheck.handle;

  const scoreCheck = validateScores(body.scores);
  if (!scoreCheck.ok) return json(400, { error: scoreCheck.error });
  const scores = scoreCheck.scores;

  const verified = body.verified === true;
  const topCategory = topCategoryOf(scores);
  const submittedAt = new Date().toISOString();

  // 1. Handle uniqueness: a handle is unique per category. If any category
  //    already has this handle under a DIFFERENT user, refuse (409) rather
  //    than silently overwriting someone else's entry.
  const existing = await Promise.all(
    CATEGORIES.map((category) =>
      ddb.send(
        new GetItemCommand({
          TableName: TABLE_NAME,
          Key: { category: s(category), handle: s(handle) },
          ProjectionExpression: "userSub",
        }),
      ),
    ),
  );
  const takenByOther = existing.some(
    (res) => res.Item && res.Item.userSub?.S && res.Item.userSub.S !== userSub,
  );
  if (takenByOther) {
    return json(409, {
      error: `Handle "${handle}" is already taken on the leaderboard. Pick another.`,
    });
  }

  // 2. Delete the user's previous entries (all 9 categories) so a resubmit
  //    overwrites instead of duplicating. Found via the userSub GSI, so this
  //    works even if the user changed their handle.
  const prior = await ddb.send(
    new QueryCommand({
      TableName: TABLE_NAME,
      IndexName: USER_SUB_GSI,
      KeyConditionExpression: "userSub = :sub",
      ExpressionAttributeValues: { ":sub": s(userSub) },
      ProjectionExpression: "category, handle",
    }),
  );
  const priorItems = prior.Items || [];
  if (priorItems.length > 0) {
    await ddb.send(
      new BatchWriteItemCommand({
        RequestItems: {
          [TABLE_NAME]: priorItems.map((item) => ({
            DeleteRequest: {
              Key: { category: item.category, handle: item.handle },
            },
          })),
        },
      }),
    );
  }

  // 3. Write one entry per category (same handle, that category's score).
  await Promise.all(
    CATEGORIES.map((category) =>
      ddb.send(
        new PutItemCommand({
          TableName: TABLE_NAME,
          Item: {
            category: s(category),
            handle: s(handle),
            score: n(scores[category]),
            scores: scoresMap(scores),
            userSub: s(userSub),
            verified: b(verified),
            submittedAt: s(submittedAt),
          },
        }),
      ),
    ),
  );

  // 4. Rank within the submitter's best category: 1 + number of entries
  //    scoring strictly higher. Ties share a rank.
  let higher = 0;
  let lastKey;
  let scanned = 0;
  do {
    const page = await ddb.send(
      new QueryCommand({
        TableName: TABLE_NAME,
        KeyConditionExpression: "category = :cat",
        ExpressionAttributeValues: { ":cat": s(topCategory) },
        ProjectionExpression: "score",
        ExclusiveStartKey: lastKey,
      }),
    );
    for (const item of page.Items || []) {
      if (Number(item.score?.N || 0) > scores[topCategory]) higher += 1;
    }
    scanned += page.Count || 0;
    lastKey = page.LastEvaluatedKey;
  } while (lastKey && scanned < MAX_ENTRIES_SCANNED);

  return json(200, {
    entryId: `${topCategory}#${handle}`,
    rank: higher + 1,
  });
}

// ---------------------------------------------------------------------------
// GET /leaderboard?category=<key>
// ---------------------------------------------------------------------------
async function getLeaderboard(event) {
  const category = event.queryStringParameters?.category;
  if (!category || !CATEGORIES.includes(category)) {
    return json(400, {
      error: `"category" query param is required and must be one of: ${CATEGORIES.join(", ")}.`,
    });
  }

  // MVP: query the whole partition and sort in Lambda. Fine for a top-50
  // board until a category grows past a few thousand entries, at which
  // point add a score-ordered GSI instead.
  const entries = [];
  let lastKey;
  do {
    const page = await ddb.send(
      new QueryCommand({
        TableName: TABLE_NAME,
        KeyConditionExpression: "category = :cat",
        ExpressionAttributeValues: { ":cat": s(category) },
        ProjectionExpression: "handle, score, verified, submittedAt",
        ExclusiveStartKey: lastKey,
      }),
    );
    for (const item of page.Items || []) {
      entries.push({
        handle: item.handle?.S || "",
        score: Number(item.score?.N || 0),
        verified: item.verified?.BOOL === true,
        submittedAt: item.submittedAt?.S || "",
      });
    }
    lastKey = page.LastEvaluatedKey;
  } while (lastKey && entries.length < MAX_ENTRIES_SCANNED);

  entries.sort((a, b) => b.score - a.score || a.handle.localeCompare(b.handle));

  return json(200, { category, entries: entries.slice(0, 50) });
}

// ---------------------------------------------------------------------------
export const handler = async (event) => {
  const method = event.requestContext?.http?.method || event.httpMethod;
  const path = event.requestContext?.http?.path || event.path || "";

  try {
    if (method === "POST" && path === "/leaderboard") return await submitEntry(event);
    if (method === "GET" && path === "/leaderboard") return await getLeaderboard(event);
    return json(404, { error: `No route for ${method} ${path}.` });
  } catch (err) {
    console.error("Leaderboard handler failed:", err?.name, err?.message);
    return json(500, { error: "Internal error. Please try again." });
  }
};
