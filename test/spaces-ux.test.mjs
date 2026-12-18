import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { closableDoneTabs, orderPinnedClusters, roomDirectory } from "../mods/office-spaces/directory.js";
import { groupFolds } from "../mods/office-spaces/groups.js";
import { LOBBY_MOD, lobbyTabs } from "../mods/office-spaces/lobby.js";
import { branchesBySpace } from "../mods/office-spaces/worktrees.js";

function loadSpaces(env = {}) {
  const source = readFileSync(new URL("../mods/office-spaces/main.js", import.meta.url), "utf8")
    .replace(/^import .*;\n/gm, "")
    .replace(/^export (default )?/gm, "") + "\nSpaces";
  const local = env.local ?? new Map();
  const globals = env.globals ?? new Map([["office.groups", []]]);
  const runs = env.runs ?? [];
  const localStorage = {
    getItem: (key) => local.get(key),
    setItem: (key, value) => local.set(key, value),
  };
  const element = () => {
    const state = { children: [] };
    const proxy = new Proxy(state, {
      get(obj, key) {
        if (key in obj) return obj[key];
        if (key === "id") return (id) => { state.elId = id; return proxy; };
        if (key === "tooltip") return (tip) => { state.tip = tip; return proxy; };
        if (key === "when") return (cond, fn) => (cond ? fn(proxy) : proxy);
        if (key === "child") return (child) => { state.children.push(child); return proxy; };
        if (key === "children") return (list) => { state.children.push(...list); return proxy; };
        if (key === "on_mouse_up") return (btn, fn) => { state[`mouseUp_${btn}`] = fn; return proxy; };
        if (key === "on_click") return (fn) => { state.click = fn; return proxy; };
        return () => proxy;
      },
    });
    return proxy;
  };
  const Spaces = vm.runInNewContext(source, {
    View: class {},
    spaces: env.spaces ?? (() => []),
    panes: env.panes ?? (() => []),
    agents: env.agents ?? (() => []),
    run: (cmd, args) => runs.push({ cmd, args }),
    shared: (key) => globals.get(key),
    setShared: (key, value) => globals.set(key, value),
    localStorage,
    groupFolds: (view) => groupFolds(view, localStorage),
    lobbyTabs,
    branchesBySpace,
    orderPinnedClusters,
    closableDoneTabs,
    roomDirectory,
    div: element,
    h_flex: element,
    v_flex: element,
    svg: element,
  });
  const view = new Spaces();
  view.refreshMachines = () => {};
  view.homeDir = () => "/home/user";
  view.init(null, { timer: { every() {} } });
  return { view, local, runs };
}

function findById(node, id) {
  if (!node || typeof node !== "object") return null;
  if (node.elId === id) return node;
  for (const child of node.children ?? []) {
    const found = findById(child, id);
    if (found) return found;
  }
  return null;
}

test("orderPinnedClusters sorts pinned spaces first while preserving worktree nesting and group ordering", () => {
  const clusters = [
    { root: { w: { id: "a", machine: null }, pinned: false }, kids: [] },
    {
      root: { w: { id: "main", machine: null }, pinned: false },
      kids: [
        { w: { id: "wt1", machine: null }, pinned: false },
        { w: { id: "wt2", machine: null }, pinned: true },
      ],
    },
    { root: { w: { id: "b", machine: null }, pinned: true }, kids: [] },
  ];
  const ordered = orderPinnedClusters(clusters);
  assert.deepEqual(ordered.map((c) => c.root.w.id), ["main", "b", "a"]);
  assert.deepEqual(ordered[0].kids.map((k) => k.w.id), ["wt2", "wt1"]);

  const flat = ordered.flatMap(({ root, kids }) => [
    { ...root, tree: null },
    ...kids.map((k, i) => ({ ...k, tree: i === kids.length - 1 ? "└─" : "├─" })),
  ]);
  const groups = [{ id: "g1", spaces: ["a", "b"] }];
  const { numbers, order } = roomDirectory(flat, groups, [null]);
  assert.deepEqual(numbers, { main: "01", b: "02", a: "03" });
  assert.deepEqual(order.map((w) => w.id), ["main", "b", "a", "wt2", "wt1"]);
});

test("closableDoneTabs only selects non-active, non-lobby, done tabs without working or blocked agents", () => {
  const space = {
    id: "sp1",
    tabs: [
      { id: "t-active-done", active: true, status: "done" },
      { id: "t-lobby-done", active: false, status: "done" },
      { id: "t-done-clean", active: false, status: "done" },
      { id: "t-done-working-pane", active: false, status: "done" },
      { id: "t-done-blocked-agent-tab", active: false, status: "done" },
      { id: "t-done-working-agent-pane", active: false, status: "done" },
      { id: "t-done-blocked-agent-term", active: false, status: "done" },
      { id: "t-working", active: false, status: "working" },
      { id: "t-blocked", active: false, status: "blocked" },
      { id: "t-idle", active: false, status: "idle" },
      { id: "t-done-clean-2", active: false, status: "done" },
    ],
  };
  const ps = [
    { tab: "t-lobby-done", pane: "p-lobby", mod: LOBBY_MOD },
    { tab: "t-done-working-pane", pane: "p-work", terminal: "term-1", status: "working" },
    { tab: "t-done-working-agent-pane", pane: "p-ag", terminal: "term-2", status: "done" },
    { tab: "t-done-blocked-agent-term", pane: "p-term", terminal: "term-3", status: "done" },
    { tab: "t-done-clean", pane: "p-clean", terminal: "term-4", status: "done" },
  ];
  const staff = [
    { tab: "t-done-blocked-agent-tab", status: "blocked" },
    { pane: "p-ag", status: "working" },
    { address: "term-3", status: "blocked" },
    { tab: "t-done-clean", status: "done" },
  ];
  const closable = closableDoneTabs(space, ps, staff);
  assert.deepEqual(closable.map((t) => t.id), ["t-done-clean", "t-done-clean-2"]);
});

test("pinning persists by roomKey across reopen and sorts pinned spaces to the top", () => {
  const local = new Map();
  let currentSpaces = [
    { id: "s1", name: "Alpha", folder: "/work/alpha", machine: null, tabs: [] },
    { id: "s2", name: "Beta", folder: "/work/beta", machine: null, tabs: [] },
  ];
  const { view } = loadSpaces({ local, spaces: () => currentSpaces });
  const cx = { notify() {} };

  assert.deepEqual([...view.ordered(currentSpaces).map((r) => r.w.id)], ["s1", "s2"]);
  view.togglePin(currentSpaces[1], "/work/beta", cx);
  assert.deepEqual(JSON.parse(local.get("office.pinnedSpaces")), [JSON.stringify([null, "/work/beta"])]);
  assert.deepEqual([...view.ordered(currentSpaces).map((r) => r.w.id)], ["s2", "s1"]);

  // Simulate reopening Beta with a new space id: pin survives via roomKey.
  currentSpaces = [
    { id: "s1", name: "Alpha", folder: "/work/alpha", machine: null, tabs: [] },
    { id: "s2-reopened", name: "Beta", folder: "/work/beta", machine: null, tabs: [] },
  ];
  const { view: reloaded } = loadSpaces({ local, spaces: () => currentSpaces });
  const ordered = reloaded.ordered(currentSpaces);
  assert.deepEqual([...ordered.map((r) => r.w.id)], ["s2-reopened", "s1"]);
  assert.equal(ordered[0].pinned, true);
  assert.equal(ordered[1].pinned, false);

  reloaded.togglePin(currentSpaces[1], "/work/beta", cx);
  assert.deepEqual(JSON.parse(local.get("office.pinnedSpaces")), []);
});

test("closeDoneTabs closes only closable done tabs and actions expose pin and close-done buttons", () => {
  const runs = [];
  const space = {
    id: "sp1",
    name: "Repo",
    folder: "/work/repo",
    machine: null,
    tabs: [
      { id: "t-active", active: true, status: "done" },
      { id: "t-lobby", active: false, status: "done" },
      { id: "t-done-1", active: false, status: "done" },
      { id: "t-done-2", active: false, status: "done" },
      { id: "t-busy", active: false, status: "done" },
    ],
  };
  const ps = [
    { tab: "t-lobby", pane: "p1", mod: LOBBY_MOD },
    { tab: "t-busy", pane: "p2", terminal: "term-busy", status: "done" },
  ];
  const staff = [{ address: "term-busy", status: "working" }];
  const { view } = loadSpaces({ runs, spaces: () => [space], panes: () => ps, agents: () => staff });
  const palette = { muted: "#888888", raised: "#222222", border: "#333333", accent: "#4488ff", foreground: "#ffffff", done: "#44cc88", ansi2: "#44cc88" };

  const withoutDone = view.actions(space, palette, space.folder, false, 0);
  assert.equal(findById(withoutDone, "space-close-done-sp1"), null);
  assert.equal(findById(withoutDone, "space-pin-sp1").tip, "Pin space");

  const withDone = view.actions(space, palette, space.folder, true, 2);
  const closeBtn = findById(withDone, "space-close-done-sp1");
  assert.ok(closeBtn);
  assert.equal(closeBtn.tip, "Close 2 done tabs");
  assert.equal(findById(withDone, "space-pin-sp1").tip, "Unpin space");

  const cx = { stop_propagation() {}, notify() {} };
  closeBtn.mouseUp_left(null, cx);
  assert.deepEqual(structuredClone(runs), [
    { cmd: "tab.close", args: { id: "t-done-1" } },
    { cmd: "tab.close", args: { id: "t-done-2" } },
  ]);
});
