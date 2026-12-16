import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

const layout = JSON.parse(readFileSync(new URL("../layouts/office.json", import.meta.url), "utf8"));
const source = readFileSync(new URL(`../mods/${layout.terminal_menu}/main.js`, import.meta.url), "utf8");
const script = source.replace(/^import .*;\n/gm, "").replace("export default class OfficeMenu", "class OfficeMenu") + "\nOfficeMenu;";

async function open(p) {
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
    card: element, caption: element, keyTag: element, rule: element, line: e => e, ink: () => ({}), LAMP: "",
    props: () => ({ overlay: "overlay", ...p }),
    knownAgents: async opts => {
      lookups.push(opts?.on);
      return [{ key: "claude", name: "Claude", icon: "claude.svg", installed: true, run: ["claude"] }];
    },
    spaces: () => [{ id: "active", active: true, machine: "active-host" }],
    panes: () => [{ pane: "desk" }], terminals: () => [], window: () => ({}), keys: () => [],
    shared() {}, setShared() {},
    closeOverlay: id => calls.push(["close", id]),
    openOverlay: spec => calls.push(["overlay", spec]),
    run: (command, args) => calls.push([command, args]),
  });
  const menu = new Menu();
  menu.init({}, cx);
  await Promise.all(jobs);
  const render = () => menu.render();
  render();
  return { clicks, presses, calls, focused, lookups, render, cx };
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
