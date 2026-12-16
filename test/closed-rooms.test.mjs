import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { groupFolds } from "../mods/office-spaces/groups.js";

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
