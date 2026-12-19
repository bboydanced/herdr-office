// Import only Alibaba Open Code Review's public plain review JSON, not
// provider traces, analysis, session JSONL, or executable suggestions.
import { byteLength } from "./review-model.js";

export const OCR_REPORT_MAX_BYTES = 512 * 1024;
export const OCR_REPORT_MAX_FINDINGS = 100;
const MAX_FILES = 2000;
const MAX_LISTED_PATHS = 50;
const MAX_DETAIL = 4000;
const MAX_PATH = 1024;
const MAX_LABEL = 160;
const ID = /^[A-Za-z0-9_-]{1,100}$/;
const ITEM_ID = /^[0-9a-f]{64}$/;
const COMMIT = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/i;
const ANONYMOUS_SKIP = "skipped-without-session";
const FINAL = ["complete", "partial", "failed", "skipped"];
const LEGACY = ["success", "completed_with_warnings", "completed_with_errors", "skipped"];
const MODES = ["workspace", "range", "commit"];
const SEVERITIES = ["critical", "high", "medium", "low", "unknown"];
const BAD = /[\x00-\x08\x0b-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069\ud800-\udfff]/gu;
const record = x => x !== null && typeof x === "object" && !Array.isArray(x);
const check = (ok, message) => { if (!ok) throw new Error(message); };
const isId = x => typeof x === "string" && x !== ANONYMOUS_SKIP && ID.test(x);
const commit = x => typeof x === "string" && COMMIT.test(x) ? x.toLowerCase() : "";
const isCount = x => Number.isInteger(x) && x >= 0 && x <= MAX_FILES;

function clean(x, limit) {
  if (typeof x !== "string") return "";
  // Normalize CRLF, preserve indentation, and neutralize terminal/Bidi controls.
  const value = x.replace(/\r\n/g, "\n").replace(BAD, " ");
  return value.length <= limit ? value : value.slice(0, limit - 1).replace(/[\ud800-\udbff]$/, "") + "…";
}

function label(x) {
  return clean(x, MAX_LABEL).replace(/[\t\n]/g, " ").trim();
}

function pathOf(x) {
  if (typeof x !== "string" || !x || x.length > MAX_PATH || x.startsWith("-") ||
      /[:\\\t\n]/.test(x) || clean(x, MAX_PATH) !== x ||
      !x.split("/").every(p => p && !/[. ]$/.test(p) && p.toLowerCase() !== ".git")) return "";
  return x;
}

function lineOf(x) {
  return Number.isSafeInteger(x) && x > 0 ? x : null;
}

function finding(comment) {
  check(record(comment), "Each OCR comment must be an object.");
  const content = clean(comment.content, MAX_DETAIL).trim();
  check(content, "Each OCR comment requires readable content.");
  const path = pathOf(comment.path), line = path ? lineOf(comment.start_line) : null;
  const end = line !== null ? lineOf(comment.end_line) : null;
  return {
    severity: SEVERITIES.includes(comment.severity) ? comment.severity : "unknown",
    category: label(comment.category), path, line, endLine: end !== null && end >= line ? end : null,
    content, before: clean(comment.existing_code, MAX_DETAIL), suggestion: clean(comment.suggestion_code, MAX_DETAIL),
  };
}

function coverageOf(coverage) {
  if (coverage === undefined) return null;
  check(record(coverage), "Invalid OCR coverage.");
  const entries = new Map(), marked = new Set();
  const get = key => {
    const list = coverage[key];
    check(Array.isArray(list) && list.length <= MAX_FILES, "Invalid or oversized OCR coverage.");
    return list;
  };
  for (const item of get("selected")) {
    const id = item?.item_id;
    check(typeof id === "string" && ITEM_ID.test(id) && !entries.has(id), "Invalid OCR selected item.");
    entries.set(id, pathOf(item.path));
  }
  let reviewed = 0;
  const unreviewed = [];
  for (const key of ["completed", "reused", "failed", "waived", "excluded"]) {
    for (const item of get(key)) {
      const id = item?.item_id;
      check(typeof id === "string" && ITEM_ID.test(id) && !marked.has(id) &&
        entries.has(id) === (key !== "excluded"), "Invalid or overlapping OCR coverage.");
      marked.add(id);
      if (key === "completed" || key === "reused") reviewed++;
      else if (key !== "excluded" && entries.get(id) && unreviewed.length < MAX_LISTED_PATHS)
        unreviewed.push(entries.get(id));
    }
  }
  check(marked.size === entries.size + coverage.excluded.length, "OCR coverage is missing selected items.");
  return { reviewed, total: entries.size, excluded: coverage.excluded.length, unreviewed };
}

export function parseOcrReport(raw) {
  check(typeof raw === "string" && raw.length <= OCR_REPORT_MAX_BYTES && byteLength(raw) <= OCR_REPORT_MAX_BYTES,
    "OCR report exceeds 512 KiB.");
  let data;
  try { data = JSON.parse(raw.replace(/^\ufeff/, "")); }
  catch { throw new Error("Paste a single OCR review JSON document."); }
  check(record(data) && data.schema_version === undefined, "Expected a plain OCR review report.");
  const manifest = data.manifest;
  if (manifest !== undefined)
    check(record(manifest) && manifest.schema_version === "ocr.run-manifest/v1" && manifest.operation === "review" &&
      FINAL.includes(manifest.terminal_state) && manifest.terminal_state === data.status &&
      record(manifest.input) && MODES.includes(manifest.input.mode), "Unsupported OCR review manifest.");
  else
    check(LEGACY.includes(data.status), "Unrecognized OCR review status without a manifest.");
  // The pinned Go CLI can emit null for its nil comment slice on manifest
  // exits, notably all-file failure. Keep its status and coverage visible.
  const comments = data.comments === null && manifest ? [] : data.comments;
  check(Array.isArray(comments) && comments.length <= OCR_REPORT_MAX_FINDINGS,
    "Expected an OCR review report with at most 100 comments.");
  const skipped = data.status === "skipped";
  check(!skipped || comments.length === 0, "A skipped OCR run cannot have findings.");
  check(data.session_id === undefined || isId(data.session_id), "Invalid OCR session ID.");
  check(manifest?.run_id === undefined || isId(manifest.run_id), "Invalid OCR run ID.");
  const id = data.session_id ?? manifest?.run_id ??
    (skipped && !manifest && record(data.llm) && label(data.llm.model) &&
      data.message === "No supported files changed." ? ANONYMOUS_SKIP : "");
  check(id, "The OCR report does not include a session or run ID.");
  const execution = manifest?.execution;
  const input = manifest?.input;
  const coverage = coverageOf(manifest?.coverage);
  // OCR may call a run complete even when selected items were waived.
  check(!skipped || !coverage || coverage.total === 0, "OCR status and coverage disagree.");
  return {
    id, status: data.status, provider: label(data.llm?.provider) || label(execution?.provider),
    model: label(data.llm?.model) || label(execution?.model), build: label(execution?.ocr_version),
    mode: input?.mode ?? "", base: commit(input?.resolved_base), head: commit(input?.resolved_head),
    coverage, findings: comments.map(finding),
  };
}

const exact = (item, keys) => record(item) && Object.keys(item).length === keys.length &&
  keys.every(key => Object.prototype.hasOwnProperty.call(item, key));
const isLabel = x => typeof x === "string" && label(x) === x;
const isDetail = x => typeof x === "string" && clean(x, MAX_DETAIL) === x;
const isCommit = x => typeof x === "string" && commit(x) === x;
const isLine = x => x === null || lineOf(x) !== null;

function validCoverage(x) {
  return x === null || (exact(x, ["reviewed", "total", "excluded", "unreviewed"]) &&
    [x.reviewed, x.total, x.excluded].every(isCount) && x.reviewed <= x.total &&
    Array.isArray(x.unreviewed) && x.unreviewed.length <= MAX_LISTED_PATHS &&
    x.unreviewed.length <= x.total - x.reviewed && x.unreviewed.every(p => p && pathOf(p) === p));
}

function validFinding(x) {
  return exact(x, ["severity", "category", "path", "line", "endLine", "content", "before", "suggestion"]) &&
    SEVERITIES.includes(x.severity) && isLabel(x.category) && typeof x.path === "string" && pathOf(x.path) === x.path &&
    isLine(x.line) && isLine(x.endLine) && (x.line === null || !!x.path) &&
    (x.endLine === null || (x.line !== null && x.endLine >= x.line)) &&
    [x.content, x.before, x.suggestion].every(isDetail) && !!x.content.trim() && x.content.trim() === x.content;
}

// Validate the normalized allowlist again before rendering stored data.
export function validateOcrReport(report) {
  const keys = ["id", "status", "provider", "model", "build", "mode", "base", "head", "coverage", "findings"];
  return exact(report, keys) &&
    (isId(report.id) || (report.status === "skipped" && report.mode === "" && report.id === ANONYMOUS_SKIP)) &&
    (report.mode === "" ? LEGACY.includes(report.status) : MODES.includes(report.mode) && FINAL.includes(report.status)) &&
    [report.provider, report.model, report.build].every(isLabel) && isCommit(report.base) && isCommit(report.head) &&
    validCoverage(report.coverage) && (report.mode !== "" || (report.coverage === null && !report.base && !report.head && !report.build)) &&
    (report.status !== "skipped" || !report.coverage || report.coverage.total === 0) &&
    Array.isArray(report.findings) && report.findings.length <= OCR_REPORT_MAX_FINDINGS &&
    (report.status !== "skipped" || report.findings.length === 0) && report.findings.every(validFinding);
}
