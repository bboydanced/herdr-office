// Office Review context, local prefill suggestions and restricted agent rules.
// Pure synthetic inputs only: no private sessions, no provider calls.
// Run: node test/office-review-context.test.mjs
import * as C from "../mods/office-files/changes/review-context.js";
import assert from "node:assert/strict";

let passed = 0;
const test = (name, fn) => {
  try { fn(); passed++; console.log(`ok   ${name}`); }
  catch (e) { console.log(`FAIL ${name}\n     ${String(e.stack ?? e).split("\n").slice(0, 8).join("\n     ")}`); process.exitCode = 1; }
};

const repo = "/work/example-repo";

test("sensitive paths are excluded and secret-like lines are redacted before any excerpt", () => {
  for (const p of [".env", ".env.local", "config/.env.production", "certs/site.pem", "keys/id_rsa", "auth.json", "src/secrets/token.txt", ".ssh/config"])
    assert.equal(C.isSensitivePath(p), true, p);
  for (const p of ["src/app.ts", "README.md", "docs/guide.md", "package.json", "tests/app.test.ts"])
    assert.equal(C.isSensitivePath(p), false, p);
  const secret = "const api_key = \"sk-1234567890abcdef\";\nconst display = \"ok\";\n-----BEGIN PRIVATE KEY-----\nMIIabc\n-----END PRIVATE KEY-----\n// https://user:pass@example.com/x\n{\"password\": \"jsonhunter2\"}\n{\"apiKey\": \"camel12345\"}\nDB_PASSWORD=dbhunter2\n'client_secret': 'client12345'\nDATABASE_URL=postgres://user:pass@db/x\nconst description = \"plain text\";";
  const red = C.redactSecrets(secret);
  assert.equal(red.redactions, 10);
  assert.doesNotMatch(red.text, /sk-1234|MIIabc|user:pass|jsonhunter2|camel12345|dbhunter2|client12345|postgres:\/\//);
  assert.match(red.text, /\[redacted secret-like line\]/);
  assert.match(red.text, /const display = "ok"/);
  assert.match(red.text, /const description = "plain text"/);
  assert.equal(C.isSensitiveEntry({ path: "config.ts", oldPath: ".env" }), true, "sensitive rename source");
  assert.equal(C.isSensitiveEntry({ path: ".env", oldPath: "config.ts" }), true);
  assert.equal(C.isSensitiveEntry({ path: "src/a.ts", oldPath: "src/b.ts" }), false);
  const safe = C.safeExcerpt("a\nb\nc\nd", 4);
  assert.equal(safe.truncated, true);
  assert.equal(safe.text.length <= 4, true);
});

test("Claude session parser keeps only visible user/assistant text and detects ambiguity/self/sidechain", () => {
  const lines = [
    JSON.stringify({ type: "user", cwd: repo, sessionId: "s1", message: { role: "user", content: "Export filtered orders as CSV." } }),
    JSON.stringify({ type: "assistant", cwd: repo, sessionId: "s1", message: { role: "assistant", content: [
      { type: "thinking", thinking: "hidden chain of thought" },
      { type: "text", text: "I will inspect the toolbar." },
      { type: "tool_use", name: "Read", input: { path: "src/export.ts" } },
    ] } }),
    JSON.stringify({ type: "user", cwd: repo, sessionId: "s1", message: { role: "user", content: [{ type: "tool_result", content: "secret tool output" }] } }),
    JSON.stringify({ type: "assistant", cwd: repo, sessionId: "s1", message: { role: "assistant", content: [{ type: "text", text: "Summary: exporter wired to filtered search." }] } }),
  ].join("\n");
  const parsed = C.parseClaudeSession(lines);
  assert.equal(parsed.cwd, repo);
  assert.equal(parsed.ambiguous, false);
  assert.equal(parsed.sessionId, "s1");
  assert.equal(parsed.messages.length, 3);
  assert.equal(parsed.messages.some((m) => /hidden chain|secret tool output|tool_use/.test(m.text)), false);
  assert.equal(parsed.self, false);
  const self = C.parseClaudeSession(JSON.stringify({ type: "user", cwd: repo, message: { role: "user", content: `please run ${C.SESSION_MARKER}` } }));
  assert.equal(self.self, true);
  const ambiguous = C.parseClaudeSession([
    JSON.stringify({ type: "user", cwd: repo, message: { role: "user", content: "a" } }),
    JSON.stringify({ type: "user", cwd: "/work/other", message: { role: "user", content: "b" } }),
  ].join("\n"));
  assert.equal(ambiguous.ambiguous, true);
  const side = C.parseClaudeSession(JSON.stringify({ type: "user", cwd: repo, isSidechain: true, message: { role: "user", content: "subagent" } }));
  assert.equal(side.sidechain, true);
  const meta = C.sessionCwdFromMeta(JSON.stringify({ type: "user", cwd: repo, sessionId: "s2", message: { role: "user", content: "Export filtered orders" } }));
  assert.equal(meta.cwd, repo);
});

test("session selection requires the exact repo and task relevance before recency; no global latest", () => {
  const base = { provider: "claude", ambiguous: false, self: false, sidechain: false };
  const candidates = [
    { ...base, sessionId: "unrelated-newest", cwd: repo, mtime: 900, messages: [{ role: "user", text: "Update the billing invoice PDF colors." }] },
    { ...base, sessionId: "relevant-older", cwd: repo, mtime: 100, messages: [{ role: "user", text: "Export filtered orders as CSV and keep the dates." }, { role: "assistant", text: "The exporter in src/export.ts needs a date filter." }] },
    { ...base, sessionId: "other-repo-newest", cwd: "/work/elsewhere", mtime: 999, messages: [{ role: "user", text: "Export filtered orders as CSV src/export.ts" }] },
    { ...base, sessionId: "ambiguous", cwd: repo, ambiguous: true, mtime: 950, messages: [{ role: "user", text: "src/export.ts filtered orders" }] },
    { ...base, sessionId: "self", cwd: repo, self: true, mtime: 990, messages: [{ role: "user", text: "src/export.ts filtered orders CSV" }] },
  ];
  const got = C.selectRelevantSession(candidates, {
    repoRoot: repo, changedPaths: ["src/export.ts"], commitSubjects: ["add filtered orders exporter"], branch: "feature/export",
  });
  assert.equal(got.session?.sessionId, "relevant-older");
  assert.equal(got.session.relevance > 0, true);
  const reasons = got.skipped.map((x) => x.reason).join(" | ");
  assert.match(reasons, /not relevant/);
  assert.match(reasons, /not this exact repository/);
  assert.match(reasons, /missing or ambiguous/);
  assert.match(reasons, /self-generated/);
  const none = C.selectRelevantSession([candidates[0]], { repoRoot: repo, changedPaths: ["src/export.ts"], commitSubjects: ["exporter"], branch: "feature" });
  assert.equal(none.session, null, "unrelated newer session is never selected");
});

test("scope suggestion uses local branch topology without inventing a target", () => {
  const got = C.suggestScope({ branches: ["main", "feature/export"], currentBranch: "feature/export" });
  assert.deepEqual(got.scope, { mode: "branch", base: "main", tip: "feature/export" });
  assert.match(got.provenance[0].detail, /local refs only/);
  assert.equal(C.suggestScope({ branches: ["main"], currentBranch: "main" }).scope, null);
  assert.equal(C.suggestScope({ branches: [], currentBranch: "feature" }).scope, null);
  assert.equal(C.suggestScope({ branches: ["main", "feature"], currentBranch: "HEAD" }).scope, null);
});

const baseContext = () => ({
  repoRoot: repo,
  branchInfo: { branches: ["main", "feature/export"], currentBranch: "feature/export" },
  scope: {
    mode: "branch", branch: "feature/export", baseRef: "main", tipRef: "feature/export",
    compareBaseOid: "aaaaaaa", tipOid: "bbbbbbb", commits: 2,
    files: [
      { path: "mods/office-files/changes/export.ts", status: "M", mark: "M", add: 12, del: 2 },
      { path: "tests/export.test.ts", status: "A", mark: "A", add: 20, del: 0 },
      { path: ".env", status: "A", mark: "A", add: 1, del: 0 },
    ],
  },
  log: { subjects: ["add filtered orders export", "wire toolbar filter"] },
  patches: [{ path: "mods/office-files/changes/export.ts", text: "+const exportFiltered = true;\n+const token = \"sk-1234567890abcdef\";", truncated: false }],
  docs: [
    { path: "README.md", text: "# Example\nUse `npm test` and don't touch secrets.", truncated: false },
    { path: "AGENTS.md", text: "Run `npm test` and `herdr-app check mods/office-files` before finishing.", truncated: false },
  ],
  memory: [{ path: "/home/u/.claude/projects/-work-example-repo/memory/MEMORY.md", label: "memory/MEMORY.md", text: "Project rule: keep filters and hide staff notes.", truncated: false }],
  session: {
    provider: "claude", sessionId: "abc12345", relevance: 12, mtime: 100,
    messages: [
      { role: "user", text: "Export filtered orders as CSV.\nKeep the filters and hide staff notes." },
      { role: "assistant", text: "I changed the toolbar and exporter; tests are not run." },
    ],
  },
  manifests: { packageJson: JSON.stringify({ scripts: { test: "node --test", lint: "eslint .", build: "vite build" } }), makefile: "test:\n\tnode --test\n" },
  omitted: [{ kind: "sensitive", label: "sensitive paths", reason: "1 changed path omitted as secret-like or private" }],
});

test("local suggestions are editable, provenance-labelled and only use observed inputs", () => {
  const result = C.buildLocalSuggestions(baseContext());
  assert.deepEqual(result.scope, { mode: "branch", base: "main", tip: "feature/export" });
  assert.match(result.goal, /Export filtered orders as CSV/);
  assert.equal(result.goalProvenance[0].kind, "session");
  assert.ok(result.criteria.some((c) => /Export filtered orders as CSV/.test(c.text)));
  assert.ok(result.criteria.some((c) => /Keep the filters and hide staff notes/.test(c.text)));
  assert.ok(result.criteria.some((c) => /updated tests cover/i.test(c.text)));
  const commands = result.checks.map((c) => c.command);
  assert.ok(commands.includes("npm test"));
  assert.ok(commands.includes("npm run lint"));
  assert.ok(commands.includes("npm run build"));
  assert.ok(commands.includes("herdr-app check mods/office-files"));
  assert.equal(commands.includes("npm run deploy"), false, "no invented script");
  const testCheck = result.checks.find((c) => c.command === "npm test");
  assert.equal(testCheck.required, true);
  assert.equal(result.checks.find((c) => c.command === "npm run lint").required, false);
  assert.ok(result.checks.every((c) => c.provenance.length > 0));
  assert.ok(result.checks.some((c) => c.provenance.some((p) => p.label === "AGENTS.md")));
  assert.ok(result.omissions.some((o) => o.kind === "sensitive"));
  assert.equal(result.sources.some((s) => s.label === "mods/office-files/changes/export.ts"), true);
  for (const key of ["findings", "evidence", "records", "verdict", "results"]) assert.equal(key in result, false);
  // Local fallback with no session still gives observed commit/path and manifest suggestions.
  const local = C.buildLocalSuggestions({ ...baseContext(), session: null });
  assert.match(local.goal, /add filtered orders export/);
  assert.match(local.goal, /fallback/i);
  assert.match(local.goalProvenance[0].label, /Git commit/);
  assert.ok(local.criteria.some((c) => /change described by/.test(c.text)));
  assert.ok(local.warnings.some((w) => /goal fallback/i.test(w)));
  // Missing inputs are handled gracefully.
  const empty = C.buildLocalSuggestions({});
  assert.equal(empty.goal, "");
  assert.ok(empty.warnings.some((w) => /No goal/.test(w)));
  assert.ok(empty.warnings.some((w) => /No check command/.test(w)));
  // Sensitive changed paths never become criteria or checks.
  const sens = C.buildLocalSuggestions({ scope: { files: [{ path: ".env" }] }, log: { subjects: ["add .env secret"] } });
  assert.equal(sens.criteria.some((c) => /\.env/.test(c.text)), false);
  const renamed = C.buildLocalSuggestions({ scope: { files: [{ path: "notes.txt", oldPath: ".env" }] }, log: { subjects: ["rename .env to notes.txt"] } });
  assert.equal(renamed.goal.includes(".env"), false);
  assert.equal(renamed.criteria.some((c) => /\.env/.test(c.text)), false);
});

test("agent bundle is bounded, redacted, includes provenance and excludes sensitive paths", () => {
  const ctx = baseContext();
  ctx.patches.push({ path: ".env", text: "SECRET=1" });
  ctx.scope.files.push({ path: "notes.txt", oldPath: ".env", status: "R", mark: "R", add: 1, del: 1 });
  ctx.patches.push({ path: "notes.txt", oldPath: ".env", text: "+OLD_SECRET_LEAK" });
  const bundle = C.buildAgentBundle(ctx, { provider: "claude" });
  assert.ok(bundle.prompt.includes(C.SESSION_MARKER));
  assert.ok(bundle.prompt.includes("Return ONLY one JSON object"));
  assert.ok(bundle.prompt.length <= C.LIMITS.maxPromptChars);
  assert.equal(bundle.prompt.includes("sk-1234567890abcdef"), false, "secrets never enter prompt");
  assert.equal(bundle.prompt.includes("SECRET=1"), false, "sensitive patch excluded");
  assert.equal(bundle.data.patches.some((p) => p.path === ".env" || p.oldPath === ".env"), false);
  assert.equal(bundle.data.patches.some((p) => p.path === "notes.txt"), false, "sensitive rename oldPath excludes the patch");
  assert.equal(bundle.data.changedPaths.some((f) => f.path === "notes.txt" || f.oldPath === ".env"), false);
  assert.equal(bundle.prompt.includes("OLD_SECRET_LEAK"), false);
  assert.equal(bundle.data.patches[0].text.includes("sk-1234"), false);
  assert.ok(bundle.sources.some((s) => s.kind === "session"));
  assert.ok(bundle.sources.some((s) => s.kind === "project-memory"));
  assert.ok(bundle.sources.some((s) => s.kind === "doc" && s.label === "AGENTS.md"));
  assert.ok(bundle.data.session.messages.every((m) => m.role === "user" || m.role === "assistant"));
  assert.equal(bundle.data.session.messages.some((m) => /chain of thought|tool_use/.test(m.text)), false);
  assert.ok(bundle.omissions.some((o) => o.kind === "sensitive"));
  // Bounded excerpt marks truncation.
  const big = C.buildAgentBundle({ ...baseContext(), docs: [{ path: "README.md", text: "x".repeat(20000) }] }, { provider: "claude" });
  assert.ok(big.sources.find((s) => s.kind === "doc").truncated);
  assert.ok(big.omissions.some((o) => /bounded/.test(o.reason)));
});

test("synthetic patch entries without oldPath are denied by sensitive scope pairs", () => {
  const ctx = baseContext();
  ctx.scope.files.push({ path: "notes.txt", oldPath: "private/notes.md", status: "R", mark: "R", add: 1, del: 1 });
  ctx.scope.files.push({ path: "README.md", oldPath: "private/README.md", status: "R", mark: "R", add: 1, del: 1 });
  ctx.scope.files.push({ path: ".env", oldPath: "src/config.ts", status: "R", mark: "R", add: 1, del: 1 });
  // Each patch is deliberately incomplete: missing oldPath, a non-scope new
  // name whose oldPath belongs to a sensitive scope pair, and a non-sensitive
  // new name paired with a sensitive scope path.
  ctx.patches.push({ path: "notes.txt", text: "+SYNTHETIC_PATCH_LEAK" });
  ctx.patches.push({ path: "other.txt", oldPath: "src/config.ts", text: "+SYNTHETIC_OLD_SIDE_LEAK" });
  ctx.patches.push({ path: "README.md", text: "+SYNTHETIC_README_LEAK" });
  const summary = C.summarizeSources(ctx);
  assert.ok(summary.some((s) => s.kind === "diff" && s.label === "mods/office-files/changes/export.ts"), "safe patch stays in sources");
  assert.equal(summary.some((s) => s.kind === "diff" && ["notes.txt", "other.txt", "README.md"].includes(s.label)), false);
  const bundle = C.buildAgentBundle(ctx, { provider: "claude" });
  assert.equal(bundle.data.patches.some((p) => ["notes.txt", "other.txt", "README.md"].includes(p.path)), false);
  assert.equal(bundle.prompt.includes("SYNTHETIC_PATCH_LEAK"), false);
  assert.equal(bundle.prompt.includes("SYNTHETIC_OLD_SIDE_LEAK"), false);
  assert.equal(bundle.prompt.includes("SYNTHETIC_README_LEAK"), false);
});

test("agent output validation accepts only editable suggestion fields and never evidence", () => {
  const raw = "```json\n" + JSON.stringify({
    goal: "Export filtered orders as CSV.",
    criteria: ["Keep filters", "Hide staff notes", "Keep filters"],
    checks: [
      { name: "Tests", command: "npm test\n; rm -rf /", required: true },
      { name: "Lint", command: "npm run lint", required: false },
      { name: "Missing", command: 42 },
    ],
    scope: { mode: "branch", base: "main", tip: "feature/export" },
    findings: [{ id: "F1", impact: "blocker", trigger: "invented" }],
    evidence: ["file:src/export.ts"],
    records: ["E1"],
    verdict: "Ready for approval",
    testsPassed: true,
  }) + "\n```";
  const parsed = C.parseAgentSuggestions(raw, { provider: "claude" });
  assert.equal(parsed.ok, true);
  assert.equal(parsed.goal, "Export filtered orders as CSV.");
  assert.deepEqual(parsed.criteria, ["Keep filters", "Hide staff notes"]);
  assert.equal(parsed.checks.length, 2);
  assert.equal(parsed.checks[0].command, "npm test ; rm -rf /", "newlines flattened to one line");
  assert.equal(parsed.checks[0].required, true);
  assert.equal(parsed.checks[1].required, false);
  assert.deepEqual(parsed.scope, { mode: "branch", base: "main", tip: "feature/export" });
  assert.ok(parsed.ignored.includes("findings") && parsed.ignored.includes("evidence") && parsed.ignored.includes("verdict"));
  for (const key of ["findings", "evidence", "records", "verdict", "testsPassed"]) assert.equal(key in parsed, false);
  assert.equal(C.parseAgentSuggestions("not json").ok, false);
  assert.equal(C.parseAgentSuggestions("[]").ok, false);
  assert.equal(C.parseAgentSuggestions(JSON.stringify({ findings: [] })).ok, false);
  assert.equal(C.parseAgentSuggestions(JSON.stringify({ criteria: ["", "x"], checks: [{ name: "", command: "x" }] })).ok, false);
  const badRef = C.parseAgentSuggestions(JSON.stringify({ goal: "g", scope: { mode: "branch", base: "main; rm -rf /", tip: "HEAD" } }));
  assert.equal(badRef.scope, null, "unsafe scope ref rejected");
  const clipped = C.parseAgentSuggestions(JSON.stringify({ goal: "g".repeat(5000), criteria: Array.from({ length: 20 }, (_, i) => `criterion ${i}`), checks: Array.from({ length: 20 }, (_, i) => ({ name: `n${i}`, command: `cmd ${i}` })) }));
  assert.equal(clipped.goal.length <= C.LIMITS.maxAgentGoalChars, true);
  assert.equal(clipped.criteria.length <= C.LIMITS.maxAgentCriteria, true);
  assert.equal(clipped.checks.length <= C.LIMITS.maxAgentChecks, true);
});

test("only installed tool-free adapters are offered with fixed restricted argv", () => {
  const known = [
    { key: "claude", name: "Claude Code", installed: true, run: ["claude", "--dangerously-skip-permissions"] },
    { key: "pi", name: "Pi", installed: true },
    { key: "codex", name: "Codex", installed: true },
    { key: "gemini", name: "Gemini", installed: true },
    { key: "opencode", name: "OpenCode", installed: true },
    { key: "claude", name: "Claude Code", installed: false },
    { key: "unknown", installed: true },
  ];
  const got = C.restrictedAgentsOf(known);
  assert.deepEqual(got.map((a) => a.key), ["claude", "pi"]);
  assert.ok(got[0].argv.includes("--tools") && got[0].argv[got[0].argv.indexOf("--tools") + 1] === "");
  assert.ok(got[0].argv.includes("--strict-mcp-config") && got[0].argv.includes("--no-session-persistence"));
  assert.ok(got[0].argv.includes("--setting-sources"));
  assert.ok(got[1].argv.includes("--no-tools") && got[1].argv.includes("--no-session") && got[1].argv.includes("--no-extensions"));
  assert.ok(got[1].argv.includes("--no-context-files") && got[1].argv.includes("--no-skills") && got[1].argv.includes("--no-mcp"));
  assert.equal(got.some((a) => /codex|gemini|opencode/i.test(a.key)), false);
  assert.deepEqual(C.restrictedAgentsOf(null), []);
  assert.match(C.AGENT_EXEC, /exec "\$\@"/);
  assert.match(C.AGENT_EXEC, /< "\$f"/, "prompt is passed on stdin, not argv");
  assert.doesNotMatch(C.AGENT_EXEC, /\$p/);
});

test("suggestion merging fills untouched fields and preserves user edits", () => {
  const empty = { goal: "", criteria: "", checks: "", scopeMode: "branch", scopeBase: "", scopeTip: "HEAD" };
  const first = C.mergeSuggestionValues(empty, null, {
    goal: "Local goal", criteria: "Local C1", checks: "Tests | npm test",
    scope: { mode: "branch", base: "main", tip: "feature" },
  });
  assert.deepEqual(first.applied, { scope: true, goal: true, criteria: true, checks: true });
  assert.equal(first.values.scopeBase, "main");
  assert.equal(first.values.scopeTip, "feature");
  const edited = { ...first.values, goal: "User edited goal", criteria: "User edited criterion" };
  const second = C.mergeSuggestionValues(edited, first.values, {
    goal: "Agent goal", criteria: "Agent C1", checks: "Tests | npm run test",
    scope: { mode: "branch", base: "master", tip: "feature" },
  });
  assert.equal(second.applied.goal, false);
  assert.equal(second.applied.criteria, false);
  assert.equal(second.applied.checks, true);
  assert.equal(second.applied.scope, true);
  assert.equal(second.values.goal, "User edited goal");
  assert.equal(second.values.checks, "Tests | npm run test");
  assert.equal(second.values.scopeBase, "master");
  assert.deepEqual(second.kept.sort(), ["criteria", "goal"]);
  // A user-selected non-branch scope mode is not overwritten by a branch hint.
  const rangeMode = { goal: "", criteria: "", checks: "", scopeMode: "range", scopeBase: "", scopeTip: "HEAD" };
  const keptMode = C.mergeSuggestionValues(rangeMode, null, { goal: "g", criteria: "", checks: "", scope: { mode: "branch", base: "main", tip: "feature" } });
  assert.equal(keptMode.applied.scope, false);
  assert.equal(keptMode.values.scopeMode, "range");
  assert.deepEqual(keptMode.kept.includes("scope"), true);
});

test("project memory ownership requires exact-repo evidence without conflicts", () => {
  assert.equal(C.projectMemoryAllowed([], repo).allowed, false);
  assert.equal(C.projectMemoryAllowed([{ cwd: repo, ambiguous: false }], repo).allowed, true);
  assert.equal(C.projectMemoryAllowed([{ cwd: repo, ambiguous: false }, { cwd: "/work/other", ambiguous: false }], repo).allowed, false, "slug collision skips memory");
  assert.equal(C.projectMemoryAllowed([{ cwd: repo, ambiguous: false }, { cwd: repo, ambiguous: true }], repo).allowed, false, "ambiguous session skips memory");
  assert.match(C.projectMemoryAllowed([{ cwd: "/work/other", ambiguous: false }], repo).reason, /no session metadata/);
});

console.log(`\n${passed} passed${process.exitCode ? ", some failed" : ""}`);
process.exit(process.exitCode ?? 0);