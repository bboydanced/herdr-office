import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { groupFolds, groupOf, loadGroups, regroup, saveGroups } from "../mods/office-spaces/groups.js";
import { lobbyPlan, lobbyTabs } from "../mods/office-spaces/lobby.js";
import { roomLeftovers } from "../mods/office-spaces/directory.js";

test("closed rooms start folded, retain their history and remember expansion", () => {
  const source = readFileSync(new URL("../mods/office-spaces/main.js", import.meta.url), "utf8")
    .replace(/^import .*;\n/gm, "").replace(/^export (default )?/gm, "") + "\nSpaces";
  const room = { name: "Herdr", folder: "/work/herdr", machine: null };
  const local = new Map([["rooms.closed", JSON.stringify([room])]]);
  const globals = new Map([["office.groups", []]]);
  const element = () => {
    const state = {};
    const proxy = new Proxy(state, { get: (obj, key) => {
      if (key in obj) return obj[key];
      if (key === "on_click") return (click) => { state.click = click; return proxy; };
      return () => proxy;
    }});
    return proxy;
  };
  const localStorage = { getItem: key => local.get(key), setItem: (key, value) => local.set(key, value) };
  const Spaces = vm.runInNewContext(source, {
    View: class {},
    spaces: () => [], shared: key => globals.get(key), setShared: (key, value) => globals.set(key, value),
    localStorage, groupFolds: view => groupFolds(view, localStorage),
    div: element, h_flex: element, v_flex: element, svg: element,
  });
  const start = () => {
    const view = new Spaces();
    view.refreshMachines = () => {};
    view.homeDir = () => "/home/user";
    view.init(null, { timer: { every() {} } });
    return view;
  };
  const palette = { muted: "#444444" };
  const cx = { notify() {} };
  const view = start();
  assert.equal(globals.get("office.rooms")[0].folder, room.folder);
  const closed = view.closedRooms(null, palette);
  assert.equal(closed.length, 1);
  closed[0].click(null, cx);
  assert.equal(local.get("rooms.folded"), "0");
  const expanded = start();
  const rows = expanded.closedRooms(null, palette);
  assert.equal(rows.length, 2);
  let reopened;
  expanded.reopen = (r) => { reopened = r.folder; };
  rows[1].click();
  assert.equal(reopened, room.folder);
  rows[0].click(null, cx);
  assert.equal(start().closedRooms(null, palette).length, 1);
  assert.equal(local.get("rooms.closed"), JSON.stringify([room]));
});

test("closing a room kills its leftover terminals and closes its Swarm", async () => {
  const source = readFileSync(new URL("../mods/office-spaces/main.js", import.meta.url), "utf8")
    .replace(/^import .*;\n/gm, "").replace(/^export (default )?/gm, "") + "\nSpaces";
  const room = { name: "Herdr", named: true, folder: "/work/herdr", machine: null, color: null, group: null };
  const local = new Map([["rooms.known", JSON.stringify({ s1: room })], ["office.groups", "[]"]]);
  const globals = new Map([["office.groups", []]]);
  const terms = [
    { address: "t1", state: "live", labels: { "herdr.space": "s1" } },
    { address: "t2", state: "live", labels: { "herdr.swarm": "sw1" } },
    { address: "t3", state: "live", labels: { "herdr.space": "s2" } },
    { address: "t4", state: "finished", labels: { "herdr.space": "s1" } },
    { address: "t5", state: "live", parent: "t4" },
  ];
  const runs = [], calls = [], tasks = [];
  const exec = async (cmd, args) => {
    calls.push([cmd, ...args]);
    if (args.includes("snapshot")) return { code: 0, stdout: JSON.stringify({ ok: true, data: { swarms: [
      { swarm_id: "sw1", space_id: "s1" },
      { swarm_id: "sw2", space_id: "s2" },
    ] } }) };
    return { code: 0, stdout: JSON.stringify({ ok: true, data: { swarmId: "sw1" } }) };
  };
  const localStorage = { getItem: key => local.get(key), setItem: (key, value) => local.set(key, value) };
  const element = () => new Proxy({}, { get: (_o, key) => key === "on_click" ? fn => fn : () => element() });
  const Spaces = vm.runInNewContext(source, {
    View: class {},
    spaces: () => [],
    panes: () => [],
    agents: () => [],
    terminals: () => terms,
    machines: () => [{ name: null, layout: "ready" }],
    run: (cmd, args) => runs.push([cmd, args]),
    exec,
    appHome: () => "/app",
    home: () => "/home/user",
    shared: key => globals.get(key), setShared: (key, value) => globals.set(key, value),
    localStorage, groupFolds: view => groupFolds(view, localStorage),
    loadGroups, groupOf, regroup, saveGroups, lobbyPlan, lobbyTabs, roomLeftovers,
    div: element, h_flex: element, v_flex: element, svg: element,
  });
  const cx = {
    notify() {},
    timer: { every() {} },
    spawn(fn) { const p = fn(cx); tasks.push(p); return p; },
  };
  const view = new Spaces();
  view.refreshMachines = () => {};
  view.homeDir = () => "/home/user";
  view.init(null, cx);
  view.remember(cx);
  assert.deepEqual(runs.map(r => [r[0], r[1].terminal]), [["terminal.kill", "t1"], ["terminal.kill", "t5"]]);
  await Promise.all(tasks);
  assert.deepEqual(runs.map(r => [r[0], r[1].terminal]), [
    ["terminal.kill", "t1"], ["terminal.kill", "t5"], ["terminal.kill", "t2"],
  ]);
  assert.deepEqual(calls, [
    ["python3", "/app/mods/office-swarm/swarm.py", "snapshot", "--space", "s1", "--no-dispatch"],
    ["python3", "/app/mods/office-swarm/swarm.py", "close", "--swarm", "sw1", "--archive", "--kill-workers"],
  ]);
  assert.equal(JSON.parse(local.get("rooms.closed")).some(r => r.folder === room.folder), true);
});
