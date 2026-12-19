import { test } from "node:test";
import assert from "node:assert/strict";
import { parseOcrSessions, ocrSessionReport } from "../mods/office-files/changes/review-ocr-session-data.js";
import { parseOcrReport } from "../mods/office-files/changes/review-ocr-report.js";

const root = "/tmp/one repo";
const itemA = { item_id: "a".repeat(64), path: "a.js" };
const itemB = { item_id: "b".repeat(64), path: "b.js" };
const manifest = {
  schema_version: "ocr.run-manifest/v1", run_id: "saved-session", operation: "review", terminal_state: "partial",
  input: { mode: "range", resolved_base: "c".repeat(40), resolved_head: "d".repeat(40) },
  execution: { ocr_version: "fixture", provider: "fixture-provider", model: "fixture-model" },
  coverage: { selected: [itemA, itemB], completed: [itemA], reused: [], failed: [itemB], waived: [], excluded: [] },
};
const saved = {
  session_id: "saved-session", repo_dir: root, git_branch: "main", review_mode: "range", running: false,
  aborted: false, legacy: false, start_time: "2026-12-19T23:40:00+07:00",
  run_manifest: manifest, total_comments: 1,
};
const list = (...rows) => parseOcrSessions(JSON.stringify(rows), root);
const details = summary => JSON.stringify({ summary, items: [] });

test("OCR session listing stays in the captured repo and omits active, aborted and non-review sessions", () => {
  const rows = list(saved, { ...saved, repo_dir: "/tmp/other" }, { ...saved, running: true },
    { ...saved, aborted: true }, { ...saved, run_manifest: { ...manifest, operation: "scan" } },
    { ...saved, session_id: "--help" }, { ...saved, run_manifest: { ...manifest, schema_version: "next" } });
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0], { id: "saved-session", status: "partial", mode: "range", branch: "main",
    head: "d".repeat(40), date: "2026-12-19T16:40:00.000Z" });
  assert.deepEqual(parseOcrSessions("null", root), []);
  assert.throws(() => list(saved, saved), /duplicate/);
});

test("Native session metadata and comments preserve partial coverage, not raw traces", () => {
  const [row] = list(saved);
  const raw = ocrSessionReport(row, details(saved),
    JSON.stringify([{ path: "a.js", start_line: 3, content: "a harmless finding", thinking: "Private trace" }]), root);
  assert.ok(!raw.includes("Private trace"));
  const report = parseOcrReport(raw);
  assert.equal(report.status, "partial");
  assert.equal(report.model, "fixture-model");
  assert.deepEqual(report.coverage, { reviewed: 1, total: 2, excluded: 0, unreviewed: ["b.js"] });
  assert.throws(() => ocrSessionReport(row, details(saved), "[]", root), /recorded comments/);
  assert.throws(() => ocrSessionReport(row, details({ ...saved, repo_dir: "/tmp/other" }), "[]", root), /worktree/);
  assert.throws(() => ocrSessionReport(row, details({ ...saved, git_branch: "next" }), "[]", root), /changed/);
});

test("A legacy OCR session stays unverified and cannot invent revision or coverage", () => {
  const old = { ...saved, run_manifest: undefined, legacy: true, model: "legacy-model", total_comments: 0 };
  const [row] = list(old);
  const result = parseOcrReport(ocrSessionReport(row, details(old), "[]", root));
  assert.equal(result.head, "");
  assert.equal(result.coverage, null);
  assert.equal(result.status, "completed_with_warnings");
});
