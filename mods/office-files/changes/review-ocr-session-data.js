// Adapter for the public session list/show/comments JSON of Alibaba OCR 0ec4f61.
import { byteLength } from "./review-model.js";
import { OCR_REPORT_MAX_BYTES, OCR_REPORT_MAX_FINDINGS, parseOcrReport } from "./review-ocr-report.js";

const MODES = ["workspace", "range", "commit"];
const STATES = ["complete", "partial", "failed", "skipped"];
const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/;
const COMMIT = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/i;
const record = value => value !== null && typeof value === "object" && !Array.isArray(value);
const check = (ok, message) => { if (!ok) throw new Error(message); };
const label = value => typeof value === "string"
  ? value.replace(/[\x00-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069]/g, " ").trim().slice(0, 120) : "";
const field = (obj, key) => record(obj) ? obj[key] : undefined;
function parse(raw) {
  check(typeof raw === "string" && raw.length <= OCR_REPORT_MAX_BYTES && byteLength(raw) <= OCR_REPORT_MAX_BYTES,
    "OCR session output exceeds 512 KiB.");
  return JSON.parse(raw.replace(/^\ufeff/, ""));
}
function session(summary, expectedRoot) {
  if (!record(summary) || typeof summary.session_id !== "string" || !ID.test(summary.session_id) ||
      typeof summary.running !== "boolean" || typeof summary.aborted !== "boolean" || summary.repo_dir !== expectedRoot) return null;
  const manifest = summary.run_manifest;
  if (manifest !== undefined && (!record(manifest) || manifest.schema_version !== "ocr.run-manifest/v1" ||
      manifest.run_id !== summary.session_id || manifest.operation !== "review" ||
      !STATES.includes(manifest.terminal_state) || !MODES.includes(field(manifest.input, "mode")))) return null;
  if (!manifest && (!MODES.includes(summary.review_mode) ||
      (!summary.running && !summary.aborted && summary.legacy !== true))) return null;
  const head = manifest?.input.resolved_head, start = summary.start_time;
  const count = n => Number.isSafeInteger(n) && n >= 0;
  const total = summary.selected_files;
  const done = (summary.completed_files ?? 0) + (summary.reused_files ?? 0);
  return {
    id: summary.session_id, status: summary.running ? "running" : summary.aborted ? "aborted" :
      manifest?.terminal_state ?? "completed_with_warnings",
    progress: count(total) && total > 0 && count(done) && done <= total ? `${done}/${total}` : "",
    mode: manifest?.input.mode ?? summary.review_mode, branch: label(summary.git_branch),
    head: typeof head === "string" && COMMIT.test(head) ? head.toLowerCase() : "",
    date: typeof start === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d/.test(start) &&
      !start.startsWith("0001-") && Number.isFinite(Date.parse(start)) ? new Date(start).toISOString() : "",
  };
}
export function parseOcrSessions(raw, expectedRoot) {
  const rows = parse(raw) ?? [];
  check(Array.isArray(rows) && rows.length <= 100, "Expected a bounded OCR session list.");
  const sessions = rows.map(row => session(row, expectedRoot)).filter(Boolean);
  check(new Set(sessions.map(row => row.id)).size === sessions.length, "OCR returned duplicate session IDs.");
  return sessions;
}
export function ocrSessionReport(item, showRaw, commentsRaw, expectedRoot) {
  const { summary } = parse(showRaw) ?? {};
  const selected = session(summary, expectedRoot);
  check(record(item) && selected && canInspectOcrSession(selected) &&
      ["id", "status", "mode", "branch", "head", "date"].every(key => selected[key] === item[key]),
    "OCR session changed or does not belong to this worktree. Reopen the session list.");
  const comments = parse(commentsRaw);
  check(Array.isArray(comments) && comments.length <= OCR_REPORT_MAX_FINDINGS,
    "Expected at most 100 comments from the selected OCR session.");
  check(comments.length > 0 || !(summary.total_comments > 0),
    "OCR recorded comments but returned none. Reload the session.");
  const project = (obj, keys) => Object.fromEntries(keys.map(key => [key, field(obj, key)]));
  const manifest = summary.run_manifest, execution = manifest?.execution;
  const out = {
    status: selected.status, session_id: selected.id,
    llm: { model: field(execution, "model") ?? summary.model, provider: field(execution, "provider") },
    comments: comments.map(comment => {
      check(record(comment), "Each OCR session comment must be an object.");
      return project(comment, ["path", "start_line", "end_line", "content", "category", "severity", "existing_code", "suggestion_code"]);
    }),
  };
  if (manifest) {
    const input = project(manifest.input, ["mode", "resolved_base", "resolved_head"]);
    const coverage = manifest.coverage;
    let projectedCoverage;
    if (coverage !== undefined) {
      projectedCoverage = Object.fromEntries(["selected", "completed", "reused", "failed", "waived", "excluded"].map(key => [
        key, Array.isArray(coverage?.[key]) ? coverage[key].map(entry => project(entry, ["item_id", "path"])) : field(coverage, key),
      ]));
    }
    out.manifest = {
      ...project(manifest, ["schema_version", "run_id", "operation", "terminal_state"]), input,
      execution: project(execution, ["ocr_version", "provider", "model"]), coverage: projectedCoverage,
    };
  }
  return JSON.stringify(out);
}

export const canInspectOcrSession = row => !!row && !["running", "aborted"].includes(row.status);
export const canCompareOcrSessions = (before, after) => !!before && !!after && before.id !== after.id &&
  ["complete", "partial"].includes(before.status) && ["complete", "partial"].includes(after.status) &&
  before.mode === after.mode && before.branch === after.branch && !!before.branch;

export function parseOcrComparison(raw, before, after) {
  const data = parse(raw);
  check(canCompareOcrSessions(before, after) && data?.before?.session_id === before.id &&
    data?.after?.session_id === after.id && data.before.review_mode === before.mode &&
    data.after.review_mode === after.mode, "OCR comparison does not match the selected sessions.");
  return ["new", "persisting", "resolved", "not_reviewed"].map(key => {
    const comments = data[key];
    check(Array.isArray(comments) && comments.length <= OCR_REPORT_MAX_FINDINGS, "Invalid OCR comparison.");
    // Reuse the same bounded sanitizer, with no history write or verified status.
    return { key, findings: parseOcrReport(JSON.stringify({
      status: "success", session_id: after.id, comments,
    })).findings };
  });
}
