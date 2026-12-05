// A boss's plan and its hires, read from their hc labels: what the office's
// whiteboard (office-agents) and the Workflows panel (office-workflows) both
// draw. Pure (no Herdr), so node tests load it.
//
// A mod can't import outside its folder, so this file is the source and
// office-workflows/plan.js is a verbatim copy (test/workflows.test.mjs fails when
// they drift): edit here, then copy. lib.js re-exports all of it.

// A terminal's screen as `hc read` prints it, made safe to draw: escape
// sequences, control and bidi characters out, tabs as spaces, trailing blanks
// and empty lines at the end dropped; the last `n` lines, each at most `width`.
export function screenLines(text, n = 14, width = 240) {
  if (typeof text !== "string" || n <= 0) return [];
  const lines = text
    .replace(/\u001b\[[0-9;?]*[ -\/]*[@-~]/g, "")
    .replace(/\u001b\][^\u0007\u001b]*(\u0007|\u001b\\)/g, "")
    .replace(/\r\n?/g, "\n")
    .replace(/\t/g, "    ")
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g, "")
    .split("\n")
    .map((line) => line.replace(/\s+$/, "").slice(0, width));
  while (lines.length && lines[lines.length - 1] === "") lines.pop();
  return lines.slice(-n);
}

// The first non-empty line of a command's output, cleaned, for a short note.
export function firstLine(text) {
  return screenLines(typeof text === "string" ? text.split("\n").find((l) => l.trim()) ?? "" : "", 1, 120)[0]?.trim() ?? "";
}

// A terminal's label (`hc label`), as one clean line; "" when it has none.
// Labels come as { key: value }, as ["key=value"] or as [{ key, value }].
// At most `max` characters.
export function labelOf(term, key, max = 140) {
  const labels = term?.labels;
  let value = null;
  if (Array.isArray(labels)) {
    for (const l of labels) {
      if (typeof l === "string" && l.startsWith(`${key}=`)) value = l.slice(key.length + 1);
      else if (l && typeof l === "object" && l.key === key) value = l.value;
    }
  } else if (labels && typeof labels === "object" && Object.prototype.hasOwnProperty.call(labels, key)) {
    value = labels[key];
  }
  return typeof value === "string" ? firstLine(value).slice(0, max) : "";
}

// Who the boss hired and still has: the live terminals whose parent is the boss
// (a remote boss's children name their parent without the machine).
export function staffOf(terminals, boss) {
  if (typeof boss !== "string" || !boss) return [];
  const cut = boss.lastIndexOf("/");
  const machine = cut > 0 ? boss.slice(0, cut) : null;
  const local = cut > 0 ? boss.slice(cut + 1) : boss;
  return (terminals ?? [])
    .filter((t) => t && typeof t.address === "string" && t.address !== boss && t.state !== "finished"
      && (t.parent === boss || (machine !== null && t.parent === local && t.address.startsWith(`${machine}/`))))
    .map((t) => t.address);
}

// ---- the whiteboard: the boss's plan, one note per piece ----

// The boss's plan, its office.plan label: pieces split by ";", one maybe ending
// in ":ok" (reviewed, passed), ":merged", ":skipped" (an optional step that
// does not apply) or ":stuck" (sent back until it stopped teaching anything,
// now with the person). Unique, at most 8.
export function parsePlan(text) {
  if (typeof text !== "string") return [];
  const seen = new Set();
  const out = [];
  for (const raw of text.split(";")) {
    const m = raw.trim().match(/^(.*?)(?::\s*(ok|merged|skipped|stuck))?$/i);
    const piece = m[1].trim().slice(0, 40);
    if (!piece || seen.has(piece.toLowerCase())) continue;
    seen.add(piece.toLowerCase());
    out.push({ piece, mark: m[2] ? m[2].toLowerCase() : null });
    if (out.length === 8) break;
  }
  return out;
}

// How a piece is matched to a hire's office.piece: case and spacing aside.
export const pieceKey = (s) => String(s ?? "").trim().toLowerCase().replace(/\s+/g, "-");

// The whiteboard's notes: each piece of the plan with the hire on it (its
// office.piece label, else a name ending in it: developer-login for "login"),
// then the hires on no piece. A hire at work or waiting says so; otherwise the
// boss's mark (ok, merged, skipped; stuck reads as waiting for you), else done
// (to review), hired (no status), or todo.
// hires: [{ address, name, piece, task, status, cwd }].
// -> [{ piece, state, hire }] (hire: one of `hires`, or null).
const NOTE_STATE = { working: "working", blocked: "blocked", done: "done", idle: "done" };
export function planNotes(planText, hires) {
  const crew = (Array.isArray(hires) ? hires : []).filter((h) => h && typeof h.address === "string");
  const used = new Set();
  const free = (h) => !used.has(h.address);
  const note = (piece, mark, hire) => {
    if (hire) used.add(hire.address);
    const live = hire ? NOTE_STATE[hire.status] ?? "hired" : null;
    const said = mark === "stuck" ? "blocked" : mark;
    const state = live === "working" || live === "blocked" ? live : said ?? live ?? "todo";
    return { piece, state, hire: hire ?? null };
  };
  const notes = parsePlan(planText).map(({ piece, mark }) => {
    const k = pieceKey(piece);
    const hire = crew.find((h) => free(h) && pieceKey(h.piece) === k)
      ?? crew.find((h) => free(h) && !h.piece && typeof h.name === "string" && h.name.toLowerCase().replace(/^[a-z]+-/, "") === k);
    return note(piece, mark, hire);
  });
  for (const h of crew.filter(free)) notes.push(note(h.piece || h.task || h.name || h.address, null, h));
  return notes;
}
