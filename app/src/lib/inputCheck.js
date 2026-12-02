/**
 * Input-shape notes for the UI/validation layer only. Never changes scores.
 *
 * The engine's word lists are English prose. When the input is a thin paste,
 * mostly code, or mostly non-Latin script, the scores under-read — so the UI
 * says so plainly instead of letting a weak verdict pass as a strong one.
 * Returns { notes: string[], wordCount: number }.
 */

const CODE_KEYWORDS =
  /^\s*(import|export|from|const|let|var|function|class|def|return|if|else|for|while|switch|case|try|catch|public|private|protected|static|void|int|string|bool|#include|require|module\.exports)\b/;

function isCodeLike(line) {
  const t = line.trim();
  if (/^```/.test(t)) return true;
  if (CODE_KEYWORDS.test(t)) return true;
  if (/[{}]/.test(t) && /[{}]\s*;?\s*$/.test(t)) return true;
  if (/;\s*$/.test(t) && /[=(){}[\]]/.test(t)) return true;
  if (/=>/.test(t) || /<\/[a-z]/i.test(t)) return true;
  if (/^\s{2,}\S/.test(line) && /[:=;{}()[\]]/.test(t)) return true;
  return false;
}

export function checkInput(files) {
  const text = files.map((f) => f.text).join("\n");
  const words = text.split(/\s+/).filter(Boolean);
  const notes = [];

  const letters = text.match(/\p{L}/gu) || [];
  const nonLatin = letters.filter((ch) => !/[A-Za-z]/.test(ch));
  const mostlyNonLatin = letters.length >= 20 && nonLatin.length / letters.length > 0.5;

  // Word counts are meaningless for scripts without spaces (CJK) — the
  // non-Latin note below already covers those; don't stack a bogus "1 word".
  if (words.length > 0 && words.length < 100 && !mostlyNonLatin) {
    notes.push(
      `Only ${words.length} word${words.length === 1 ? "" : "s"} on the record — a fair trial wants at least 100. Paste the whole file if you can; thin files make thin verdicts.`
    );
  }

  if (mostlyNonLatin) {
    notes.push(
      "This reads mostly in a non-Latin script — the court's word lists are English, so the scores may under-read. The verdict still stands; take it with a grain of salt."
    );
  }

  const lines = text.split("\n").filter((l) => l.trim().length > 0);
  const codeLines = lines.filter(isCodeLike).length;
  if (lines.length >= 5 && codeLines / lines.length > 0.4) {
    notes.push(
      "This reads mostly like code, not instructions to an agent — the scores lean on prose, so the verdict may under-read. Submit your soul files, not your source."
    );
  }

  return { notes, wordCount: words.length };
}
