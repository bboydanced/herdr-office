import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import vm from "node:vm";
import * as office from "../mods/office-agents/lib.js";

const mod = new URL("../mods/office-agents/", import.meta.url);
const source = readFileSync(new URL("main.js", mod), "utf8")
  .replace(/^import .*;\n/gm, "").replace("export default class Office", "class Office") + "\nOffice";
const room = "sp123", caller = "t1b", boss = "t2z";
const task = "--force \u0110\u1ecdc $HOME; `echo literal`\n\nReview 'src/a.js' and run tests.";

// Real on-disk helper and panel command loop. External CLI fixtures mirror
// hc get (full record), hc ls (short rows), herdr-app do (suffix broadcast).
function fixture(t) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "office-boss-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const app = join(root, "app home"), bin = join(root, "bin");
  const helper = join(app, "mods/office-agents/office-boss.py");
  mkdirSync(bin);
  mkdirSync(join(app, "mods/office-agents"), { recursive: true });
  cpSync(new URL("office-boss.py", mod), helper);
  const env = { ...process.env, HOME: root, HERDR_APP_HOME: app, HC_TERMINAL_ID: caller, PATH: bin + ":" + process.env.PATH };
  const cli = (name, body) => writeFileSync(join(bin, name), "#!/bin/sh\nset -eu\n" + body, { mode: 0o755 });
  cli("hc", `case "$*" in
    "get t1b --json"|"get t2z --json") cat "$HOME/$2" ;;
    "ls --json --label office.role=boss --label office.space=sp123") cat "$HOME/list" ;;
    *) exit 1 ;;
  esac`);
  cli("herdr-app", `echo "$*" >> "$HOME/log"
    test "$1" = do && echo '{"ok":true}'`);
  const term = (address, name, pid, labels) => ({
    address, state: "live", pid, created_ms: pid * 1000, parent: null, keep: false, argv: [name],
    status: { app: name, state: "idle" }, labels: { "herdr.space": room, ...labels },
  });
  const a = term(caller, "codex", 23, {});
  const b = term(boss, "claude", 45, { "office.role": "boss", "office.space": room, "office.plan": "old:ok", "office.request": "old" });
  const save = (ids = [boss, "srv/" + boss]) => {
    for (const item of [a, b]) writeFileSync(join(root, item.address), JSON.stringify(item));
    writeFileSync(join(root, "list"), JSON.stringify({ terminals: ids.map(address => ({ address })) }));
  };
  const run = (args, input = "") => spawnSync("python3", ["-I", helper, ...args], { input, env, encoding: "utf8" });
  function queue() {
    const r = run(["send"], task + "\n");
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /Forwarded to Office/);
    const log = readFileSync(join(root, "log"), "utf8");
    assert.ok(!log.includes("literal"));
    const command = log.trim().split("\n").at(-1).slice("do office-agents.".length);
    assert.match(command, /^boss-request:[0-9a-f]{32}$/);
    const token = command.split(":")[1];
    return { token, command, path: join(app, "data/office-agents/handoffs", token) };
  }
  save();
  return { root, app, env, a, b, save, run, queue };
}

async function panel(f, command, { wide = true, shown = true, change, sent, started = true } = {}) {
  const view = f => ({ ...structuredClone(f), report: f.status, status: f.status.state, program: { agent: true, shell: false } });
  const terms = [view(f.a), view(f.b)];
  const panes = [{ terminal: caller, tab: "source" }, { terminal: boss, tab: "target" }];
  const spaces = [{ id: "elsewhere", active: true, tabs: [] }, { id: room, name: "API", tabs: [{ id: "source" }, { id: "target", name: "Boss" }] }];
  change?.(terms, panes, spaces);
  const calls = [], notices = [];
  const saved = new Map([["office.bossRoom", "elsewhere"]]);
  let draft = "my other Space's draft", once = true;
  const Office = vm.runInNewContext(source, {
    ...office, View: class {}, Approval: class {}, Effects: class {},
    groupFolds: () => ({}), shared: () => null, props: () => ({ wide }),
    localStorage: { getItem: k => saved.get(k) ?? null, setItem: (k, v) => saved.set(k, v) },
    appHome: () => f.app, readTextFile: async () => "{}",
    TextareaState: { new: () => ({ value: () => draft, set_value: s => { draft = s; }, on() {}, set_auto_grow() {} }) },
    spaces: () => spaces, panes: () => panes, terminals: () => terms,
    agents: () => terms.map(t => ({ address: t.address, status: "done" })),
    nextCommand: () => { if (once) { once = false; return Promise.resolve(command); } return new Promise(() => {}); },
    exec: async (cmd, args) => {
      const result = spawnSync(cmd, args, { encoding: "utf8", env: f.env });
      return { code: result.status, stdout: result.stdout, stderr: result.stderr };
    },
    hc: async args => {
      calls.push(Array.from(args));
      const status = terms[1].status;
      if (args[0] === "send") sent?.(terms);
      return { code: 0, stdout: JSON.stringify({ status, turn: 7, started }) };
    },
    run: () => { calls.push(["unexpected app action"]); },
  });
  const v = new Office();
  Object.assign(v, { shown: () => shown, collectUsage() {}, flash: message => notices.push(message) });
  const ct = { notify() {}, timer: { every() {} }, spawn: fn => { fn(ct); } };
  v.init({}, ct);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(draft, "my other Space's draft");
  assert.equal(saved.get("office.bossRoom"), "elsewhere");
  return { calls, notices, saved };
}

test("one handoff via the visible wide panel, to the caller's Space, keeping draft and prior board", async t => {
  const f = fixture(t);
  const ticket = f.queue();
  assert.equal(statSync(ticket.path).mode & 0o777, 0o600);
  assert.deepEqual((await panel(f, ticket.command, { wide: false })).calls, []);
  const { calls, saved } = await panel(f, ticket.command, { sent: terms => { terms[1].status = "working"; } });
  assert.deepEqual(calls, [
    ["send", boss, "--json", "--if", "idle", "--", task],
    ["label", boss, "office.stage=plan", "office.request=" + office.oneLine(task)]
  ]);
  assert.deepEqual(JSON.parse(saved.get("office.requests")), { [room]: [task] });
  assert.equal(JSON.parse(saved.get("office.boards"))[boss].plan, "old:ok");
  assert.equal(existsSync(ticket.path), false);
  assert.deepEqual((await panel(f, ticket.command)).calls, []);
});

test("a done turn on a directly launched Boss takes the next request; never risk a recovered shell", async t => {
  const f = fixture(t);
  f.b.status.state = "done";
  f.save();
  const { calls } = await panel(f, f.queue().command);
  assert.deepEqual(calls[0], ["send", boss, "--json", "--", task]);
  f.b.keep = true;
  f.save();
  assert.notEqual(f.run(["send"], task).status, 0);
});

test("check verifies routing without opening Office or creating a ticket", t => {
  const f = fixture(t);
  const result = f.run(["check"]);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Boss t2z in Space sp123/);
  f.save([]);
  assert.notEqual(f.run(["check"]).status, 0);
  assert.equal(existsSync(join(f.root, "log")), false);
  assert.equal(existsSync(join(f.app, "data")), false);
});

test("no automatic hire, force-send, worker loop or guessed Space", t => {
  const f = fixture(t);
  const refused = () => f.run(["send"], task);
  f.save([]);
  assert.match(refused().stderr, /Ask before Hire Boss/);
  f.save([boss, "t3"]);
  assert.match(refused().stderr, /Multiple Boss/);
  for (const [item, key, bad] of [
    [f.env, "HC_TERMINAL_ID", ""], [f.env, "HC_TERMINAL_ID", "remote/t1b"],
    [f.a, "parent", boss], [f.a.labels, "herdr.swarm.member", "qa"], [f.a.labels, "herdr.space", ""],
    [f.b.status, "state", "blocked"], [f.b.status, "state", "error"], [f.b, "status", null],
    [f.b, "state", "finished"], [f.b.labels, "office.space", "other"], [f.b.labels, "herdr.space", "elsewhere"],
  ]) {
    const before = item[key];
    item[key] = bad; f.save();
    assert.notEqual(refused().status, 0, key);
    item[key] = before;
  }
  for (const text of ["", "\x1b[201~", "a\rb", "a\0b", "x".repeat(16384) + "\nend", "\r\n" + "x".repeat(16384)]) {
    assert.notEqual(f.run(["send"], text).status, 0);
  }
  assert.equal(existsSync(join(f.root, "log")), false);
});

test("changed Boss, expired ticket and symbolic links cannot be claimed", t => {
  const f = fixture(t);
  const changed = f.queue();
  f.b.status.app = "codex"; f.save();
  assert.notEqual(f.run(["claim", changed.token]).status, 0);
  const expired = f.queue();
  utimesSync(expired.path, 1, 1);
  assert.notEqual(f.run(["claim", expired.token]).status, 0);
  const link = f.queue();
  rmSync(link.path);
  symlinkSync(join(f.root, "list"), link.path);
  assert.notEqual(f.run(["claim", link.token]).status, 0);
  assert.ok(existsSync(join(f.root, "list")));
});

test("panel rejects moved callers, duplicates, shells, hidden panels and stale process IDs", async t => {
  const f = fixture(t);
  for (const change of [
    (_, panes) => { panes[0].tab = "another"; },
    terms => terms.push({ ...terms[1], address: "t7" }),
    terms => { terms[1].program.shell = true; },
    terms => { terms[1].pid++; },
    terms => { terms[1].records = { trust: { state: "blocked" } }; },
    terms => { terms[0].labels["office.piece"] = "hired"; },
    terms => { terms[1].labels["office.space"] = "other"; },
  ]) {
    const r = await panel(f, f.queue().command, { change });
    assert.deepEqual(r.calls, []);
  }
  const ticket = f.queue();
  assert.deepEqual((await panel(f, ticket.command, { shown: false })).calls, []);
  assert.ok(existsSync(ticket.path));
  assert.equal((await panel(f, ticket.command)).calls[0][0], "send");
});

test("no new labels or stale success for an unconfirmed send or a changed request", async t => {
  const f = fixture(t);
  for (const opts of [{ started: false }, { started: null }, { sent: ts => { ts[1].labels["office.request"] = "newer"; } }]) {
    const r = await panel(f, f.queue().command, opts);
    assert.equal(r.calls.length, 1);
    assert.match(r.notices.at(-1), /unconfirmed/i);
    assert.equal(r.saved.has("office.requests"), false);
  }
});
