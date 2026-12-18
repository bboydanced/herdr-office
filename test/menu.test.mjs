import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

const layout = JSON.parse(readFileSync(new URL("../layouts/office.json", import.meta.url), "utf8"));
const source = readFileSync(new URL(`../mods/${layout.terminal_menu}/main.js`, import.meta.url), "utf8");
const script = source.replace(/^import .*;\n/gm, "").replace("export default class OfficeMenu", "class OfficeMenu") + "\nOfficeMenu;";

async function open(p, env = {}, wait = true) {
  const clicks = new Map(), presses = new Map(), jobs = [], calls = [], lookups = [];
  let focused = 0;
  const element = () => {
    let id;
    const proxy = new Proxy({}, {
      get: (_, key) => ({
        id(value) { id = value; return proxy; },
        on_click(fn) { clicks.set(id, fn); return proxy; },
        on_key_down(fn) { presses.set(id, fn); return proxy; },
        when(yes, fn) { return yes ? fn(proxy) : proxy; },
      })[key] ?? (() => proxy),
    });
    return proxy;
  };
  const cx = { focus_handle: () => ({ focus() { focused++; } }), spawn: fn => jobs.push(fn(cx)), notify() {} };
  const Menu = vm.runInNewContext(script, {
    View: class {}, div: element, h_flex: element, v_flex: element, svg: element, image: element,
    panelGlass: () => null, card: element, caption: element, keyTag: element, rule: element, line: e => e, ink: () => ({}), LAMP: "",
    props: () => ({ overlay: "overlay", ...p }),
    knownAgents: async opts => {
      lookups.push(opts?.on);
      return [{ key: "claude", name: "Claude", icon: "claude.svg", installed: true, run: ["claude"] }];
    },
    spaces: () => [{ id: "active", active: true, machine: "active-host" }],
    panes: () => [{ pane: "desk" }], terminals: () => [], agents: () => [], window: () => ({}), keys: () => [],
    appHome: () => "/app", readTextFile: async () => null,
    hc: async args => { calls.push(["hc", Array.from(args)]); return { code: 0 }; },
    shared() {}, setShared() {},
    closeOverlay: id => calls.push(["close", id]),
    openOverlay: spec => calls.push(["overlay", spec]),
    run: (command, args) => calls.push([command, args]),
    ...env,
  });
  const menu = new Menu();
  menu.init({}, cx);
  const ready = Promise.all(jobs);
  if (wait) await ready;
  const render = () => { clicks.clear(); presses.clear(); return menu.render(); };
  render();
  return { clicks, presses, calls, focused, lookups, render, cx, ready };
}

const plain = value => JSON.parse(JSON.stringify(value));

test("terminal context stays default and reopens frameless only once", async () => {
  assert.equal(layout.terminal_menu, "office-menu");
  const target = { pane: "desk" };
  const original = await open({ tab: "pane", target });
  original.render();
  assert.deepEqual(original.lookups, []);
  assert.equal(original.focused, 1);
  assert.deepEqual(plain(original.calls), [["overlay", { mod: "office-menu", kind: "popup", frame: "none", at: "pointer", width: 230, height: 260, props: { tab: "pane", target, frameless: true } }], ["close", "overlay"]]);
  const popup = await open({ tab: "pane", target, frameless: true });
  popup.presses.get("office-menu")({ key: "down" }, popup.cx);
  popup.presses.get("office-menu")({ key: "enter" }, popup.cx);
  assert.deepEqual(plain(popup.calls), [["close", "overlay"], ["pane.split", { direction: "down", pane: "desk" }]]);
});

test("tab launcher looks up active machine and keeps numeric shortcuts", async () => {
  const m = await open({ surface: "new" });
  assert.deepEqual(m.lookups, ["active-host"]);
  assert.equal(m.focused, 1);
  m.presses.get("office-new-menu")({ key: "1", modifiers: {} });
  assert.deepEqual(plain(m.calls), [["close", "overlay"], ["tab.new", { name: "Claude", space: "active", argv: ["claude"] }]]);
});

test("targeted Add Desk uses target machine and pane; Add Tab uses target space", async () => {
  const m = await open({ surface: "add", mode: "pane", space: "target", tab: "tab", pane: "desk", cwd: "/work", machine: "target-host" });
  assert.deepEqual(m.lookups, ["target-host"]);
  m.clicks.get("dir-down")(null, m.cx);
  m.clicks.get("add-agent-0")();
  assert.deepEqual(plain(m.calls), [["space.select", { id: "target" }], ["tab.select", { id: "tab" }], ["pane.focus", { pane: "desk" }], ["terminal.open", { argv: ["claude"], place: "down", folder: "/work" }], ["close", "overlay"]]);
  const tab = await open({ surface: "add", mode: "tab", space: "target", machine: "target-host" });
  tab.clicks.get("add-terminal")();
  assert.deepEqual(plain(tab.calls), [["space.select", { id: "target" }], ["tab.new", { space: "target" }], ["close", "overlay"]]);
});

const press = (m, key) => m.presses.get("office-menu")({ key }, m.cx);

test("a stale Send back click or Enter cannot close a pane or park it under a replacement parent", async () => {
  for (const parent of [null, "replacement"]) {
    let target = "original";
    const m = await open({ tab: "pane", target: { pane: "desk", terminal: "child" }, frameless: true }, {
      terminals: () => [{ address: "child", parent: target }, ...(target ? [{ address: target, name: "Main" }] : [])],
    });
    for (let i = 0; i < 4; i++) press(m, "down");
    const [id, sendBack] = [...m.clicks][4];
    target = parent;
    sendBack();
    press(m, "enter");
    m.render();
    assert.ok(!m.clicks.has(id));
    sendBack();
    press(m, "enter");
    assert.deepEqual(m.calls, []);
  }
});

test("delayed Git rows cannot redirect an earlier Close click or keyboard selection", async () => {
  for (const keyboard of [false, true]) {
    const git = Promise.withResolvers();
    const m = await open({ tab: "space", target: { id: "repo" }, frameless: true }, {
      spaces: () => [{ id: "repo", folder: "/repo" }],
      exec: async (_, args) => { await git.promise; return { code: 0, stdout: args.includes("--show-toplevel") ? "/repo" : "/repo/.git" }; },
    }, false);
    const [id, close] = [...m.clicks][1];
    press(m, "down");
    git.resolve();
    await m.ready;
    m.render();
    assert.equal([...m.clicks.keys()][3], id);
    if (keyboard) press(m, "enter"); else close();
    assert.deepEqual(plain(m.calls), [["close", "overlay"], ["space.close", { id: "repo" }]]);
  }
});

test("worktree actions are invalidated when the same Space changes checkout or machine", async () => {
  for (const change of [{ folder: "/other" }, { machine: "host-B" }]) {
    const space = { id: "repo", folder: "/repo", machine: "host-A" };
    const m = await open({ tab: "space", target: { id: "repo" }, frameless: true }, {
      spaces: () => [space],
      exec: async () => ({ code: 0, stdout: "/repo" }),
    });
    const worktree = [...m.clicks.values()][1];
    Object.assign(space, change);
    worktree();
    m.render();
    assert.equal(m.clicks.size, 2);
    assert.deepEqual(m.calls, []);
  }
});

test("launcher rejects cached clicks and numeric keys if Space or machine changes during discovery", async () => {
  for (const change of [{ id: "B" }, { machine: "host-B" }]) {
    for (const keyboard of [false, true]) {
      const active = { active: true, id: "A", machine: "host-A" };
      const agent = { key: "claude", name: "Claude", installed: true, run: ["claude"] };
      const lookup = Promise.withResolvers();
      const m = await open({ surface: "new" }, {
        spaces: () => [active], shared: () => ({ "host-A": [agent] }),
        knownAgents: ({ on }) => { assert.equal(on, "host-A"); return lookup.promise; },
      }, false);
      const click = m.clicks.get("agent-claude");
      const key = m.presses.get("office-new-menu");
      Object.assign(active, change);
      const activate = () => keyboard ? key({ key: "1", modifiers: {} }) : click();
      activate();
      lookup.resolve([agent]);
      await m.ready;
      m.render();
      activate();
      assert.deepEqual(m.calls, [["close", "overlay"]]);
      assert.ok(!m.clicks.has("agent-claude"));
    }
  }
});

test("pane context menu offers Quick Replies for non-blocked agents and sends via hc", async () => {
  const custom = await open({ tab: "pane", target: { pane: "desk", terminal: "t1" }, frameless: true }, {
    agents: () => [{ address: "t1", status: "idle" }],
    terminals: () => [{ address: "t1", program: { agent: true } }],
    readTextFile: async path => {
      assert.equal(path, "/app/mods/office-agents/replies.json");
      return JSON.stringify(["ship it", "run lint"]);
    },
  });
  const shipId = [...custom.clicks.keys()].find(id => id.includes('"quick.reply"') && id.includes("ship it"));
  assert.ok(shipId);
  custom.clicks.get(shipId)(null, custom.cx);
  assert.deepEqual(plain(custom.calls), [["hc", ["send", "t1", "--", "ship it"]], ["close", "overlay"]]);

  const fallback = await open({ tab: "pane", target: { pane: "desk", terminal: "t1" }, frameless: true }, {
    agents: () => [{ address: "t1", status: "working" }],
    readTextFile: async () => { throw new Error("missing"); },
  });
  assert.ok([...fallback.clicks.keys()].some(id => id.includes('"quick.reply"') && id.includes("continue")));
  assert.ok([...fallback.clicks.keys()].some(id => id.includes('"quick.reply"') && id.includes("run the tests")));

  const blocked = await open({ tab: "pane", target: { pane: "desk", terminal: "t1" }, frameless: true }, {
    agents: () => [{ address: "t1", status: "blocked" }],
    terminals: () => [{ address: "t1", program: { agent: true }, status: "blocked" }],
  });
  assert.ok(![...blocked.clicks.keys()].some(id => id.includes('"quick.reply"')));

  const shell = await open({ tab: "pane", target: { pane: "desk", terminal: "t2" }, frameless: true }, {
    agents: () => [],
    terminals: () => [{ address: "t2", program: { agent: false, shell: true } }],
  });
  assert.ok(![...shell.clicks.keys()].some(id => id.includes('"quick.reply"')));
});
