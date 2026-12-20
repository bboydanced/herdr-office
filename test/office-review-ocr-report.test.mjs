import assert from "node:assert/strict";
import { test } from "node:test";
import {
  OCR_REPORT_MAX_BYTES, OCR_REPORT_MAX_FINDINGS, parseOcrReport, validateOcrReport,
} from "../mods/office-files/changes/review-ocr-report.js";

const id = "0987be3d-2197-4e88-908e-16a5f311f2e2";
const item = (key, path) => ({ item_id: key.repeat(64), path, fingerprint: "f".repeat(64) });
const a = item("1", "src/a.js"), b = item("2", "src/with spaces.js"),
  c = item("3", "src/c.js"), d = item("4", "src/d.js");
const excluded = { ...item("5", "assets/guide.txt"), exclude_reason: "unsupported_file_type" };
const base = "a".repeat(40), head = "b".repeat(40);
const comment = {
  path: a.path, start_line: 5, end_line: 7, content: "Export includes hidden rows.",
  severity: "high", category: "bug", existing_code: "  table.allRows();\r\n",
  suggestion_code: "  table.filteredRows();", thinking: "DO NOT RETAIN RAW TRACE",
};
function envelope(status = "partial") {
  // Pinned upstream's review JSON envelope, LlmComment and RunManifest v1
  // (internal/model/review.go, internal/session/manifest.go).
  return {
    status, session_id: id, llm: { provider: "anthropic", model: "example-model" },
    summary: { files_reviewed: 2, comments: 1, total_tokens: 42, elapsed: "12s" },
    tool_calls: { total: 2, failure_details: [{ raw_arguments: "DO NOT RETAIN TOOLS" }] },
    comments: [comment],
    manifest: {
      schema_version: "ocr.run-manifest/v1", run_id: id, operation: "review", terminal_state: status,
      repository: { identity_sha256: "f".repeat(64) },
      input: { mode: "range", requested_from: "main", requested_head: "HEAD",
        resolved_base: base, resolved_head: head, exact_range: base + ".." + head },
      execution: { ocr_version: "v1.example", provider: "fallback-provider", model: "fallback-model" },
      coverage: { selected: [a, b, c, d], completed: [a], reused: [b], failed: [c], waived: [d], excluded: [excluded] },
      elapsed_ms: 12000,
    },
  };
}

const parse = value => parseOcrReport(JSON.stringify(value));

test("OCR imports pinned envelope, separates coverage from exclusions, and keeps only display fields", () => {
  const report = parse(envelope());
  assert.deepEqual(report, {
    id, status: "partial", provider: "anthropic", model: "example-model", build: "v1.example",
    mode: "range", base, head,
    coverage: { reviewed: 2, total: 4, excluded: 1, unreviewed: [c.path, d.path] },
    findings: [{ path: "src/a.js", line: 5, endLine: 7, content: "Export includes hidden rows.",
      category: "bug", severity: "high", before: "  table.allRows();\n", suggestion: "  table.filteredRows();" }],
  });
  assert.equal(validateOcrReport(JSON.parse(JSON.stringify(report))), true);
  assert.equal(JSON.stringify(report).includes("DO NOT RETAIN"), false);
});

test("OCR does not conflate complete with waived files covered", () => {
  const wire = envelope("complete");
  wire.manifest.coverage.failed = [];
  wire.manifest.coverage.waived = [c, d];
  assert.equal(parse(wire).coverage.reviewed, 2);
  assert.equal(parse(wire).coverage.total, 4);
  assert.equal(validateOcrReport(parse(wire)), true);
});

test("OCR leaves revision or coverage unknown when metadata is missing", () => {
  const report = parse({ status: "success", session_id: id, summary: { files_reviewed: 12 }, comments: [] });
  assert.equal(report.status, "success");
  assert.equal(report.coverage, null);
  assert.equal(report.mode, "");
  assert.equal(report.head, "");
  assert.equal(validateOcrReport(report), true);
  const wire = envelope();
  delete wire.session_id;
  delete wire.llm;
  wire.manifest.input = { mode: "workspace", resolved_head: "HEAD", resolved_base: "a123", workspace_snapshot: true };
  assert.equal(parse(wire).id, id);
  assert.equal(parse(wire).build, "v1.example");
  assert.equal(parse(wire).provider, "fallback-provider");
  assert.equal(parse(wire).head, "");
  assert.equal(parse(wire).base, "");
});

test("OCR preserves the no-supported-files status without inventing a real session", () => {
  const wire = { status: "skipped", message: "No supported files changed.", llm: { model: "example" }, comments: [] };
  assert.equal(parse(wire).status, "skipped");
  assert.equal(parse(wire).id, "skipped-without-session");
  assert.deepEqual(parse(wire), parse({ comments: [], ...wire }));
  assert.equal(validateOcrReport(parse(wire)), true);
  assert.throws(() => parse({ status: "skipped", comments: [] }), /session or run ID/);
  assert.throws(() => parse({ ...wire, comments: [comment] }), /cannot have findings/);
});

test("OCR rejects unrelated JSON, future schemas, scan reports, and conflicting status", () => {
  for (const wire of [[], { version: 1, run: id, findings: [] }, { status: "success", comments: [] },
    { ...envelope(), schema_version: "ocr.review-with-analysis/v2" },
    { ...envelope(), manifest: { ...envelope().manifest, operation: "scan" } },
    { ...envelope(), manifest: { ...envelope().manifest, schema_version: "ocr.run-manifest/v9" } },
    { ...envelope(), status: "complete" }]) assert.throws(() => parse(wire));
  assert.throws(() => parseOcrReport("proof\n{}"), /single OCR/);
  assert.throws(() => parseOcrReport(JSON.stringify(envelope()) + "{}"), /single OCR/);
});

test("OCR never exposes ambiguous or unsafe paths as clickable locations", () => {
  for (const path of ["/etc/example", "../src/a.js", "src/../a.js", "src//a.js", "src\\a.js",
    "C:/src/a.js", "src/.Git/config", "src/.Git /config", "src/.. /outside", ":/src/a.js", "-x.js", "src/x\u202Ey.js", "src/\nname.js"]) {
    const f = parse({ ...envelope(), comments: [{ ...comment, path }] }).findings[0];
    assert.equal(f.path, "", path);
    assert.equal(f.line, null, path);
    assert.equal(f.endLine, null, path);
  }
  const f = parse({ ...envelope(), comments: [{ ...comment, severity: "future", path: b.path,
    start_line: 5, end_line: 4 }] }).findings[0];
  assert.equal(f.severity, "unknown");
  assert.equal(f.path, b.path);
  assert.equal(f.endLine, null);
});

test("OCR bounds raw bytes, findings, displayed strings and validates saved objects", () => {
  assert.throws(() => parseOcrReport("á".repeat(OCR_REPORT_MAX_BYTES / 2 + 1)), /512 KiB/);
  assert.throws(() => parse({ ...envelope(), comments: Array(OCR_REPORT_MAX_FINDINGS + 1).fill(comment) }), /100 comments/);
  const report = parse({ ...envelope(), comments: [{ ...comment, content: "a\u001bb",
    suggestion_code: "👋".repeat(2500) }] });
  assert.equal(report.findings[0].content, "a b");
  assert.ok(report.findings[0].suggestion.length <= 4000);
  assert.ok(report.findings[0].suggestion.endsWith("…"));
  assert.equal(validateOcrReport(report), true);
  for (const bad of [{ ...report, token: "secret" }, { ...report, head: "main" },
    { ...report, findings: [{ ...report.findings[0], line: 0 }] },
    { ...report, coverage: { ...report.coverage, unreviewed: ["../outside"] } }])
    assert.equal(validateOcrReport(bad), false);
});

test("OCR refuses overlapping or missing coverage instead of inflating reviewed counts", () => {
  for (const change of [
    { completed: [a, b] },
    { failed: [] },
    { excluded: [a] },
    { reused: [{ ...b, item_id: "6".repeat(64) }] },
  ]) {
    const wire = envelope();
    Object.assign(wire.manifest.coverage, change);
    assert.throws(() => parse(wire), /coverage/i);
  }
});

test("OCR shows failed manifest exports with the pinned CLI's null comment slice", () => {
  const wire = { ...envelope("failed"), comments: null };
  wire.manifest.coverage.completed = [];
  wire.manifest.coverage.reused = [];
  wire.manifest.coverage.failed = [a, b, c, d];
  wire.manifest.coverage.waived = [];
  const report = parse(wire);
  assert.equal(report.status, "failed");
  assert.equal(report.coverage.reviewed, 0);
  assert.equal(report.coverage.total, 4);
  assert.deepEqual(report.findings, []);
  assert.equal(validateOcrReport(report), true);
  assert.throws(() => parse({ status: "success", session_id: id, comments: null }), /100 comments/);
});
