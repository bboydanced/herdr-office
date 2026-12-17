// Office Review's pure logic against Git output shapes and report rules.
// Run: node test/office-review.test.mjs
import * as R from "../mods/office-files/changes/review.js";
import * as G from "../mods/office-files/changes/git.js";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, mkdirSync, chmodSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

let passed = 0;
const test = (name, fn) => {
  try { fn(); passed++; console.log(`ok   ${name}`); }
  catch (e) { console.log(`FAIL ${name}\n     ${String(e.stack ?? e).split("\n").slice(0, 5).join("\n     ")}`); process.exitCode = 1; }
};

const env = { ...process.env, GIT_AUTHOR_NAME: "T", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "T", GIT_COMMITTER_EMAIL: "t@t", GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };
const base = mkdtempSync(join(tmpdir(), "herdr-office-review-"));
const repo = join(base, "repo");
mkdirSync(repo);
const git = (...a) => execFileSync("git", a, { cwd: repo, env, encoding: "utf8" });
const run = (cwd, ...a) => spawnSync("git", a, { cwd, env, encoding: "utf8" });
git("init", "-q", "-b", "main");
mkdirSync(join(repo, "src/ui"), { recursive: true });
mkdirSync(join(repo, "tests"), { recursive: true });
writeFileSync(join(repo, "src/app.ts"), "one\ntwo\nthree\nfour\n");
writeFileSync(join(repo, "src/ui/list.ts"), "x\n");
writeFileSync(join(repo, "tests/app.test.ts"), "test\n");
writeFileSync(join(repo, "deleted.txt"), "gone\n");
git("add", "."); git("commit", "-qm", "init");
const baseOid = git("rev-parse", "HEAD").trim();
writeFileSync(join(repo, "src/app.ts"), "one\nTWO\nthree\nfour\nfive\n");
git("mv", "src/ui/list.ts", "src/ui/items.ts");
writeFileSync(join(repo, "tests/app.test.ts"), "test changed\n");
mkdirSync(join(repo, "assets"));
writeFileSync(join(repo, "assets/logo.bin"), Buffer.from([0, 1, 2, 3]));
rmSync(join(repo, "deleted.txt"));
git("add", "-A");
git("commit", "-qm", "change");
const tipOid = git("rev-parse", "HEAD").trim();

const status = () => G.parseStatus(run(repo, ...G.READ, ...G.STATUS).stdout);
const nsOut = git("diff", "--name-status", "-z", "--find-renames", baseOid, tipOid);
const numOut = git("diff", "--numstat", "-z", "--find-renames", baseOid, tipOid);
const rawOut = git("diff", "--raw", "-z", "--find-renames", "--no-abbrev", baseOid, tipOid);
const files = R.buildChangedFiles({ nameStatus: nsOut, numstat: numOut, raw: rawOut });

test("diff metadata includes additions, deletions, renames, modes and binary paths", () => {
  const by = Object.fromEntries(files.map((f) => [f.path, f]));
  assert.equal(by["src/app.ts"].add, 2);
  assert.equal(by["src/app.ts"].del, 1);
  assert.equal(by["src/ui/items.ts"].mark, "R");
  assert.equal(by["src/ui/items.ts"].oldPath, "src/ui/list.ts");
  assert.equal(by["assets/logo.bin"].binary, true);
  assert.equal(by["assets/logo.bin"].mark, "A");
  assert.equal(by["deleted.txt"].mark, "D");
  assert.equal(by["deleted.txt"].status, "D");
  assert.equal(files.length, new Set(files.map((f) => f.path)).size, "each changed path counted once");
  assert.ok(R.groupChangedFiles(files).some((g) => g.name === "Tests"));
});

test("coverage gaps name binary, large, submodule, unreadable and omitted paths", () => {
  const list = [
    { path: "a", binary: true, add: 0, del: 0 },
    { path: "b", add: 5000, del: 1 },
    { path: "c", submodule: true, add: 1, del: 1 },
    { path: "d", add: 1, del: 0, unreadable: "permission denied" },
    { path: "e", add: 1, del: 0 },
  ];
  const gaps = R.coverageGaps(list, { maxLines: 4000, maxFiles: 4 });
  assert.deepEqual(gaps.map((g) => g.kind), ["binary", "large", "submodule", "unreadable", "omitted"]);
  assert.equal(list[0].coverage, "binary");
  assert.equal(list[1].coverage, "large");
  assert.ok(gaps.every((g) => g.followUp));
});

test("task inputs parse criteria and required/optional checks with stable IDs", () => {
  const criteria = R.parseCriteriaLines("Filter is kept\n\nStaff notes are hidden\n");
  assert.deepEqual(criteria.map((c) => c.id), ["C1", "C2"]);
  const parsed = R.parseCheckLines("Unit tests | npm test\noptional: Lint | npm run lint\nbad line\n | x\nName |");
  assert.equal(parsed.checks.length, 2);
  assert.deepEqual(parsed.checks[0], { id: "K1", name: "Unit tests", command: "npm test", required: true });
  assert.equal(parsed.checks[1].required, false);
  assert.equal(parsed.errors.length, 3);
});

test("Diff args for a review use exact immutable endpoints and preserve live diff behavior", () => {
  const args = G.diffArgs({ area: "review", base: baseOid, tip: tipOid, path: "src/app.ts" }, true);
  assert.deepEqual(args[0].slice(0, 4), ["--literal-pathspecs", "diff", "--no-ext-diff", "--no-textconv"]);
  assert.ok(args[0].includes(baseOid) && args[0].includes(tipOid));
  assert.deepEqual(args[0].slice(-2), ["--", "src/app.ts"]);
  const renamed = G.diffArgs({ area: "review", base: baseOid, tip: tipOid, path: "src/ui/items.ts", oldPath: "src/ui/list.ts" }, true);
  assert.deepEqual(renamed[0].slice(-3), ["--", "src/ui/list.ts", "src/ui/items.ts"]);
  assert.throws(() => G.diffArgs({ area: "review", base: baseOid, tip: tipOid }, true), /Reopen/);
  assert.deepEqual(G.diffArgs({ area: "file", path: "src/app.ts" }, true)[0].slice(0, 2), ["diff", "HEAD"]);
});

test("review patches keep glob and magic filenames literal", () => {
  const r = join(base, "literal");
  mkdirSync(r);
  const g = (...a) => execFileSync("git", a, { cwd: r, env, encoding: "utf8" });
  g("init", "-q", "-b", "main");
  for (const name of ["a1.txt", "a[1].txt", ":(top)magic.txt"]) writeFileSync(join(r, name), "base\n");
  g("add", "."); g("commit", "-qm", "init");
  const b = g("rev-parse", "HEAD").trim();
  for (const name of ["a1.txt", "a[1].txt", ":(top)magic.txt"]) writeFileSync(join(r, name), "changed\n");
  g("commit", "-qam", "change");
  const t = g("rev-parse", "HEAD").trim();
  assert.equal(R.patchArgs(b, t, "a[1].txt")[0], "--literal-pathspecs");
  assert.equal(G.diffArgs({ area: "review", base: b, tip: t, path: "a[1].txt" }, true)[0][0], "--literal-pathspecs");
  for (const args of [
    [...R.READ, ...R.patchArgs(b, t, "a[1].txt")],
    [...G.READ, ...G.diffArgs({ area: "review", base: b, tip: t, path: "a[1].txt" }, true)[0]],
  ]) {
    const out = spawnSync("git", args, { cwd: r, env, encoding: "utf8" });
    assert.equal(out.status, 0, out.stderr);
    assert.match(out.stdout, /a\[1\]\.txt/);
    assert.doesNotMatch(out.stdout, /a1\.txt/, "glob sibling must not leak into the file diff");
  }
  const magic = spawnSync("git", [...R.READ, ...R.patchArgs(b, t, ":(top)magic.txt")], { cwd: r, env, encoding: "utf8" });
  assert.equal(magic.status, 0, magic.stderr);
  assert.match(magic.stdout, /changed/);
  assert.doesNotMatch(magic.stdout, /a\[1\]\.txt|a1\.txt/);
});

test("locations validate paths, sides and line ranges; stale excerpts need rechecking", () => {
  const newText = git("show", `${tipOid}:src/app.ts`);
  const valid = R.makeLocation({ path: "src/app.ts", side: "new", lines: "2-3" }, files, newText, { worktree: repo, revision: tipOid });
  assert.equal(valid.error, null);
  assert.equal(valid.location.start, 2);
  assert.equal(valid.location.end, 3);
  assert.equal(valid.location.revision, tipOid);
  assert.ok(valid.location.excerptFingerprint);
  const missing = R.makeLocation({ path: "nope.ts", side: "new", lines: "1" }, files, newText, { revision: tipOid });
  assert.match(missing.error, /not in the reviewed change/);
  const tooHigh = R.makeLocation({ path: "src/app.ts", side: "new", lines: "2-99" }, files, newText, { revision: tipOid });
  assert.match(tooHigh.error, /outside/);
  const addedOld = R.makeLocation({ path: "assets/logo.bin", side: "old" }, files, null, { revision: baseOid });
  assert.match(addedOld.error, /new; the old side/);
  const binaryLines = R.makeLocation({ path: "assets/logo.bin", side: "new", lines: "1" }, files, newText, { revision: tipOid });
  assert.match(binaryLines.error, /no text lines/);
  const fileLevel = R.makeLocation({ path: "src/app.ts", side: "new" }, files, null, { revision: tipOid });
  assert.equal(fileLevel.error, null);
  assert.equal(fileLevel.location.start, null);
  // Moved line with same path: old excerpt no longer matches at a later revision.
  const moved = R.locationMatches(valid.location, "one\nTWO\nchanged\nfour\nfive\n");
  assert.equal(moved.ok, false);
  assert.match(moved.reason, /changed or moved/);
  assert.equal(R.locationMatches(valid.location, newText).ok, true);
});

test("evidence validation rejects unknown IDs, invented paths, self-citations and untrusted claims", () => {
  const task = { ...R.createTask(), goal: "Export CSV", criteria: [{ id: "C1", text: "Download CSV" }], checks: [{ id: "K1", name: "Unit", command: "true", required: true }] };
  const scope = { mode: "range", worktree: repo, machine: null, compareBaseOid: baseOid, tipOid, baseRef: baseOid, tipRef: tipOid, baseRefOid: baseOid, tipRefOid: tipOid, exclusions: [], committedOnly: false };
  const run = { id: "R1", task, scope, files, gaps: [], checklist: [], findings: [], taskFingerprint: R.taskFingerprint(task) };
  const goodRecord = { id: "E1", checkId: "K1", source: "files-execution", machine: null, worktree: repo, revision: tipOid, cleanBefore: true, cleanAfter: true, headBefore: tipOid, headAfter: tipOid, result: "passed", exitCode: 0, startedAt: 1, endedAt: 2, log: "ok" };
  const claim = { ...goodRecord, id: "E2", source: "reviewer-claim" };
  assert.equal(R.recordBinding(goodRecord, run).valid, true);
  assert.equal(R.recordBinding(claim, run).valid, false);
  assert.match(R.recordBinding({ ...goodRecord, revision: baseOid }, run).reason, /instead of/);
  assert.match(R.recordBinding({ ...goodRecord, cleanBefore: false }, run).reason, /unrecorded local edits/);
  assert.match(R.recordBinding({ ...goodRecord, cleanAfter: false }, run).reason, /changed while/);
  assert.match(R.recordBinding({ ...goodRecord, worktree: "/elsewhere" }, run).reason, /worktree/);
  assert.equal(R.directEvidence(run, [goodRecord, claim], "file:src/app.ts, check:K1, record:E1").valid.length, 3);
  const bad = R.directEvidence(run, [goodRecord, claim], "F9, file:nope.ts, check:K9, record:E2, nonsense");
  assert.equal(bad.valid.length, 0);
  assert.equal(bad.invalid.length, 5);
  const self = R.directEvidence(run, [goodRecord], "F1", { selfId: "F1" });
  assert.equal(self.valid.length, 0);
  assert.match(self.invalid[0].reason, /itself/);
});

const makeRun = ({ criteria = [{ id: "C1", text: "Skip staff notes" }], checks = [{ id: "K1", name: "Unit tests", command: "true", required: true }], goal = "Export filtered orders as CSV", findings = [], checklist = null, gaps = [], scopeExtra = {}, outdated = null } = {}) => {
  const task = { ...R.createTask(), goal, criteria, checks };
  const scope = {
    mode: "range", worktree: repo, machine: null, baseRef: baseOid, tipRef: tipOid,
    baseRefOid: baseOid, tipRefOid: tipOid, compareBaseOid: baseOid, tipOid, exclusions: [], committedOnly: false, ...scopeExtra,
  };
  const run = {
    id: "R1", previousRun: null, reviewer: "human", time: 1, task, taskFingerprint: R.taskFingerprint(task), scope, files, gaps,
    checklist: checklist ?? criteria.map((c) => ({ id: c.id, status: "unknown", rationale: "", evidence: "" })),
    findings,
    decision: null, outdated,
  };
  return run;
};

const record = (overrides = {}) => ({
  id: "E1", checkId: "K1", name: "Unit tests", command: "true", required: true, source: "files-execution",
  machine: null, worktree: repo, revision: tipOid, headBefore: tipOid, headAfter: tipOid,
  cleanBefore: true, cleanAfter: true, result: "passed", exitCode: 0, startedAt: 1, endedAt: 2, log: "ok", logRef: "record:E1", ...overrides,
});

test("missing goal or criteria cannot produce a successful verdict or acceptance", () => {
  for (const run of [makeRun({ goal: "" }), makeRun({ criteria: [], checklist: [] })]) {
    const report = R.evaluateReport(run, [record()]);
    assert.equal(report.verdict, "Incomplete");
    assert.equal(report.canAccept, false);
    assert.ok(report.gaps.some((g) => /Missing goal|No acceptance criteria/.test(g.message)));
  }
});

test("Ready for approval requires every criterion met with evidence and required checks passed", () => {
  const run = makeRun({ checklist: [{ id: "C1", status: "met", rationale: "Toolbar test", evidence: "file:src/app.ts, check:K1" }] });
  const ready = R.evaluateReport(run, [record()]);
  assert.equal(ready.verdict, "Ready for approval");
  assert.equal(ready.canAccept, true);
  assert.equal(ready.checks[0].status, "passed");
  const noEvidence = R.evaluateReport(makeRun({ checklist: [{ id: "C1", status: "met", rationale: "", evidence: "" }] }), [record()]);
  assert.equal(noEvidence.verdict, "Incomplete");
  const unknownEvidence = R.evaluateReport(makeRun({ checklist: [{ id: "C1", status: "met", evidence: "file:nope.ts, F7" }] }), [record()]);
  assert.equal(unknownEvidence.verdict, "Incomplete");
  assert.ok(unknownEvidence.validationErrors.length >= 2);
  assert.equal(unknownEvidence.criteria[0].status, "unknown");
});

test("unmet criterion with a finding, blocked finding or failed required check requests changes", () => {
  const loc = R.makeLocation({ path: "src/app.ts", side: "new", lines: "2" }, files, git("show", `${tipOid}:src/app.ts`), { worktree: repo, revision: tipOid }).location;
  const finding = R.makeFinding({ id: "F1", impact: "major", trigger: "Date range selected", expected: "Only selected dates", observed: "All orders exported", suggestedCheck: "Filtered export test", locations: [loc] });
  const unmet = R.evaluateReport(makeRun({
    checklist: [{ id: "C1", status: "unmet", evidence: "F1" }], findings: [finding],
  }), [record()]);
  assert.equal(unmet.verdict, "Changes requested");
  assert.equal(unmet.blockers[0].kind, "criterion");
  assert.equal(unmet.canAccept, false);

  const blocked = R.evaluateReport(makeRun({
    findings: [{ ...finding, impact: "blocker" }],
    checklist: [{ id: "C1", status: "met", evidence: "file:src/app.ts" }],
  }), [record()]);
  assert.equal(blocked.verdict, "Changes requested");
  assert.equal(blocked.blockers[0].kind, "finding");

  const failedCheck = R.evaluateReport(makeRun({ checklist: [{ id: "C1", status: "met", evidence: "file:src/app.ts" }] }), [record({ result: "failed", exitCode: 1 })]);
  assert.equal(failedCheck.verdict, "Changes requested");
  assert.equal(failedCheck.blockers[0].kind, "check");
});

test("unknown, not run, outdated or untrusted required checks are incomplete; suggestions stay visible", () => {
  const run = makeRun({
    checklist: [{ id: "C1", status: "met", evidence: "file:src/app.ts" }],
    findings: [R.makeFinding({ id: "F1", impact: "suggestion", trigger: "Name could be clearer", observed: "x", locations: [R.makeLocation({ path: "src/app.ts", side: "new" }, files, null, { revision: tipOid }).location] })],
  });
  const base = R.evaluateReport(run, []);
  assert.equal(base.verdict, "Incomplete", "no trusted execution record");
  assert.equal(base.checks[0].status, "not-run");
  assert.match(base.mainRisk, /Required check/);
  const outdated = R.evaluateReport(run, [record({ revision: baseOid })]);
  assert.equal(outdated.verdict, "Incomplete");
  assert.equal(outdated.checks[0].status, "outdated");
  assert.match(outdated.checks[0].message, /Outdated/);
  const dirty = R.evaluateReport(run, [record({ cleanBefore: false })]);
  assert.equal(dirty.checks[0].status, "unknown");
  const claim = R.evaluateReport(run, [record({ source: "reviewer-claim" })]);
  assert.equal(claim.checks[0].status, "unknown");
  const passed = R.evaluateReport(run, [record()]);
  assert.equal(passed.verdict, "Ready for approval");
  assert.equal(passed.findings[0].impact, "suggestion", "suggestion remains visible");
  const unavailable = R.evaluateReport(run, [record({ result: "unavailable", exitCode: null, reason: "timed out" })]);
  assert.equal(unavailable.checks[0].status, "unavailable");
  assert.equal(unavailable.verdict, "Incomplete", "timeout cannot produce a pass");
});

test("resolved findings need supporting evidence, dismissed need a reason, and coverage gaps keep it incomplete", () => {
  const loc = R.makeLocation({ path: "src/app.ts", side: "new", lines: "2" }, files, git("show", `${tipOid}:src/app.ts`), { worktree: repo, revision: tipOid }).location;
  const baseFinding = R.makeFinding({ id: "F1", impact: "blocker", trigger: "x", observed: "y", locations: [loc] });
  const unresolved = R.evaluateReport(makeRun({
    checklist: [{ id: "C1", status: "met", evidence: "file:src/app.ts" }],
    findings: [{ ...baseFinding, status: "resolved" }],
  }), [record()]);
  assert.equal(unresolved.findings[0].effectiveStatus, "open", "resolved without evidence stays open");
  assert.equal(unresolved.verdict, "Changes requested");
  const resolved = R.evaluateReport(makeRun({
    checklist: [{ id: "C1", status: "met", evidence: "file:src/app.ts" }],
    findings: [{ ...baseFinding, status: "resolved", resolution: { evidence: ["file:src/app.ts"], at: 1 } }],
  }), [record()]);
  assert.equal(resolved.findings[0].effectiveStatus, "resolved");
  assert.equal(resolved.verdict, "Ready for approval");
  const dismissed = R.evaluateReport(makeRun({
    checklist: [{ id: "C1", status: "met", evidence: "file:src/app.ts" }],
    findings: [{ ...baseFinding, status: "dismissed", dismissalReason: "Out of scope for this request" }],
  }), [record()]);
  assert.equal(dismissed.findings[0].effectiveStatus, "dismissed");
  assert.equal(dismissed.verdict, "Ready for approval");
  const dismissedNoReason = R.evaluateReport(makeRun({
    checklist: [{ id: "C1", status: "met", evidence: "file:src/app.ts" }],
    findings: [{ ...baseFinding, status: "dismissed" }],
  }), [record()]);
  assert.equal(dismissedNoReason.findings[0].effectiveStatus, "open");
  assert.equal(dismissedNoReason.verdict, "Changes requested");
  const gap = R.evaluateReport(makeRun({
    checklist: [{ id: "C1", status: "met", evidence: "file:src/app.ts" }],
    gaps: [{ kind: "binary", path: "assets/logo.bin", message: "Binary", followUp: "Open it" }],
  }), [record()]);
  assert.equal(gap.verdict, "Incomplete");
  assert.equal(gap.coverage.complete, false);
});

test("outdated overrides the verdict and preserves the historical result", () => {
  const run = makeRun({
    checklist: [{ id: "C1", status: "met", evidence: "file:src/app.ts" }],
    outdated: { reasons: ["Tip ref feature moved."], at: 5, previousVerdict: "Ready for approval" },
  });
  const report = R.evaluateReport(run, [record()]);
  assert.equal(report.verdict, "Outdated");
  assert.equal(report.historicalVerdict, "Ready for approval");
  assert.equal(report.canAccept, false);
  assert.match(report.mainRisk, /Tip ref feature moved/);
});

test("freshness notices task changes, moved refs, worktree edits and missing evidence, not focus changes", () => {
  const run = makeRun();
  run.taskFingerprint = R.taskFingerprint(run.task);
  run.worktreeState = { headOid: tipOid, statusFingerprint: "aaa" };
  run.checklist = [{ id: "C1", status: "met", evidence: "record:E1" }];
  const current = {
    task: run.task,
    refs: { baseRefOid: baseOid, tipRefOid: tipOid },
    worktree: { headOid: tipOid, statusFingerprint: "aaa" },
    records: [record()],
  };
  assert.deepEqual(R.outdatedReasons(run, current), []);
  assert.match(R.outdatedReasons(run, { ...current, task: { ...run.task, goal: "Changed" } })[0], /Task goal/);
  assert.match(R.outdatedReasons(run, { ...current, refs: { baseRefOid: baseOid, tipRefOid: baseOid } })[0], /Tip ref/);
  assert.match(R.outdatedReasons(run, { ...current, worktree: { headOid: tipOid, statusFingerprint: "bbb" } })[0], /Worktree content/);
  assert.match(R.outdatedReasons(run, { ...current, records: [] })[0], /Trusted evidence/);
});

test("the open-finding ledger carries findings and dismissal reasons across reruns", () => {
  const loc = R.makeLocation({ path: "src/app.ts", side: "new", lines: "2" }, files, git("show", `${tipOid}:src/app.ts`), { worktree: repo, revision: tipOid }).location;
  const f1 = R.makeFinding({ id: "F1", impact: "blocker", trigger: "t", observed: "o", locations: [loc] });
  const f2 = R.makeFinding({ id: "F2", impact: "minor", trigger: "old", observed: "o", locations: [loc] });
  const run1 = makeRun({ findings: [f1, { ...f2, status: "dismissed", dismissalReason: "Won't change" }] });
  let ledger = R.syncLedger([], run1, [record()]);
  assert.deepEqual(ledger.map((f) => [f.id, f.status]), [["F1", "open"], ["F2", "dismissed"]]);
  // R2 omits both findings: carry must keep them open/dismissed.
  const task2 = { ...R.createTask(), goal: "Export filtered orders as CSV", criteria: [{ id: "C1", text: "Skip staff notes" }], checks: [{ id: "K1", name: "Unit tests", command: "true", required: true }] };
  const run2 = {
    ...makeRun({ findings: [] }), id: "R2", previousRun: "R1", task: task2, taskFingerprint: R.taskFingerprint(task2),
    findings: R.carryFindings(ledger, "R1"), checklist: [{ id: "C1", status: "met", evidence: "file:src/app.ts" }],
  };
  assert.equal(run2.findings.length, 2);
  assert.equal(run2.findings.find((f) => f.id === "F2").dismissalReason, "Won't change");
  assert.equal(R.evaluateReport(run2, [record()]).verdict, "Changes requested", "omission never closes F1");
  // R3: F1 resolved with evidence leaves the ledger; F2 still carried after R1 leaves the two-report window.
  const run3 = {
    ...makeRun({ findings: [] }), id: "R3", previousRun: "R2", task: task2, taskFingerprint: R.taskFingerprint(task2),
    findings: R.carryFindings(R.syncLedger(ledger, { ...run2, findings: [...run2.findings.map((f) => f.id === "F1" ? { ...f, status: "resolved", resolution: { evidence: ["file:src/app.ts"], at: 3 } } : f)] }, [record()]), "R2"),
    checklist: [{ id: "C1", status: "met", evidence: "file:src/app.ts" }],
  };
  assert.deepEqual(run3.findings.map((f) => [f.id, f.status]), [["F2", "dismissed"]]);
  assert.equal(R.evaluateReport(run3, [record()]).verdict, "Ready for approval");
  // A blocker with no verified evidence cannot request changes by itself.
  const unsupported = R.evaluateReport(makeRun({
    checklist: [{ id: "C1", status: "met", evidence: "file:src/app.ts" }],
    findings: [{ ...R.makeFinding({ id: "F1", impact: "blocker", trigger: "t", observed: "o" }), status: "open" }],
  }), [record()]);
  assert.equal(unsupported.verdict, "Incomplete");
});

test("feedback draft groups, sorts and warns about stale anchors", () => {
  const locA = R.makeLocation({ path: "src/app.ts", side: "new", lines: "2" }, files, git("show", `${tipOid}:src/app.ts`), { worktree: repo, revision: tipOid }).location;
  const locB = R.makeLocation({ path: "tests/app.test.ts", side: "new", lines: "1" }, files, git("show", `${tipOid}:tests/app.test.ts`), { worktree: repo, revision: tipOid }).location;
  const f2 = R.makeFinding({ id: "F2", impact: "major", trigger: "Test misses filter", expected: "Filter tested", observed: "No assertion", suggestedCheck: "npm test", locations: [locB], evidence: ["file:tests/app.test.ts"] });
  const f1 = R.makeFinding({ id: "F1", impact: "blocker", trigger: "Date ignored", expected: "Date filtered", observed: "All dates", suggestedCheck: "Two orders straddling cutoff", locations: [{ ...locA, needsRecheck: true, anchorReason: "Line content changed or moved" }], evidence: ["file:src/app.ts"] });
  const run = makeRun({
    findings: [f2, f1],
    checklist: [{ id: "C1", status: "unmet", rationale: "F1", evidence: "F1" }],
  });
  run.findings[0].carriedFrom = "R1";
  const draft = R.buildFeedbackDraft(run, ["F1", "F2"], { recipient: "Team" });
  assert.match(draft, /^Review feedback/);
  assert.match(draft, /Goal: Export filtered orders as CSV/);
  assert.match(draft, /Recipient: Team/);
  assert.ok(draft.indexOf("src/app.ts") < draft.indexOf("tests/app.test.ts"), "sorted by file");
  assert.match(draft, /Warning: location anchor needs rechecking/);
  assert.match(draft, /Related criteria: C1 Skip staff notes/);
  assert.match(draft, /Check to rerun: Two orders straddling cutoff/);
  assert.match(draft, /carried from R1/);
  assert.equal(R.buildFeedbackDraft(run, []), "");
});

test("rechecking carried findings flags moved lines instead of attaching to new code", () => {
  const oldText = "keep\nchanged\n";
  const loc = R.makeLocation({ path: "src/app.ts", side: "new", lines: "2-2" }, files, oldText, { worktree: repo, revision: tipOid }).location;
  const finding = R.makeFinding({ id: "F1", impact: "blocker", trigger: "t", observed: "o", locations: [loc] });
  const same = R.recheckFindings([finding], () => ({ text: oldText, inFiles: true, revision: "rev2", revisionPath: "src/app.ts" }));
  assert.equal(same[0].locations[0].needsRecheck, false);
  assert.equal(same[0].locations[0].revision, "rev2");
  const moved = R.recheckFindings([finding], () => ({ text: "changed\nkeep\n", inFiles: true, revision: "rev2", revisionPath: "src/app.ts" }));
  assert.equal(moved[0].locations[0].needsRecheck, true);
  assert.match(moved[0].anchorReason, /changed or moved/);
  const gone = R.recheckFindings([finding], () => ({ text: null, inFiles: false, revision: "rev2", revisionPath: "src/app.ts" }));
  assert.equal(gone[0].locations[0].needsRecheck, true);
  assert.match(gone[0].locations[0].anchorReason, /not in this review/);
});

rmSync(base, { recursive: true, force: true });
console.log(`\n${passed} passed${process.exitCode ? ", some failed" : ""}`);
process.exit(process.exitCode ?? 0);