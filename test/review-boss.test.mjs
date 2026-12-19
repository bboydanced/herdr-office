// Exercise the real Python ticket helper and Git, with isolated fake hc and
// herdr-app executables. No terminal or provider is contacted.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const mod = new URL("../mods/office-files/changes/", import.meta.url);
const source = readFileSync(new URL("review-boss.js", mod), "utf8")
  .replace('import * as host from "herdr";', "const host = globalThis.__reviewHost;")
  .replaceAll('from "./', 'from "' + mod.href);
const host = globalThis.__reviewHost = { appHome: () => "/tmp/Office test's app" };
const { bossPrompt, sendBoss, readVerdict, dropVerdict } = await import("data:text/javascript," + encodeURIComponent(source));
const task = bossPrompt("b-one", [{ id: "f-1", title: "Bug", impact: "CSV", history: [] }]);

test("Boss prompt asks for fixes and an independent verifier with the exact IDs", () => {
  assert.match(task, /Delegate/);
  assert.match(task, /independent verifier/);
  assert.match(task, /"run":"b-one"/);
  assert.match(task, /"id":"f-1"/);
  assert.match(task, /report-review b-one <<'OFFICE_VERDICTS'/);
  assert.throws(() => bossPrompt("b-one;echo", []), /Invalid Boss run/);
});

test("Boss helper command quotes paths and sends evidence literally through stdin", () => {
  const evidence = JSON.stringify({ evidence: "$(echo changed) `echo changed` $HOME" });
  const script = task.slice(task.indexOf("python3 -I"), task.indexOf("\nIf submission fails"))
    .replace("<single-line JSON report>", evidence);
  const result = spawnSync("sh", ["-c", 'python3() { printf "%s\\n" "$@"; cat; }\n' + script], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.stdout.trim().split("\n"), ["-I", host.appHome() + "/mods/office-agents/office-boss.py",
    "report-review", "b-one", evidence]);
});

test("Boss read and drop scope requests via argv and surface incomplete reads", async () => {
  const target = ["b-one", "space", "/project $(not-a-command)", "(initial)"];
  const calls = [];
  host.exec = async (cmd, args, options) => {
    calls.push([cmd, args, options.on]);
    return { code: 0, stdout: args[2] === "read-review" ? '{"run":"b-one"}\n' : "" };
  };
  assert.equal(await readVerdict(...target), '{"run":"b-one"}');
  await dropVerdict(...target);
  assert.deepEqual(calls, ["read-review", "drop-review"].map(command => ["python3", [
    "-I", host.appHome() + "/mods/office-agents/office-boss.py", command, ...target], null]));
  await assert.rejects(readVerdict("../wrong", ...target.slice(1)), /Invalid Boss run/);
  host.exec = async () => ({ code: 0, stdout: "" });
  assert.equal(await readVerdict(...target), "");
  host.exec = async () => ({ code: 0, stdout: "private", truncated: true });
  await assert.rejects(readVerdict(...target), /import the JSON manually/);
  host.exec = async () => ({ code: 1 });
  await assert.rejects(dropVerdict(...target), /clear/);
});

test("Boss delegation pins both identities, local Space and Git roots through claim", async t => {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "office-review-boss-")));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const app = join(home, "app"), root = join(home, "repo"), bin = join(home, "bin");
  for (const folder of [app, root, bin]) mkdirSync(folder);
  const env = { ...process.env, HOME: home, HERDR_APP_HOME: app, PATH: bin + ":" + process.env.PATH };
  const invoke = (cmd, args, cwd = root) => spawnSync(cmd, args, { cwd, env, encoding: "utf8" });
  assert.equal(invoke("git", ["init", "-q", "-b", "main"]).status, 0);
  const script = (name, body) => writeFileSync(join(bin, name), "#!/bin/sh\nset -eu\n" + body, { mode: 0o755 });
  script("hc", 'case "$1" in get) cat "$HOME/$2" ;; ls) echo \'{"terminals":[{"address":"t2"}]}\' ;; *) exit 1 ;; esac');
  script("herdr-app", 'echo "$*" >> "$HOME/calls"; echo \'{"ok":true}\'');
  const labels = { "herdr.space": "space" };
  const terms = [1, 2].map(n => ({
    address: "t" + n, state: "live", pid: n, created_ms: 200 + n, cwd: root,
    status: "idle", report: { app: "codex" }, program: { agent: true },
    labels: n === 1 ? labels : { ...labels, "office.role": "boss", "office.space": "space" },
  }));
  function save() {
    for (const term of terms) writeFileSync(join(home, term.address), JSON.stringify({ ...term, status: { state: term.status, app: "codex" } }));
  }
  const helper = new URL("../mods/office-agents/office-boss.py", import.meta.url).pathname;
  Object.assign(host, {
    spaces: () => [{ active: true, id: "space", tabs: [{ id: "tab" }] }],
    focused: () => ({ pane: "pane" }), panes: () => [{ pane: "pane", terminal: "t1", tab: "tab" }],
    terminals: () => terms, appHome: () => new URL("../", import.meta.url).pathname,
    writeTextFile: async (file, data) => writeFileSync(file, data),
    exec: async (cmd, args, options) => {
      assert.ok(!args.join(" ").includes("CSV"));
      const result = invoke(cmd, args, options.cwd);
      return { code: result.status, stdout: result.stdout };
    },
  });
  save();
  const send = (current = () => true) => sendBoss(root, "space", task, current, { head: "main" });
  await assert.rejects(send(() => false), /changed/);
  await assert.rejects(sendBoss(root, "other", task, () => true, { head: "main" }), /independent/);
  await assert.rejects(sendBoss(root, "space", "水".repeat(6000), () => true), /16 KiB/);
  terms[1].cwd = home; save();
  await assert.rejects(send(), /unconfirmed/);
  terms[1].cwd = root; save();
  await assert.rejects(send(() => { terms[1].pid++; return true; }), /changed/);
  await assert.rejects(send(), /unconfirmed/);
  assert.ok(!readdirSync(home).includes("calls"));
  save();
  await send();
  const claim = () => {
    const token = readFileSync(join(home, "calls"), "utf8").trim().split(":").at(-1);
    return invoke("python3", ["-I", helper, "claim", token]);
  };
  const result = claim();
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).request, task);
  assert.equal(claim().status, 3);
  const target = ["b-one", "space", root, "(initial)"];
  await sendBoss(root, "space", task, () => true, { head: "main" }, "b-one", ["f-1"]);
  assert.equal(claim().status, 0);
  assert.equal(await readVerdict(...target), "");
  const verdict = { version: 1, run: "b-one", verdicts: [{ id: "f-1", verdict: "fixed", evidence: "Export verified" }] };
  const submit = data => spawnSync("python3", ["-I", helper, "report-review", "b-one"], {
    cwd: root, env: { ...env, HC_TERMINAL_ID: "t2" }, input: JSON.stringify(data) + "\n", encoding: "utf8",
  });
  assert.notEqual(submit({ ...verdict, verdicts: [{ ...verdict.verdicts[0], id: "f-2" }] }).status, 0);
  const reply = submit(verdict);
  assert.equal(reply.status, 0, reply.stderr);
  assert.deepEqual(JSON.parse(await readVerdict(...target)), verdict);
  await dropVerdict(...target);
  assert.equal(await readVerdict(...target), "");
  await send();
  assert.equal(invoke("git", ["symbolic-ref", "HEAD", "refs/heads/other"]).status, 0);
  assert.notEqual(claim().status, 0);
  await assert.rejects(send(), /unconfirmed/);
  assert.equal(invoke("git", ["symbolic-ref", "HEAD", "refs/heads/main"]).status, 0);
  await send();
  terms[0].cwd = home; save();
  assert.notEqual(claim().status, 0);
});
