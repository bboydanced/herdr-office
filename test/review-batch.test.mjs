import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = new URL("../mods/office-files/changes/review-batch.js", import.meta.url);
const code = readFileSync(source, "utf8")
  .replace('import { exec, writeTextFile } from "herdr";', 'const { exec, writeTextFile } = globalThis.batchHost;')
  .replace("./review-model.js", new URL("./review-model.js", source).href);

const dir = "/tmp/office-review.Demo";
const agent = key => ({ key, run: ["/path with spaces/" + key, "--dangerously-skip-permissions"] });
const task = 'Review "$(id)" and \nreturn JSON.  ';
const root = "/work/repo with spaces";
const response = '{"version":1,"run":"r-2","findings":[]}';
const host = globalThis.batchHost = {
  exec: async (cmd, args, opts) => {
    if (cmd === "mktemp") return { code: 0, stdout: host.temp ?? dir };
    assert.equal(cmd, "sh");
    if (args[2] === "office-review-cleanup") {
      host.cleaned.push(args[3]);
      return { code: 0 };
    }
    host.sent.push({ args, opts });
    return host.reply ?? { code: 0, stdout: response + "\n" };
  },
  writeTextFile: async (...args) => { host.writes.push(args); },
};
const { supportsBatch, collect } = await import("data:text/javascript;base64," + Buffer.from(code).toString("base64"));
test.beforeEach(() => Object.assign(host, { temp: null, reply: null, cleaned: [], sent: [], writes: [] }));

test("one shot reviewers use private stdin, fixed options and a separate cwd", async () => {
  for (const key of ["codex", "claude", "pi"]) {
    const cli = agent(key);
    assert.ok(supportsBatch(cli));
    const reply = await collect(cli, task, root, async () => true);
    assert.equal(reply, response);
    const { args, opts } = host.sent.at(-1);
    assert.equal(args[2], "office-review-batch");
    assert.equal(args[3], dir + "/prompt.txt");
    assert.equal(args[4], cli.run[0]);
    assert.deepEqual(opts, { cwd: root, on: null, timeout: 180000 });
    assert.ok(!args.some(a => a.includes("$(id)") || a.includes("skip-permissions")));
    assert.deepEqual(host.writes.at(-1), [args[3], task, null]);
    if (key === "codex") {
      assert.equal(args[args.indexOf("--sandbox") + 1], "read-only");
      assert.ok(args.includes('approval_policy="never"'));
    } else {
      assert.equal(args[args.indexOf("--tools") + 1], key === "claude" ? "Read,Glob,Grep" : "read,grep,find,ls");
      assert.ok(args.includes(key === "claude" ? "--strict-mcp-config" : "--no-mcp"));
    }
  }
  assert.deepEqual(host.cleaned, [dir, dir, dir]);
});

test("reject wrappers, unknown CLIs, oversized input and invalid temp paths before sending", async () => {
  for (const a of [agent("other"), agent("constructor"), { key: "codex", run: ["sh"] }, null])
    assert.equal(supportsBatch(a), false);
  await assert.rejects(collect(agent("pi"), "字".repeat(22000), root, () => true), /64 KiB/);
  host.temp = dir + "/../secret";
  await assert.rejects(collect(agent("claude"), task, root, () => true), /private/);
  assert.deepEqual([host.sent, host.writes, host.cleaned], [[], [], []]);
});

test("await the final guard after writing stdin and clean up cancelled requests", async () => {
  await assert.rejects(collect(agent("pi"), task, root, async () => {
    assert.equal(host.writes.length, 1);
    return false;
  }), /changed/);
  assert.equal(host.sent.length, 0);
  assert.deepEqual(host.cleaned, [dir]);
});

test("reject errors, short reads and oversized output without exposing stderr", async () => {
  for (const reply of [{ code: 1, stderr: "private" }, { code: 0, stdout: "   " },
    { code: 0, stdout: response, truncated: true }, { code: 0, stdout: "字".repeat(22000) }]) {
    host.reply = reply;
    await assert.rejects(collect(agent("codex"), task, root, () => true), e => !e.message.includes("private"));
  }
  assert.equal(host.cleaned.length, 4);
});
