// Office Review: the local, committed-range review report for Files.
// Pure logic only (no Herdr or GPUI imports) so Node tests can drive it against
// throwaway repositories. See docs/office-review.md, Delivery milestone 1.
//
// A review is one local repository and a confirmed committed range. Files owns
// the report, the human checklist and the revision-bound check records; no
// background agent starts and nothing is sent to a model or another service.
import * as G from "./git.js";

export const READ = G.READ;
export const STATUS = G.STATUS;

export const SCOPES = ["task", "branch", "range"];
export const IMPACTS = ["blocker", "major", "minor", "suggestion"];
export const CRITERION_STATUSES = ["unknown", "met", "unmet"];
export const FINDING_STATUSES = ["open", "resolved", "dismissed"];
export const VERDICTS = { OUTDATED: "Outdated", CHANGES: "Changes requested", INCOMPLETE: "Incomplete", READY: "Ready for approval" };

export const MAX_PATCH_LINES = 4000;
export const MAX_REVIEW_FILES = 500;
export const MAX_LOG_CHARS = 64000;

const clone = (v) => (v == null ? v : JSON.parse(JSON.stringify(v)));
const text = (v) => String(v ?? "").trim();
const idNum = (id) => { const m = /(\d+)$/.exec(String(id ?? "")); return m ? Number(m[1]) : 0; };

// FNV-1a: stable across runtimes and enough to notice a moved or edited excerpt.
export function fingerprint(value) {
  const s = String(value ?? "");
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16).padStart(8, "0");
}

export const shortOid = (oid) => text(oid).slice(0, 7) || "?";

export function linesOf(value) {
  let s = String(value ?? "");
  if (s.endsWith("\n")) s = s.slice(0, -1);
  return s === "" ? [] : s.split("\n");
}

export const excerptFingerprint = (value) => fingerprint(String(value ?? "").replace(/\r\n/g, "\n"));

// --- scope and Git argv ------------------------------------------------------

export const resolveRefArgs = (ref) => ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`];
export const mergeBaseArgs = (a, b) => ["merge-base", a, b];
export const isAncestorArgs = (a, b) => ["merge-base", "--is-ancestor", a, b];
export const nameStatusArgs = (base, tip) => ["diff", "--name-status", "-z", "--find-renames", base, tip];
export const numstatArgs = (base, tip) => ["diff", "--numstat", "-z", "--find-renames", base, tip];
export const rawArgs = (base, tip) => ["diff", "--raw", "-z", "--find-renames", "--no-abbrev", base, tip];
export const commitCountArgs = (base, tip) => ["rev-list", "--count", `${base}..${tip}`];
export const showFileArgs = (oid, path) => ["show", `${oid}:${path}`];
export const branchListArgs = () => ["for-each-ref", "--format=%(refname:short)", "refs/heads"];
export const currentBranchArgs = () => ["rev-parse", "--abbrev-ref", "HEAD"];

export function patchArgs(base, tip, path, oldPath = null) {
  const paths = oldPath && oldPath !== path ? [oldPath, path] : [path];
  return ["--literal-pathspecs", "diff", "--no-ext-diff", "--no-textconv", "--no-color", "--unified=3", "--find-renames", base, tip, "--", ...paths];
}

// `git diff --name-status -z --find-renames`: -> [{ code, status, path, oldPath }].
// With -z, renames are `R100\0old\0new\0`; ordinary entries are `M\0path\0`.
export function parseNameStatusZ(output) {
  const tokens = String(output ?? "").split("\0"), out = [];
  let i = 0;
  while (i < tokens.length) {
    const code = tokens[i++];
    if (!code) continue;
    const status = code[0];
    let oldPath = null, path = null;
    if (status === "R" || status === "C") { oldPath = tokens[i++] ?? null; path = tokens[i++] ?? null; }
    else path = tokens[i++] ?? null;
    if (!path) continue;
    out.push({ code, status, path, oldPath: oldPath && oldPath !== path ? oldPath : null });
  }
  return out;
}

// `git diff --numstat -z --find-renames`: renames carry an empty path then old and new.
// -> Map path -> { add, del, binary }.
export function parseNumstatZ(output) {
  const tokens = String(output ?? "").split("\0");
  const out = new Map();
  for (let i = 0; i < tokens.length; i++) {
    const entry = tokens[i];
    if (!entry) continue;
    const parts = entry.split("\t");
    if (parts.length < 3) continue;
    const [a, d, ...rest] = parts;
    let path = rest.join("\t");
    if (!path) {
      i++; // old path
      path = tokens[++i] ?? ""; // new path
      if (!path) continue;
    }
    const stat = { add: Number(a) || 0, del: Number(d) || 0, binary: a === "-" || d === "-" };
    const old = out.get(path);
    if (old) out.set(path, { add: old.add + stat.add, del: old.del + stat.del, binary: old.binary || stat.binary });
    else out.set(path, stat);
  }
  return out;
}

// `git diff --raw -z --find-renames --no-abbrev`: -> Map new path -> modes and hashes.
export function parseRawZ(output) {
  const tokens = String(output ?? "").split("\0");
  const out = new Map();
  for (let i = 0; i < tokens.length; i++) {
    const entry = tokens[i];
    if (!entry) continue;
    if (!entry.startsWith(":")) continue;
    const fields = entry.slice(1).split(" ");
    if (fields.length < 5) continue;
    const [oldMode, newMode, oldSha, newSha, code] = fields;
    const status = code[0];
    let oldPath = null, path = null;
    if (status === "R" || status === "C") { oldPath = tokens[++i] ?? null; path = tokens[++i] ?? null; }
    else path = tokens[++i] ?? null;
    if (!path) continue;
    out.set(path, { status, code, oldMode, newMode, oldSha, newSha, oldPath: oldPath && oldPath !== path ? oldPath : null });
  }
  return out;
}

// Combine the three immutable-endpoint reads into changed paths, each counted once.
export function buildChangedFiles({ nameStatus, numstat, raw } = {}) {
  const statuses = parseNameStatusZ(nameStatus ?? "");
  const stats = parseNumstatZ(numstat ?? "");
  const raws = parseRawZ(raw ?? "");
  const byPath = new Map();
  for (const s of statuses) {
    if (!s.path || byPath.has(s.path)) continue;
    const r = raws.get(s.path) ?? {};
    const st = stats.get(s.path) ?? { add: 0, del: 0, binary: false };
    const oldMode = r.oldMode ?? null, newMode = r.newMode ?? null;
    const isModeChange = Boolean(oldMode && newMode && oldMode !== newMode);
    const submodule = oldMode === "160000" || newMode === "160000";
    const binary = Boolean(st.binary);
    const mark = s.status === "A" ? "A" : s.status === "D" ? "D" : s.status === "R" || s.status === "C" ? "R" : "M";
    byPath.set(s.path, {
      path: s.path,
      oldPath: s.oldPath ?? r.oldPath ?? null,
      status: s.status === "R" || s.status === "C" ? "R" : s.status,
      mark,
      add: st.add, del: st.del,
      binary, submodule, modeChange: isModeChange,
      oldMode, newMode,
      unreadable: null,
      coverage: binary ? "binary" : submodule ? "submodule" : "ok",
      group: groupForPath(s.path),
    });
  }
  return [...byPath.values()].sort((a, b) => a.path.localeCompare(b.path));
}

export function groupForPath(path) {
  const p = String(path ?? "");
  const cut = p.indexOf("/");
  if (cut <= 0) return "Root files";
  const first = p.slice(0, cut);
  if (/^(test|tests|spec|__tests__)$/i.test(first)) return "Tests";
  if (/^(docs?|doc)$/i.test(first)) return "Docs";
  return first;
}

export function groupChangedFiles(files) {
  const map = new Map();
  for (const f of files ?? []) {
    const key = f.group || groupForPath(f.path);
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(f);
  }
  return [...map.entries()].map(([name, items]) => ({ name, files: items.sort((a, b) => a.path.localeCompare(b.path)) }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

// Coverage gaps: every unreadable, binary, submodule, huge or omitted path is named.
export function coverageGaps(files, { maxLines = MAX_PATCH_LINES, maxFiles = MAX_REVIEW_FILES } = {}) {
  const gaps = [];
  (files ?? []).forEach((f, i) => {
    if (f.unreadable) {
      f.coverage = "unreadable";
      gaps.push({ kind: "unreadable", path: f.path, message: `Patch for ${f.path} could not be read (${f.unreadable}).`, followUp: `Read ${f.path} at ${shortOid(f.rev)} again or inspect it manually.` });
    } else if (f.binary) {
      f.coverage = "binary";
      gaps.push({ kind: "binary", path: f.path, message: `${f.path} is binary and cannot be inspected as a diff.`, followUp: `Open ${f.path} at the reviewed revision and check its contents manually.` });
    } else if (f.submodule) {
      f.coverage = "submodule";
      gaps.push({ kind: "submodule", path: f.path, message: `${f.path} is a submodule change and cannot be inspected in this diff.`, followUp: `Review the submodule commit range separately.` });
    } else if ((f.add || 0) + (f.del || 0) > maxLines) {
      f.coverage = "large";
      gaps.push({ kind: "large", path: f.path, message: `${f.path} changes ${f.add + f.del} lines, more than the ${maxLines}-line review limit.`, followUp: `Review ${f.path} in smaller ranges or inspect it directly at the reviewed revision.` });
    } else if (i >= maxFiles) {
      f.coverage = "omitted";
      gaps.push({ kind: "omitted", path: f.path, message: `${f.path} is past the ${maxFiles}-file coverage limit.`, followUp: `Review the remaining changed paths in a smaller range.` });
    }
  });
  return gaps;
}

export function parseStatusZ(textValue) {
  return G.parseStatus(String(textValue ?? ""));
}

export function exclusionList(entries) {
  return (entries ?? []).map((e) => ({
    path: e.path,
    mark: e.conflict ? "U" : e.untracked ? "A" : e.status,
    kind: e.conflict ? "conflict" : e.untracked ? "untracked" : e.staged === "all" ? "staged" : e.staged === "some" ? "staged and unstaged" : "unstaged",
  }));
}

export function statusFingerprint(statusOutput) {
  return fingerprint(String(statusOutput ?? ""));
}

// --- task, criteria and required checks --------------------------------------

export function createTask() {
  return {
    id: `request-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    source: "manual",
    goal: "",
    criteria: [],
    checks: [],
  };
}

export function parseCriteriaLines(value) {
  return String(value ?? "").split("\n").map((line) => line.trim()).filter(Boolean)
    .map((line, i) => ({ id: `C${i + 1}`, text: line }));
}

// One required check per line: "Name | command". Prefix "optional:" for an optional check.
export function parseCheckLines(value) {
  const checks = [], errors = [];
  const lines = String(value ?? "").split("\n");
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i].trim();
    if (!line) continue;
    let required = true;
    if (/^optional\s*:\s*/i.test(line)) { required = false; line = line.replace(/^optional\s*:\s*/i, ""); }
    const at = line.indexOf("|");
    if (at < 0) { errors.push({ line: i + 1, message: `Line ${i + 1}: write "Name | command"` }); continue; }
    const name = line.slice(0, at).trim(), command = line.slice(at + 1).trim();
    if (!name) { errors.push({ line: i + 1, message: `Line ${i + 1}: name the check` }); continue; }
    if (!command) { errors.push({ line: i + 1, message: `Line ${i + 1}: give ${name} a command` }); continue; }
    checks.push({ id: `K${checks.length + 1}`, name, command, required });
  }
  return { checks, errors };
}

export function taskFingerprint(task) {
  const canonical = {
    goal: text(task?.goal),
    criteria: (task?.criteria ?? []).map((c) => ({ id: c.id, text: text(c.text) })),
    checks: (task?.checks ?? []).map((k) => ({ id: k.id, name: text(k.name), command: String(k.command ?? "").trim(), required: k.required !== false })),
  };
  return fingerprint(JSON.stringify(canonical));
}

export function cloneTask(task) {
  return {
    id: task?.id ?? createTask().id,
    source: task?.source ?? "manual",
    goal: String(task?.goal ?? ""),
    criteria: clone(task?.criteria ?? []),
    checks: clone(task?.checks ?? []),
  };
}

// --- immutable Files check execution records ---------------------------------

export function recordBinding(record, run) {
  if (!record || record.source !== "files-execution") return { valid: false, status: "unknown", reason: "Not a Files execution record" };
  const scope = run?.scope ?? {};
  if (record.checkId !== undefined && run?.task?.checks && !run.task.checks.some((c) => c.id === record.checkId))
    return { valid: false, status: "unknown", reason: "Record is for a check not in this review" };
  if (record.machine !== scope.machine) return { valid: false, status: "outdated", reason: "Ran on a different machine" };
  if (record.worktree !== scope.worktree) return { valid: false, status: "outdated", reason: "Ran in a different worktree" };
  if (record.revision !== scope.tipOid) return { valid: false, status: "outdated", reason: `Ran on ${shortOid(record.revision)} instead of ${shortOid(scope.tipOid)}` };
  if (record.cleanBefore !== true) return { valid: false, status: "unknown", reason: "Ran with unrecorded local edits in the worktree" };
  if (record.headBefore !== scope.tipOid || record.headAfter !== scope.tipOid) return { valid: false, status: "outdated", reason: "HEAD changed during the check" };
  if (record.cleanAfter === false) return { valid: false, status: "unknown", reason: "The worktree changed while the check ran" };
  return { valid: true, status: "current", reason: "" };
}

export function recordTrust(record, run) {
  const binding = recordBinding(record, run);
  if (!binding.valid) return { ...binding, trust: binding.status };
  if (record.result === "passed") return { ...binding, trust: "passed" };
  return { valid: true, trust: record.result || "failed", reason: "" };
}

export function nextRecordId(records) {
  let n = 1;
  for (const r of records ?? []) n = Math.max(n, idNum(r.id) + 1);
  return `E${n}`;
}

export function evaluateChecks(run, records = []) {
  const checks = run?.task?.checks ?? [];
  const all = records ?? [];
  return checks.map((check) => {
    const samples = all.filter((r) => r.checkId === check.id).slice().sort((a, b) => (a.startedAt ?? 0) - (b.startedAt ?? 0) || idNum(a.id) - idNum(b.id));
    const withBinding = samples.map((record) => ({ record, binding: recordBinding(record, run) }));
    const current = withBinding.filter((x) => x.binding.valid);
    const latestCurrent = current.at(-1) ?? null;
    const latest = withBinding.at(-1) ?? null;
    let status, record = null, reason = "";
    if (latestCurrent) {
      record = latestCurrent.record;
      const result = record.result;
      status = result === "passed" ? "passed" : result === "failed" ? "failed" : result === "skipped" ? "skipped" : "unavailable";
      if (status !== "passed" && status !== "failed") reason = record.reason || (record.exitCode == null ? "The command did not finish" : "");
    } else if (latest) {
      record = latest.record;
      reason = latest.binding.reason;
      status = latest.binding.status === "outdated" ? "outdated" : "unknown";
    } else if (!text(check.command)) {
      status = "unavailable"; reason = "No command was given for this required check";
    } else {
      status = "not-run"; reason = "Not run yet";
    }
    const label = !check.required ? "Optional" : "Required";
    const messages = {
      passed: `Passed · ${shortOid(run.scope.tipOid)}`,
      failed: `Failed · ${shortOid(run.scope.tipOid)}`,
      skipped: "Skipped",
      unavailable: reason ? `Unavailable · ${reason}` : "Unavailable",
      outdated: `Outdated · ${reason}`,
      unknown: `Unknown · ${reason}`,
      "not-run": "Not run",
    };
    return {
      ...check,
      label,
      status,
      record,
      reason,
      message: messages[status] ?? status,
      history: withBinding.map((x) => ({ record: x.record, binding: x.binding })),
      satisfied: status === "passed",
    };
  });
}

// --- evidence, locations and findings ----------------------------------------

export function parseEvidenceTokens(input) {
  if (Array.isArray(input)) return input.map((x) => text(x)).filter(Boolean);
  return String(input ?? "").split(/[\n,]+/).map((s) => s.trim()).filter(Boolean);
}

export function parseLineRange(value) {
  const s = text(value);
  if (!s) return { range: null, error: null };
  const m = /^(\d+)(?:\s*[-–]\s*(\d+))?$/.exec(s);
  if (!m) return { range: null, error: "Line range must be a line number or start-end." };
  const start = Number(m[1]), end = Number(m[2] ?? m[1]);
  if (!(start > 0) || end < start) return { range: null, error: "Line range must be positive and ordered." };
  return { range: { start, end }, error: null };
}

export function findEntry(files, path) {
  const p = text(path);
  return (files ?? []).find((f) => f.path === p || f.oldPath === p) ?? null;
}

export function revisionPathFor(entry, side) {
  return side === "old" ? (entry.oldPath ?? entry.path) : entry.path;
}

// Build and validate a file or line location against immutable revision text.
export function makeLocation(draft, files, textAtRevision, { worktree = "", revision = "" } = {}) {
  const pathInput = text(draft?.path);
  const side = draft?.side === "old" ? "old" : "new";
  if (!pathInput) return { location: null, error: "Location needs a changed path." };
  const entry = findEntry(files, pathInput);
  if (!entry) return { location: null, error: `Path is not in the reviewed change: ${pathInput}` };
  if (side === "old" && entry.status === "A") return { location: null, error: `${entry.path} is new; the old side has no file.` };
  if (side === "new" && entry.status === "D") return { location: null, error: `${entry.path} was deleted; use the old side.` };
  const range = draft?.start != null || draft?.end != null
    ? { start: draft?.start, end: draft?.end ?? draft?.start }
    : parseLineRange(draft?.lines ?? draft?.lineRange ?? "").range;
  if (draft?.start != null || draft?.end != null) {
    if (!(Number(draft.start) > 0) || Number(draft.end ?? draft.start) < Number(draft.start))
      return { location: null, error: "Line range must be positive and ordered." };
  } else if (text(draft?.lines ?? draft?.lineRange ?? "")) {
    const parsed = parseLineRange(draft?.lines ?? draft?.lineRange ?? "");
    if (parsed.error) return { location: null, error: parsed.error };
  }
  const revisionPath = revisionPathFor(entry, side);
  const base = {
    path: entry.path,
    oldPath: entry.oldPath ?? null,
    side,
    revision: revision || null,
    revisionPath,
    worktree,
    needsRecheck: false,
    anchorReason: null,
  };
  if (!range) {
    if (entry.binary || entry.submodule) {
      return { location: { ...base, start: null, end: null, excerptFingerprint: null, excerpt: "" }, error: null };
    }
    return { location: { ...base, start: null, end: null, excerptFingerprint: null, excerpt: "" }, error: null };
  }
  const start = Number(range.start), end = Number(range.end ?? range.start);
  if (!(start > 0) || end < start) return { location: null, error: "Line range must be positive and ordered." };
  if (entry.binary || entry.submodule) return { location: null, error: `${entry.path} has no text lines to anchor.` };
  if (typeof textAtRevision !== "string") return { location: null, error: `Cannot read ${revisionPath} at ${shortOid(revision)} to verify the line range.` };
  if (textAtRevision.includes("\0")) return { location: null, error: `${entry.path} is binary and has no text lines.` };
  const lines = linesOf(textAtRevision);
  if (end > lines.length) return { location: null, error: `Line range ${start}-${end} is outside ${revisionPath} (${lines.length} line${lines.length === 1 ? "" : "s"}) at ${shortOid(revision)}.` };
  const excerpt = lines.slice(start - 1, end).join("\n");
  return {
    location: {
      ...base,
      start, end,
      excerptFingerprint: excerptFingerprint(excerpt),
      excerpt: excerpt.split("\n")[0].slice(0, 140),
    },
    error: null,
  };
}

export function locationMatches(location, textAtRevision, { inFiles = true } = {}) {
  if (!inFiles) return { ok: false, reason: "File is not in the reviewed change" };
  if (typeof textAtRevision !== "string") return { ok: false, reason: "File is missing at the reviewed revision" };
  if (location?.start == null) return { ok: true, reason: "" };
  if (textAtRevision.includes("\0")) return { ok: false, reason: "File is binary at the reviewed revision" };
  const lines = linesOf(textAtRevision);
  const end = Number(location.end ?? location.start);
  if (!(Number(location.start) > 0) || end > lines.length) return { ok: false, reason: "Line range no longer exists" };
  const current = excerptFingerprint(lines.slice(location.start - 1, end).join("\n"));
  if (location.excerptFingerprint && current !== location.excerptFingerprint)
    return { ok: false, reason: "Line content changed or moved" };
  return { ok: true, reason: "" };
}

// Recheck carried findings against a new pair of revisions. `viewFor(location)`
// returns { text, inFiles, revision, revisionPath } for that location's side.
export function recheckFindings(findings, viewFor) {
  return clone(findings ?? []).map((f) => {
    let needsRecheck = false, reason = null;
    for (const loc of f.locations ?? []) {
      const view = viewFor(loc) ?? {};
      if (view.revision) loc.revision = view.revision;
      if (view.revisionPath) loc.revisionPath = view.revisionPath;
      if (view.inFiles === false) {
        loc.needsRecheck = true; loc.anchorReason = "File is not in this review's changed paths";
        needsRecheck = true; reason = reason || loc.anchorReason;
        continue;
      }
      const check = locationMatches(loc, view.text, { inFiles: view.inFiles !== false });
      loc.needsRecheck = !check.ok;
      loc.anchorReason = check.ok ? null : (view.error || check.reason);
      if (!check.ok) { needsRecheck = true; reason = reason || loc.anchorReason; }
    }
    f.anchorNeedsRecheck = needsRecheck;
    f.anchorReason = reason;
    return f;
  });
}

export function directEvidence(run, records, tokens, { selfId = null, allowFindings = true } = {}) {
  const valid = [], invalid = [];
  const findings = run?.findings ?? [];
  for (const raw of parseEvidenceTokens(tokens)) {
    if (raw === selfId) { invalid.push({ ref: raw, reason: "A finding cannot cite itself" }); continue; }
    if (/^F\d+$/.test(raw)) {
      if (!allowFindings) { invalid.push({ ref: raw, reason: "Findings must cite a changed file, check or record, not another finding" }); continue; }
      const target = findings.find((f) => f.id === raw);
      if (!target) { invalid.push({ ref: raw, reason: `Unknown finding ${raw}` }); continue; }
      valid.push({ ref: raw, kind: "finding", findingId: raw });
      continue;
    }
    if (raw.startsWith("file:")) {
      const p = raw.slice(5).trim();
      const entry = findEntry(run?.files, p);
      if (!entry) { invalid.push({ ref: raw, reason: `Path is not in the reviewed change: ${p}` }); continue; }
      valid.push({ ref: raw, kind: "file", path: entry.path });
      continue;
    }
    if (raw.startsWith("check:")) {
      const id = raw.slice(6).trim();
      const check = (run?.task?.checks ?? []).find((c) => c.id === id);
      if (!check) { invalid.push({ ref: raw, reason: `Unknown check ${id}` }); continue; }
      const mine = (records ?? []).filter((r) => r.checkId === id && recordBinding(r, run).valid);
      if (!mine.length) { invalid.push({ ref: raw, reason: `Check ${id} has no trusted Files execution record for ${shortOid(run.scope.tipOid)}` }); continue; }
      const latest = mine.slice().sort((a, b) => (a.startedAt ?? 0) - (b.startedAt ?? 0) || idNum(a.id) - idNum(b.id)).at(-1);
      valid.push({ ref: raw, kind: "check", checkId: id, recordId: latest.id });
      continue;
    }
    if (raw.startsWith("record:")) {
      const id = raw.slice(7).trim();
      const record = (records ?? []).find((r) => r.id === id);
      if (!record) { invalid.push({ ref: raw, reason: `Unknown execution record ${id}` }); continue; }
      const binding = recordBinding(record, run);
      if (!binding.valid) { invalid.push({ ref: raw, reason: binding.reason }); continue; }
      valid.push({ ref: raw, kind: "record", recordId: id, checkId: record.checkId });
      continue;
    }
    invalid.push({ ref: raw, reason: `Unknown evidence reference: ${raw}` });
  }
  return { valid, invalid };
}

const validFindingFields = (f) => {
  const errors = [];
  if (!text(f.trigger)) errors.push("Missing trigger");
  if (!text(f.observed)) errors.push("Missing observed behavior");
  if (!IMPACTS.includes(f.impact)) errors.push(`Unknown impact ${f.impact}`);
  return errors;
};

function locationErrors(location, run, carried) {
  const errors = [];
  if (!location || !text(location.path)) { errors.push("Location has no path"); return errors; }
  const entry = findEntry(run?.files, location.path);
  if (!entry && !(carried || location.needsRecheck)) errors.push(`Path is not in the reviewed change: ${location.path}`);
  if (location.start != null) {
    const start = Number(location.start), end = Number(location.end ?? location.start);
    if (!(start > 0) || end < start) errors.push("Line range must be positive and ordered");
    if (!location.excerptFingerprint) errors.push("Line range is not verified against the reviewed revision");
  }
  if (location.side !== "old" && location.side !== "new") errors.push(`Unknown side ${location.side}`);
  return errors;
}

function evaluateFindings(run, records) {
  const checked = [];
  const errors = [];
  const seen = new Set();
  for (const raw of run?.findings ?? []) {
    const f = clone(raw);
    const coreErrors = [], statusErrors = [];
    if (!text(f.id)) coreErrors.push("Finding has no id");
    if (seen.has(f.id)) coreErrors.push(`Duplicate finding id ${f.id}`);
    seen.add(f.id);
    coreErrors.push(...validFindingFields(f));
    const carried = Boolean(f.carriedFrom || f.needsRecheck || (f.locations ?? []).some((l) => l.needsRecheck));
    const locations = (f.locations ?? []).map((loc) => {
      const errs = locationErrors(loc, run, carried);
      if (errs.length) coreErrors.push(...errs.map((e) => `${loc.path ?? "location"}: ${e}`));
      return loc;
    });
    const ev = directEvidence(run, records, f.evidence ?? [], { selfId: f.id, allowFindings: false });
    for (const bad of ev.invalid) coreErrors.push(`Evidence ${bad.ref}: ${bad.reason}`);
    const supported = locations.length > 0 || ev.valid.length > 0;
    let status = FINDING_STATUSES.includes(f.status) ? f.status : "open";
    let resolution = f.resolution ?? null;
    let dismissalReason = text(f.dismissalReason);
    if (status === "resolved") {
      const tokens = parseEvidenceTokens(resolution?.evidence ?? f.resolutionEvidence ?? "");
      const resEv = directEvidence(run, records, tokens, { selfId: f.id, allowFindings: false });
      for (const bad of resEv.invalid) statusErrors.push(`Resolution evidence ${bad.ref}: ${bad.reason}`);
      if (!tokens.length || resEv.invalid.length || !resEv.valid.length) {
        statusErrors.push("Resolved finding needs valid supporting evidence");
        status = "open";
        resolution = null;
      } else {
        resolution = { ...resolution, evidence: resEv.valid.map((x) => x.ref), at: resolution?.at ?? null };
      }
    } else if (status === "dismissed") {
      if (!dismissalReason) { statusErrors.push("Dismissed finding needs a reason"); status = "open"; }
    }
    const ownErrors = [...coreErrors, ...statusErrors];
    const item = {
      ...f,
      status,
      effectiveStatus: status,
      resolution,
      dismissalReason,
      locations,
      evidenceValid: ev.valid,
      evidenceInvalid: ev.invalid,
      supported,
      coreErrors,
      statusErrors,
      validationErrors: ownErrors,
      carried: carried || Boolean(f.carriedFrom),
    };
    if (ownErrors.length) errors.push(...ownErrors.map((e) => `${item.id || "Finding"}: ${e}`));
    checked.push(item);
  }
  return { findings: checked, errors };
}

// --- report evaluation and verdict rules -------------------------------------

export function evaluateReport(run, records = [], { now = Date.now() } = {}) {
  const task = run?.task ?? { goal: "", criteria: [], checks: [] };
  const findingsEval = evaluateFindings(run, records);
  const allFindings = findingsEval.findings;
  const byId = new Map(allFindings.map((f) => [f.id, f]));
  const validationErrors = [...findingsEval.errors];
  const gaps = [];
  const blockers = [];
  const checklist = run?.checklist ?? [];
  const criteria = (task.criteria ?? []).map((c) => {
    const entry = checklist.find((x) => x.id === c.id) ?? { id: c.id, status: "unknown", rationale: "", evidence: "" };
    const rawStatus = CRITERION_STATUSES.includes(entry.status) ? entry.status : "unknown";
    const tokens = parseEvidenceTokens(entry.evidence ?? "");
    const evidence = directEvidence(run, records, tokens);
    // A finding cited as evidence must have a verified location or its own valid evidence.
    const valid = [], invalid = [...evidence.invalid];
    for (const ev of evidence.valid) {
      if (ev.kind === "finding") {
        const f = byId.get(ev.findingId);
        if (!f || !f.supported || (f.coreErrors ?? []).length)
          invalid.push({ ref: ev.ref, reason: f?.coreErrors?.[0] ?? `Finding ${ev.findingId} has no verified evidence` });
        else valid.push(ev);
      } else valid.push(ev);
    }
    const ownErrors = [];
    let effective = rawStatus;
    if (rawStatus === "met" || rawStatus === "unmet") {
      if (invalid.length) ownErrors.push(...invalid.map((b) => `${c.id}: evidence ${b.ref}: ${b.reason}`));
      if (!valid.length || invalid.length) {
        effective = "unknown";
        ownErrors.push(`${c.id}: ${rawStatus} needs valid supporting evidence`);
      }
    }
    if (ownErrors.length) validationErrors.push(...ownErrors);
    if (effective === "unmet") blockers.push({ kind: "criterion", id: c.id, message: `Requirement not met: ${c.text}` });
    else if (effective === "unknown") gaps.push({ kind: "criterion", id: c.id, message: `Criterion ${c.id} is not assessed with evidence: ${c.text}`, followUp: `Mark ${c.id} Met or Unmet with evidence (a finding, changed file, check or record).` });
    return {
      id: c.id, text: c.text, rawStatus, status: effective,
      rationale: String(entry.rationale ?? ""),
      evidence: tokens.map((t) => {
        const ok = valid.find((x) => x.ref === t);
        const bad = invalid.find((x) => x.ref === t);
        return ok ? { ref: t, valid: true, ...ok } : { ref: t, valid: false, reason: bad?.reason ?? "Evidence is not usable" };
      }),
      validationErrors: ownErrors,
    };
  });

  const checks = evaluateChecks(run, records);
  for (const check of checks) {
    if (!check.required) continue;
    if (check.status === "failed") blockers.push({ kind: "check", id: check.id, message: `Required check failed: ${check.name}` });
    else if (check.status !== "passed") gaps.push({ kind: "check", id: check.id, message: `Required check ${check.name}: ${check.message}`, followUp: `Run ${check.name} on ${shortOid(run.scope?.tipOid)} in a clean worktree.` });
  }

  // Findings: blockers must be established by verified evidence.
  for (const f of allFindings) {
    if (f.effectiveStatus === "resolved" || f.effectiveStatus === "dismissed") continue;
    if (f.impact === "blocker") {
      const validShape = validFindingFields(f).length === 0;
      if (validShape && f.supported && !(f.coreErrors ?? []).length)
        blockers.push({ kind: "finding", id: f.id, message: `Blocking finding ${f.id}: ${f.trigger}` });
      else
        gaps.push({ kind: "finding", id: f.id, message: `Finding ${f.id} is marked blocking but is not established by valid evidence.`, followUp: `Add a verified location or evidence to ${f.id}, or lower its impact.` });
    }
  }

  // Scope and task gaps.
  if (!text(task.goal)) gaps.push({ kind: "goal", id: "goal", message: "Missing goal: add the original request before assessing requirements.", followUp: "Add the original goal and acceptance criteria." });
  if (!(task.criteria ?? []).length) gaps.push({ kind: "criteria", id: "criteria", message: "No acceptance criteria were given.", followUp: "Add at least one acceptance criterion." });
  const scopeGaps = run?.gaps ?? [];
  gaps.push(...scopeGaps);
  if (run?.scope?.committedOnly && (run.scope.exclusions ?? []).length)
    gaps.push({ kind: "exclusions", id: "exclusions", message: `Committed range only: ${run.scope.exclusions.length} local change${run.scope.exclusions.length === 1 ? "" : "s"} excluded. Whole-task acceptance is unavailable.`, followUp: "Commit or remove the excluded local changes, then review again." });
  if (run?.scope?.integrationUntested)
    gaps.push({ kind: "integration", id: "integration", message: `Integration with target tip ${shortOid(run.scope.targetTipOid)} remains untested.`, followUp: `Review the combined revision after integrating with ${run.scope.targetRef || "the target branch"}.` });
  for (const e of validationErrors) gaps.push({ kind: "validation", message: `Validation: ${e}`, followUp: "Fix the rejected input and recheck the item." });

  let verdict;
  if (run?.outdated) verdict = VERDICTS.OUTDATED;
  else if (blockers.length) verdict = VERDICTS.CHANGES;
  else if (gaps.length) verdict = VERDICTS.INCOMPLETE;
  else verdict = VERDICTS.READY;

  const openFindings = allFindings.filter((f) => f.effectiveStatus === "open");
  const suggestions = openFindings.filter((f) => f.impact !== "blocker");
  const outdatedReasonsList = run?.outdated?.reasons ?? [];
  let mainRisk, nextAction;
  if (verdict === VERDICTS.OUTDATED) {
    mainRisk = outdatedReasonsList[0] || "Review inputs changed.";
    nextAction = "Review again against the current revisions.";
  } else if (verdict === VERDICTS.CHANGES) {
    const b = blockers[0];
    mainRisk = b.message;
    if (b.kind === "finding") nextAction = `Select ${b.id} in Feedback and copy a draft for the team.`;
    else if (b.kind === "criterion") nextAction = `Add or select a finding for ${b.id}, then copy a feedback draft.`;
    else nextAction = `Share the failed check log and ask the team to fix ${b.id}.`;
  } else if (verdict === VERDICTS.INCOMPLETE) {
    mainRisk = gaps[0].message;
    nextAction = gaps[0].followUp || "Resolve the remaining gap before accepting.";
  } else {
    mainRisk = suggestions.length ? `No blockers; ${suggestions.length} suggestion${suggestions.length === 1 ? "" : "s"} remain visible.` : "No blockers found in the reviewed evidence.";
    nextAction = "Accept review, or copy optional feedback.";
  }

  const decision = run?.decision ?? null;
  return {
    verdict,
    blockers,
    gaps,
    criteria,
    findings: allFindings,
    checks,
    coverage: { files: run?.files ?? [], gaps: scopeGaps, complete: scopeGaps.length === 0 },
    validationErrors,
    mainRisk,
    nextAction,
    decision,
    canAccept: verdict === VERDICTS.READY && Boolean(run) && !run.outdated && !run.decision,
    historicalVerdict: run?.outdated?.previousVerdict ?? null,
    now,
  };
}

// --- current inputs and staleness -------------------------------------------

export function collectRecordRefs(run) {
  const ids = new Set();
  const add = (value) => {
    for (const token of parseEvidenceTokens(value ?? "")) if (token.startsWith("record:")) ids.add(token.slice(7).trim());
  };
  for (const c of run?.checklist ?? []) add(c.evidence ?? "");
  for (const f of run?.findings ?? []) {
    add(f.evidence ?? "");
    add(f.resolution?.evidence ?? "");
  }
  return [...ids].filter(Boolean);
}

export function outdatedReasons(run, current = {}) {
  if (!run) return [];
  const reasons = [];
  if (current.task && taskFingerprint(current.task) !== run.taskFingerprint)
    reasons.push("Task goal, criteria or required checks changed.");
  if (current.refs) {
    if (current.refs.error) reasons.push(current.refs.error);
    else {
      if (current.refs.baseRefOid && current.refs.baseRefOid !== run.scope.baseRefOid)
        reasons.push(`Base ref ${run.scope.baseRef} moved (${shortOid(run.scope.baseRefOid)} → ${shortOid(current.refs.baseRefOid)}).`);
      if (current.refs.tipRefOid && current.refs.tipRefOid !== run.scope.tipRefOid)
        reasons.push(`Tip ref ${run.scope.tipRef} moved (${shortOid(run.scope.tipRefOid)} → ${shortOid(current.refs.tipRefOid)}).`);
    }
  }
  if (current.worktree) {
    if (current.worktree.error) reasons.push(current.worktree.error);
    else if (current.worktree.headOid !== run.worktreeState?.headOid || current.worktree.statusFingerprint !== run.worktreeState?.statusFingerprint)
      reasons.push("Worktree content or HEAD changed since the review started.");
  }
  if (current.records) {
    const have = new Set((current.records ?? []).map((r) => r.id));
    for (const id of collectRecordRefs(run)) if (!have.has(id)) reasons.push(`Trusted evidence record ${id} is no longer available.`);
  }
  return reasons;
}

// --- running reports, ledger and feedback -----------------------------------

export function createRun({
  task, scope, files = [], gaps = [], previous = null, ledger = [], records = [], now = Date.now(), runNumber = 1,
}) {
  const cleanTask = cloneTask(task);
  const run = {
    id: `R${runNumber}`,
    previousRun: previous?.id ?? null,
    reviewer: "human",
    time: now,
    task: cleanTask,
    taskFingerprint: taskFingerprint(cleanTask),
    scope: clone(scope),
    files: clone(files),
    gaps: clone(gaps),
    checklist: (cleanTask.criteria ?? []).map((c) => ({ id: c.id, status: "unknown", rationale: "", evidence: "" })),
    findings: carryFindings(ledger, previous?.id ?? null),
    decision: null,
    outdated: null,
    previousDelta: null,
  };
  if (previous) for (const f of run.findings) if (!f.carriedFrom) f.carriedFrom = previous.id;
  const report = evaluateReport(run, records, { now });
  return { run, report };
}

export function carryFindings(ledger, previousRunId = null) {
  return clone(ledger ?? [])
    .filter((f) => f.status === "open" || f.status === "dismissed")
    .map((f) => ({
      ...f,
      carried: true,
      carriedFrom: f.firstRunId ?? f.carriedFrom ?? previousRunId,
      firstRunId: f.firstRunId ?? f.carriedFrom ?? previousRunId,
    }));
}

// Merge the current report's findings into the open-finding ledger. Resolved
// findings leave the ledger only with valid resolution evidence; a later run
// never closes a finding merely because it was omitted.
export function syncLedger(ledger, run, records = []) {
  const report = evaluateReport(run, records);
  const map = new Map();
  for (const entry of ledger ?? []) map.set(entry.id, clone(entry));
  for (const ev of report.findings) {
    const f = clone(ev);
    delete f.evidenceValid; delete f.evidenceInvalid; delete f.validationErrors; delete f.coreErrors; delete f.statusErrors; delete f.supported; delete f.effectiveStatus;
    if (ev.effectiveStatus === "resolved") { map.delete(f.id); continue; }
    const prev = map.get(f.id);
    f.status = ev.effectiveStatus;
    f.firstRunId = prev?.firstRunId ?? f.firstRunId ?? f.carriedFrom ?? run.id;
    f.lastRunId = run.id;
    map.set(f.id, f);
  }
  return [...map.values()].sort((a, b) => idNum(a.id) - idNum(b.id));
}

export function nextFindingId(run, ledger = []) {
  let n = 0;
  for (const f of [...(run?.findings ?? []), ...(ledger ?? [])]) n = Math.max(n, idNum(f.id));
  return `F${n + 1}`;
}

export function makeFinding({
  id, impact = "major", trigger = "", expected = "", observed = "", suggestedCheck = "",
  locations = [], evidence = [], status = "open", carriedFrom = null, now = Date.now(),
}) {
  return {
    id,
    impact: IMPACTS.includes(impact) ? impact : "major",
    trigger: text(trigger),
    expected: text(expected),
    observed: text(observed),
    suggestedCheck: text(suggestedCheck),
    locations: clone(locations),
    evidence: parseEvidenceTokens(evidence),
    status: FINDING_STATUSES.includes(status) ? status : "open",
    resolution: null,
    resolutionEvidence: "",
    dismissalReason: "",
    carriedFrom: carriedFrom || null,
    carried: Boolean(carriedFrom),
    createdAt: now,
    updatedAt: now,
  };
}

function locationText(loc) {
  const range = loc.start != null ? `${loc.path}:${loc.start}${loc.end && loc.end !== loc.start ? `-${loc.end}` : ""}` : loc.path;
  const side = loc.side === "old" ? "old side" : "new side";
  const rev = loc.revision ? `, ${shortOid(loc.revision)}` : "";
  return `${range} (${side}${rev})`;
}

// The exact text offered by Copy draft. Grouped by worktree and recipient,
// sorted by file and line.
export function buildFeedbackDraft(run, selectedIds = [], { recipient = "" } = {}) {
  const ids = new Set(selectedIds ?? []);
  const chosen = (run?.findings ?? []).filter((f) => ids.has(f.id));
  if (!chosen.length) return "";
  const criteria = run?.task?.criteria ?? [];
  const checklist = run?.checklist ?? [];
  const relatedCriteria = (f) => criteria.filter((c) => {
    const entry = checklist.find((x) => x.id === c.id);
    return parseEvidenceTokens(entry?.evidence ?? "").includes(f.id);
  });
  const worktree = run?.scope?.worktree ?? "";
  const machine = run?.scope?.machine;
  const groups = new Map();
  for (const f of chosen) {
    const key = JSON.stringify([worktree, recipient || ""]);
    if (!groups.has(key)) groups.set(key, { worktree, recipient: recipient || "", findings: [] });
    groups.get(key).findings.push(f);
  }
  const out = [];
  for (const group of groups.values()) {
    const lines = [];
    lines.push("Review feedback");
    lines.push(`Goal: ${text(run?.task?.goal) || "(not recorded)"}`);
    lines.push(`Request: ${run?.task?.id ?? "?"} · Run ${run?.id ?? "?"} · ${shortOid(run?.scope?.compareBaseOid)} → ${shortOid(run?.scope?.tipOid)}`);
    lines.push(`Worktree: ${group.worktree || "(unknown)"}${machine ? ` on ${machine}` : ""}`);
    lines.push(`Recipient: ${group.recipient || "(team)"}`);
    if (run?.scope?.committedOnly && (run.scope.exclusions ?? []).length)
      lines.push(`Scope: committed range only — local changes excluded: ${run.scope.exclusions.map((e) => e.path).join(", ")}`);
    lines.push("");
    const sorted = group.findings.slice().sort((a, b) => {
      const la = (a.locations ?? [])[0], lb = (b.locations ?? [])[0];
      return String(la?.path ?? "~").localeCompare(String(lb?.path ?? "~")) || (la?.start ?? 0) - (lb?.start ?? 0) || idNum(a.id) - idNum(b.id);
    });
    for (const f of sorted) {
      lines.push(`${f.id} · ${f.impact} · ${f.status}${f.carriedFrom ? ` · carried from ${f.carriedFrom}` : ""}`);
      if (f.anchorNeedsRecheck || (f.locations ?? []).some((l) => l.needsRecheck))
        lines.push(`Warning: location anchor needs rechecking — ${(f.locations ?? []).find((l) => l.needsRecheck)?.anchorReason || f.anchorReason || "the file changed since the review"}. Check the current code before applying this feedback.`);
      lines.push(`Trigger: ${f.trigger || "(not stated)"}`);
      lines.push(`Expected: ${f.expected || "(not stated)"}`);
      lines.push(`Observed: ${f.observed || "(not stated)"}`);
      for (const loc of f.locations ?? []) lines.push(`Location: ${locationText(loc)}`);
      if ((f.evidence ?? []).length) lines.push(`Evidence: ${f.evidence.join(", ")}`);
      if (f.suggestedCheck) lines.push(`Check to rerun: ${f.suggestedCheck}`);
      const rel = relatedCriteria(f);
      if (rel.length) lines.push(`Related criteria: ${rel.map((c) => `${c.id} ${c.text}`).join("; ")}`);
      if (f.status === "dismissed" && f.dismissalReason) lines.push(`Dismissal reason: ${f.dismissalReason}`);
      lines.push("");
    }
    out.push(lines.join("\n").trimEnd());
  }
  return out.join("\n\n");
}

// A check command is user-entered and runs only through Files' Run check button.
export function checkRecordId(records, checkId) {
  return (records ?? []).filter((r) => r.checkId === checkId).at(-1)?.id ?? null;
}

export function previewResult(record) {
  if (!record) return "";
  if (record.result === "passed") return `Passed${record.exitCode === 0 ? " (exit 0)" : ""}`;
  if (record.result === "failed") return `Failed${record.exitCode != null ? ` (exit ${record.exitCode})` : ""}`;
  if (record.result === "skipped") return "Skipped";
  return record.reason || "Unavailable";
}

export function truncateLog(value) {
  const s = String(value ?? "");
  return { log: s.slice(0, MAX_LOG_CHARS), truncated: s.length > MAX_LOG_CHARS };
}
