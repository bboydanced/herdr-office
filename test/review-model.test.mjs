import test from "node:test";
import assert from "node:assert/strict";
import { apply, byteLength, createState, duplicates, overview, parseReport, validateState } from "../mods/office-files/changes/review-model.js";

const head = "a".repeat(40), tip = "b".repeat(40), time = "2026-12-19T00:00:00Z";
const item = { severity: "high", title: "CSV filter", impact: "Exports all rows.", path: "src/csv.js", line: 7 };
const step = (state, type, options = {}) => validateState(apply(state, { type, head, time, ...options }));
const start = (state, id, ids = [], revision = head) => step(state, "start",
  { kind: ids.length ? "recheck" : "review", id, ids, agent: "Claude", head: revision });
const report = (run, findings) => JSON.stringify({ version: 1, run, findings });
const imported = (state, id, items) => step(state, "import", { id, text: report(id, items) });
const pending = start(createState(), "r1");
const pair = imported(pending, "r1", [item, { ...item, title: "Second" }]);
const ids = ["f-1", "f-2"];
const statuses = state => state.findings.map(f => f.status);

test("a single versioned report belongs to one run, with no caller-supplied state", () => {
  const run = pending.runs[0];
  const text = report("r1", [{ ...item, id: "spoof", status: "verified", history: [0] }]);
  const wrapped = "  ```json\n" + text + "\n```  ";
  assert.deepEqual(parseReport(wrapped, run).findings, [item]);
  const saved = step(pending, "import", { id: "r1", text: wrapped });
  assert.equal(saved.findings[0].id, "f-1");
  assert.equal(saved.findings[0].status, "open");
  assert.equal(overview(saved, head), "Needs attention");
  const dismissed = step(saved, "dismiss", { id: "f-1", note: "Intentional" });
  assert.equal(imported(dismissed, "r1", [item]), dismissed);
  assert.throws(() => imported(saved, "r1", []), /different report/);
  for (const bad of [text + text, text + " ok", wrapped + wrapped, "{}", report("r2", []),
    '{"version":1,"run":"r1"}', '{"version":2,"run":"r1","findings":[]}'])
    assert.throws(() => parseReport(bad, run));
  assert.throws(() => imported(step(pending, "cancel", { id: "r1" }), "r1", []));
  assert.throws(() => start(pending, "r1"));
});

test("field errors reject whole batches and report limits use UTF-8 bytes", () => {
  const before = JSON.stringify(pending);
  for (const [key, bad] of Object.entries({
    path: ["/tmp/x", "\\\\host\\x", "C:\\x", "a/../x", "a\\..\\x", "./x", "x\0", "x\n", "x\x7f", "x\u202e", "x\ud800", ""],
    line: [0, -3, 2.2, "4", null], severity: ["urgent"], title: [" ", "x".repeat(161)],
    impact: [4, "x".repeat(2001)], suggestion: ["x".repeat(2001)],
  })) for (const value of bad)
    assert.throws(() => imported(pending, "r1", [item, { ...item, [key]: value }]), new RegExp("Finding 2.*" + key));
  assert.throws(() => imported(pending, "r1", [{ ...item, path: undefined }]), /line/);
  assert.throws(() => imported(pending, "r1", Array(51).fill(item)), /50/);
  assert.equal(byteLength("aé水🪴"), 10);
  const text = report("r1", [{ ...item, title: "水" }]);
  const exact = text + " ".repeat(65536 - Buffer.byteLength(text));
  assert.equal(parseReport(exact, pending.runs[0]).findings.length, 1);
  assert.throws(() => parseReport(exact + " ", pending.runs[0]), /64 KiB/);
  assert.equal(JSON.stringify(pending), before);
});

test("cross-run duplicates require confirmation, and preserve both records", () => {
  const extra = imported(start(pair, "r2"), "r2", [{ ...item, title: " CSV   FILTER " }, { ...item, line: 8 }]);
  assert.deepEqual(duplicates(extra, extra.findings[0]).map(f => f.id), ["f-3"]);
  const linked = step(extra, "link", { id: "f-1", other: "f-3" });
  assert.deepEqual(linked.findings.map(f => f.links), [["f-3"], [], ["f-1"], []]);
  assert.deepEqual(duplicates(linked, linked.findings[0]), []);
  assert.throws(() => step(linked, "link", { id: "f-1", other: "f-3" }));
  assert.equal(linked.runs.length, 2);
});

test("cancelling an outdated recheck restores each previous state and keeps old reports", () => {
  const requested = step(pair, "fix", { ids: ["f-1"], agent: "Pi" });
  const check = start(requested, "v1", ids);
  assert.deepEqual(statuses(check), ["pending", "pending"]);
  assert.throws(() => step(check, "dismiss", { id: "f-1", note: "No" }));
  assert.throws(() => start(check, "v2", ["f-1"]));
  const text = JSON.stringify({ version: 1, run: "v1", verdicts: ids.map(id => ({ id, verdict: "fixed", evidence: "Passed" })) });
  assert.throws(() => step(check, "import", { id: "v1", text, head: tip }), /HEAD changed/);
  const cancelled = step(check, "cancel", { id: "v1", head: tip });
  assert.deepEqual(statuses(cancelled), ["requested", "open"]);
  assert.throws(() => step(cancelled, "import", { id: "v1", text }));
  assert.deepEqual(statuses(step(cancelled, "reopen", { id: "f-1" })), ["open", "open"]);
  assert.deepEqual(statuses(pair), ["open", "open"]);
});

test("only complete rechecks update selected findings, with evidence at the checked revision", () => {
  const check = start(pair, "v1", ids, tip);
  const fixed = { id: "f-1", verdict: "fixed", evidence: "CSV test passed" };
  const open = { id: "f-2", verdict: "still open", evidence: "Reproduced" };
  const submit = (verdicts, state = check) => step(state, "import", { id: "v1", head: tip,
    text: JSON.stringify({ version: 1, run: "v1", verdicts }) });
  for (const bad of [[], [fixed], [fixed, fixed], [fixed, { ...open, id: "f-4" }],
    [fixed, { ...open, evidence: " " }], [fixed, { ...open, verdict: "ok" }]]) assert.throws(() => submit(bad));
  assert.throws(() => imported(check, "v1", []));
  const result = submit([open, fixed]);
  assert.deepEqual(statuses(result), ["verified", "open"]);
  assert.equal(result.findings[0].history[0].head, head);
  assert.equal(result.findings[0].history.at(-1).head, tip);
  assert.equal(result.findings[1].history.at(-1).note, open.evidence);
  assert.equal(submit([fixed, open], result), result);
  assert.throws(() => submit([{ ...fixed, evidence: "replaced" }, open], result), /different/);
  const done = step(result, "dismiss", { id: "f-2", note: "Out of scope", head: tip });
  assert.equal(overview(done, tip), "Reviewed");
  assert.equal(overview(done, "new"), "Pending");
  assert.equal(overview(step(done, "reopen", { id: "f-1" }), tip), "Needs attention");
});

test("a recheck on a new revision cannot cover an older verification of a different finding", () => {
  const verify = (state, run, id, revision) => step(start(state, run, [id], revision), "import", {
    id: run, head: revision,
    text: JSON.stringify({ version: 1, run, verdicts: [{ id, verdict: "fixed", evidence: "Test passed" }] }),
  });
  const first = verify(pair, "v1", "f-1", head);
  const mixed = verify(first, "v2", "f-2", tip);
  assert.deepEqual(statuses(mixed), ["verified", "verified"]);
  assert.equal(overview(mixed, tip), "Pending");
  const fresh = verify(step(mixed, "reopen", { id: "f-1", head: tip }), "v3", "f-1", tip);
  assert.equal(overview(fresh, tip), "Reviewed");
  assert.equal(overview(fresh, head), "Pending");
});

test("empty, historical, pending and manual reports cannot imply a clean result for another revision", () => {
  assert.equal(overview(createState(), head), "Pending");
  const clean = imported(pending, "r1", []);
  assert.equal(overview(clean, head), "Reviewed");
  assert.equal(overview(start(clean, "r2"), head), "Pending");
  const old = step(pending, "import", { id: "r1", text: report("r1", []), head: tip });
  assert.equal(overview(old, tip), "Pending");
  const manual = step(createState(), "manual", { finding: item });
  assert.throws(() => step(manual, "dismiss", { id: "f-1", note: "" }));
  assert.equal(overview(step(manual, "dismiss", { id: "f-1", note: "Intentional" }), head), "Pending");
});

test("stored histories reject broken references, forged transitions and unsafe data", () => {
  const clean = start(pair, "v1", ["f-1"]);
  for (const corrupt of [
    s => s.runs.pop(), s => s.runs.push(s.runs[0]), s => s.findings.pop(), s => s.runs[1].status = "imported",
    s => s.findings[0].path = "../outside", s => s.findings[0].history[1].previous = "verified",
    s => s.findings[1].status = "verified", s => s.findings[1].links.push("f-1"),
    s => delete s.findings[0].status, s => s.runs[0].status = null, s => s.findings[0].history = null,
    s => s.findings[0].history[1] = null, s => s.findings[0].status = ["pending"],
  ]) {
    const state = structuredClone(clean);
    corrupt(state);
    assert.throws(() => validateState(state));
  }
});
