import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { apply, createState } from "../mods/office-files/changes/review-model.js";

const path = new URL("../mods/office-files/changes/review-github.js", import.meta.url);
const source = readFileSync(path, "utf8")
  .replace('import { exec } from "herdr";', "const exec = (...args) => globalThis.reviewExec(...args);")
  .replace("./review-model.js", new URL("./review-model.js", path).href);
const { fetchComments } = await import("data:text/javascript;base64," + Buffer.from(source).toString("base64"));

const root = "/tmp/a project", head = "9".repeat(40);
const pr = { id: "PR_a", number: 7, state: "OPEN", headRefName: "main", headRefOid: head };
const page = (nodes, endCursor = null) => ({ nodes, pageInfo: { hasNextPage: !!endCursor, endCursor } });
const comment = { id: "C1", state: "SUBMITTED", outdated: false, isMinimized: false, body: "Check this\n$(nothing)", author: { login: "ali" } };
const thread = { id: "T1", path: "src/a.js", line: 2, diffSide: "RIGHT", isResolved: false, isOutdated: false, comments: page([comment]) };
const result = (nodes, after) => ({ data: { node: { ...pr, reviewThreads: page(nodes, after) } } });

function mock(...responses) {
  const calls = [];
  globalThis.reviewExec = async (cmd, args, options) => {
    calls.push({ cmd, args, options });
    const reply = responses.shift();
    if (!reply) throw new Error("unexpected");
    return reply.code ? reply : { code: 0, stdout: JSON.stringify(reply) };
  };
  return calls;
}

test("sync follows both cursors, keeps submitted current comments once, and never runs comment text", async () => {
  const comments = [comment, comment, { ...comment, id: "x", state: "PENDING" },
    { ...comment, id: "y", isMinimized: true }, { ...comment, id: "z", outdated: true }];
  const calls = mock(pr, result([{ ...thread, comments: page(comments, "a") }], "b"),
    { data: { node: { ...thread, pullRequest: pr, comments: page([{ ...comment, id: "C2" }]) } } },
    result([{ ...thread, isResolved: true }, { ...thread, isOutdated: true },
      { ...thread, diffSide: "LEFT", comments: page([{ ...comment, id: "C3" }]) }]));
  const { id, agent, text, number } = await fetchComments(root, head, createState(), "main");
  assert.match(id, /^gh-7-/);
  assert.equal(agent, "GitHub PR #7");
  assert.equal(number, 7);
  const { findings } = JSON.parse(text);
  assert.equal(findings.length, 3);
  assert.deepEqual(findings[0], { severity: "medium", title: "@ali · Check this", impact: "[GitHub C1]\n" + comment.body, path: thread.path, line: 2 });
  assert.equal(findings[2].line, undefined);
  assert.equal(calls.length, 4);
  assert.ok(calls[2].args.includes("reply=a"));
  assert.ok(calls[3].args.includes("cursor=b"));
  for (const { cmd, args, options } of calls) {
    assert.equal(cmd, "gh");
    assert.equal(options.cwd, root);
    assert.equal(options.on, null);
    assert.doesNotMatch(args.join(" "), /mutation|nothing/);
  }
  const meta = { id, head, time: new Date().toISOString() };
  const awaiting = apply(createState(), { ...meta, type: "start", kind: "review", agent });
  const imported = apply(awaiting, { ...meta, type: "import", text });
  mock(pr, result([thread]));
  await assert.rejects(fetchComments(root, head, imported, "main"), /No new/);
});

test("wrong PR, moved HEAD, resolved threads, partial data and errors never yield a clean report", async () => {
  for (const [response, reason] of [
    [[{ ...pr, headRefName: "other" }], /HEAD/],
    [[{ ...pr, state: "MERGED" }], /HEAD/],
    [[pr, { data: { node: { ...pr, headRefOid: "b" } } }], /HEAD/],
    [[pr, result([{ ...thread, isResolved: true, comments: page([comment]) }])], /No new/],
    [[pr, result([thread], "cursor"), { data: { node: { ...pr, id: "PR_b" } } }], /HEAD/],
    [[pr, result([{ ...thread, path: "../evil" }])], /relative/],
    [[pr, { ...result([thread]), errors: [{}] }], /incomplete/],
    [[{ code: 1, stderr: "never show me" }], /GitHub CLI/],
  ]) {
    mock(...response);
    await assert.rejects(fetchComments(root, head, createState(), "main"), reason);
  }
});

test("large replies respect the UTF-8 report limit and the finding count cap", async () => {
  for (const body of ["note", "🪴".repeat(2100)]) {
    mock(pr, result([{ ...thread, comments: page(Array.from({length: 58}, (_, i) => ({...comment, id: "c" + i, body}))) }]));
    const { text } = await fetchComments(root, head, createState(), "main");
    const { findings } = JSON.parse(text);
    assert.ok(Buffer.byteLength(text) <= 65536);
    assert.ok(findings.length > 0 && findings.length <= 50);
    if (body === "note") assert.equal(findings.length, 50);
  }
});
