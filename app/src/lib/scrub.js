/**
 * Client-side PII scrubber.
 *
 * Runs ENTIRELY in the browser before any text is analyzed or sent anywhere.
 * Returns the scrubbed text plus a count of what was redacted, so the UI can
 * show the user exactly what was removed.
 *
 * Nothing here is exhaustive — it catches the common shapes of personal data
 * (emails, phones, addresses, secrets, long digit runs). Treat the output as
 * "safer to share", not "provably anonymous".
 */

const PATTERNS = [
  {
    type: "email",
    label: "Email addresses",
    re: /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g,
  },
  {
    type: "phone",
    label: "Phone numbers",
    re: /(?:\+?1[-.\s]?)?(?:\(?\d{3}\)?[-.\s]?)\d{3}[-.\s]?\d{4}\b/g,
  },
  {
    type: "address",
    label: "Street addresses",
    re: /\b\d{1,5}\s+(?:[A-Za-z0-9.'-]+\s+){0,3}(?:Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Lane|Ln|Drive|Dr|Court|Ct|Way|Place|Pl)\b[^\n,]*/gi,
  },
  {
    type: "ssn",
    label: "SSN-like numbers",
    re: /\b\d{3}-\d{2}-\d{4}\b/g,
  },
  {
    type: "card",
    label: "Card-like number runs",
    re: /\b\d{4}[- ]?\d{4}[- ]?\d{4}[- ]?\d{4}\b/g,
  },
  {
    type: "secret",
    label: "API keys / tokens",
    re: /\b(?:sk-[A-Za-z0-9]{8,}|AKIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{20,}|xox[baprs]-[A-Za-z0-9-]{10,}|-----BEGIN [A-Z ]*PRIVATE KEY-----)\b/g,
  },
  {
    type: "token",
    label: "Secrets in URLs",
    re: /[?&](?:token|key|auth|secret|password)=[^&\s]+/gi,
  },
  {
    type: "coordinates",
    label: "GPS coordinates",
    re: /\b-?\d{1,3}\.\d{4,},\s*-?\d{1,3}\.\d{4,}\b/g,
  },
];

/**
 * Scrub one text blob.
 * @returns {{ text: string, redactions: Array<{type: string, label: string, count: number}>, total: number }}
 */
export function scrubText(input) {
  let text = input;
  const redactions = [];

  for (const { type, label, re } of PATTERNS) {
    const matches = text.match(re);
    if (matches && matches.length > 0) {
      redactions.push({ type, label, count: matches.length });
      text = text.replace(re, `[REDACTED:${type.toUpperCase()}]`);
    }
  }

  return { text, redactions, total: redactions.reduce((n, r) => n + r.count, 0) };
}

/**
 * Scrub a set of files. Returns scrubbed files + combined redaction summary.
 */
export function scrubFiles(files) {
  const scrubbed = files.map((f) => {
    const r = scrubText(f.text);
    return { ...f, text: r.text, redactions: r.redactions };
  });
  const byType = new Map();
  for (const f of scrubbed) {
    for (const r of f.redactions) {
      byType.set(r.type, (byType.get(r.type) || 0) + r.count);
    }
  }
  const summary = [...byType.entries()].map(([type, count]) => {
    const label = PATTERNS.find((p) => p.type === type)?.label ?? type;
    return { type, label, count };
  });
  return {
    files: scrubbed,
    summary,
    total: summary.reduce((n, s) => n + s.count, 0),
  };
}
